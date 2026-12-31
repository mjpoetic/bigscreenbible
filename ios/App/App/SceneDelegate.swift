import UIKit
import Capacitor
import WebKit
import SafariServices
import AuthenticationServices
import CryptoKit
import Network

class SceneDelegate: UIResponder, UIWindowSceneDelegate {

    var window: UIWindow?
    private var pendingQuickAction: String?
    private var sharedTextDeliveryInFlight = false
    private var sharedTextAttempts = 0
    private var deferredShareIDs = Set<String>()
    private var sharedTextRetry: DispatchWorkItem?
    private var quickActionRetry: DispatchWorkItem?
    private var quickActionDeliveryInFlight = false
    private var quickActionAttempts = 0

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        guard let windowScene = scene as? UIWindowScene else {
            return
        }

        let storyboard = UIStoryboard(name: "Main", bundle: nil)
        let window = UIWindow(windowScene: windowScene)
        window.rootViewController = storyboard.instantiateInitialViewController()
        self.window = window
        window.makeKeyAndVisible()

        if let shortcut = connectionOptions.shortcutItem {
            _ = queueQuickAction(shortcut)
        }

        for context in connectionOptions.urlContexts {
            _ = queueSharedURL(context.url)
            _ = ApplicationDelegateProxy.shared.application(UIApplication.shared, open: context.url, options: [:])
        }

        for userActivity in connectionOptions.userActivities {
            _ = queueUniversalLink(userActivity)
            _ = ApplicationDelegateProxy.shared.application(UIApplication.shared, continue: userActivity, restorationHandler: { _ in })
        }
    }

    func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
        for context in URLContexts {
            _ = queueSharedURL(context.url)
            _ = ApplicationDelegateProxy.shared.application(UIApplication.shared, open: context.url, options: [:])
        }
    }

    func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
        _ = queueUniversalLink(userActivity)
        _ = ApplicationDelegateProxy.shared.application(UIApplication.shared, continue: userActivity, restorationHandler: { _ in })
    }

    func windowScene(_ windowScene: UIWindowScene, performActionFor shortcutItem: UIApplicationShortcutItem,
                     completionHandler: @escaping (Bool) -> Void) {
        completionHandler(queueQuickAction(shortcutItem))
    }

    func sceneDidBecomeActive(_ scene: UIScene) {
        (window?.rootViewController as? BSBBridgeViewController)?.recheckReaderConnection()
        deliverShareTracking()
        receiveSharedText()
        receiveAppShortcut()
        quickActionAttempts = 0
        deliverQuickAction()
    }

    // A quick Done must not discard provider reporting queued by the share Reader.
    private func deliverShareTracking(attempt: Int = 0) {
        guard attempt < 60, window?.windowScene?.activationState == .foregroundActive,
              let store = UserDefaults(suiteName: "group.com.bigscreenbible.app"),
              let tokens = store.stringArray(forKey: "bsbShareFumsInbox"), !tokens.isEmpty else { return }
        let retry = { [weak self] in
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) { self?.deliverShareTracking(attempt: attempt + 1) }
        }
        guard let controller = window?.rootViewController as? CAPBridgeViewController,
              let web = controller.webView, web.url?.scheme == "https", web.url?.host == "bigscreenbible.com" else { retry(); return }
        web.callAsyncJavaScript("""
        if (!window.bsbFumsReady || typeof window.fums !== 'function') return false;
        await window.fums('trackView', tokens);
        return true;
        """, arguments: ["tokens": tokens], in: nil, in: .page) { result in
            if case .success(let value) = result, value as? Bool == true {
                let latest = store.stringArray(forKey: "bsbShareFumsInbox") ?? []
                store.set(latest.filter { !tokens.contains($0) }, forKey: "bsbShareFumsInbox")
            } else { retry() }
        }
    }

    // The extension queues imports in the App Group; remove only after web acknowledgement.
    private func receiveSharedText() {
        deferredShareIDs.removeAll()
        sharedTextAttempts = 0
        deliverSharedText()
    }

    private func deliverSharedText() {
        guard !sharedTextDeliveryInFlight, sharedTextAttempts < 200,
              window?.windowScene?.activationState == .foregroundActive,
              let store = UserDefaults(suiteName: "group.com.bigscreenbible.app") else { return }
        // A full list library or a different signed-in profile should not block
        // unrelated edits. Reconsider deferred items at the next activation.
        let edits = store.array(forKey: "bsbShareReaderInbox") as? [[String: String]] ?? []
        let edit = edits.first { !deferredShareIDs.contains($0["id"] ?? "") }
        let imports = store.array(forKey: "bsbSharedTextInbox") as? [[String: String]]
        guard let item = edit ?? imports?.first, let text = item["text"], let id = item["id"] else { return }
        sharedTextAttempts += 1
        guard let controller = window?.rootViewController as? CAPBridgeViewController,
              let webView = controller.webView else { retrySharedText(); return }
        let readerChange = edit != nil
        let inboxKey = readerChange ? "bsbShareReaderInbox" : "bsbSharedTextInbox"
        let action = item["action"]
        let explicitAction = action == "read" || action == "bookmarks"
        let arguments: [String] = readerChange ? [text, id] : explicitAction ? [text, action!] : [text]
        let readerHandler = item["schema"] == "2" ? "bsbReceiveShareReaderChangeV2" : "bsbReceiveShareReaderChange"
        let handler = readerChange ? readerHandler : explicitAction ? "bsbReceiveSharedImport" : "bsbReceiveSharedText"
        guard let host = webView.url?.host, ["bigscreenbible.com", "localhost"].contains(host) else { retrySharedText(); return }
        sharedTextDeliveryInFlight = true
        // A conflicting note may require an explicit choice before acknowledging.
        webView.callAsyncJavaScript("return await window[handler]?.(...args)",
            arguments: ["handler": handler, "args": arguments], in: nil, in: .page) { [weak self] outcome in
            guard let self else { return }
            self.sharedTextDeliveryInFlight = false
            if case .success(let result) = outcome, result as? String == "defer" {
                self.deferredShareIDs.insert(id)
            } else if case .success(let result) = outcome, result as? Bool == true {
                let latest = store.array(forKey: inboxKey) as? [[String: String]] ?? []
                store.set(latest.filter { $0["id"] != id }, forKey: inboxKey)
                self.sharedTextAttempts = 0
                if readerChange && latest.count == self.deferredShareIDs.count + 1 {
                    (self.window?.rootViewController as? BSBBridgeViewController)?.captureWidgetProgress()
                }
            }
            self.retrySharedText()
        }
    }

    private func retrySharedText() {
        sharedTextRetry?.cancel()
        guard sharedTextAttempts < 200 else { return }
        let task = DispatchWorkItem { [weak self] in self?.deliverSharedText() }
        sharedTextRetry = task
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.5, execute: task)
    }

    // Also called directly when Siri runs an action in an already active app.
    func receiveAppShortcut() {
        guard let destination = BSBShortcutNavigation.pending else { return }
        BSBShortcutNavigation.pending = nil
        pendingQuickAction = destination
        quickActionAttempts = 0
        deliverQuickAction()
    }

    func sceneWillResignActive(_ scene: UIScene) {
        quickActionRetry?.cancel()
        sharedTextRetry?.cancel()
        (window?.rootViewController as? BSBBridgeViewController)?.captureWidgetProgress()
    }

    private func queueUniversalLink(_ activity: NSUserActivity) -> Bool {
        guard activity.activityType == NSUserActivityTypeBrowsingWeb,
              let url = activity.webpageURL else { return false }
        return queueSharedURL(url)
    }

    // WidgetKit delivers widgetURL through openURLContexts, including cold launches.
    private func queueSharedURL(_ url: URL) -> Bool {
        guard url.scheme == "https", url.host == "bigscreenbible.com",
              url.user == nil, url.password == nil,
              url.port == nil || url.port == 443 else { return false }
        pendingQuickAction = url.absoluteString
        quickActionAttempts = 0
        deliverQuickAction()
        return true
    }

    private func queueQuickAction(_ item: UIApplicationShortcutItem) -> Bool {
        let prefix = "com.bigscreenbible.app."
        guard item.type.hasPrefix(prefix) else { return false }
        let action = String(item.type.dropFirst(prefix.count))
        guard ["reader", "parallel", "games", "search"].contains(action) else { return false }
        pendingQuickAction = action
        quickActionAttempts = 0
        deliverQuickAction()
        return true
    }

    private func retryQuickAction() {
        quickActionRetry?.cancel()
        // Retain the request for the next activation if the live site is offline
        // or still serving an older web build; do not poll indefinitely.
        guard quickActionAttempts < 200 else { return }
        let retry = DispatchWorkItem { [weak self] in self?.deliverQuickAction() }
        quickActionRetry = retry
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.3, execute: retry)
    }

    private func deliverQuickAction() {
        guard let action = pendingQuickAction, !quickActionDeliveryInFlight,
              window?.windowScene?.activationState == .foregroundActive else { return }
        quickActionAttempts += 1
        guard let controller = window?.rootViewController as? CAPBridgeViewController,
              let webView = controller.webView else {
            retryQuickAction()
            return
        }
        // Serialize links as JSON rather than interpolating untrusted URL text.
        // Both handlers acknowledge receipt; retries preserve cold launches.
        quickActionDeliveryInFlight = true
        let argument = String(data: try! JSONSerialization.data(withJSONObject: [action]), encoding: .utf8)!
        let handler = action.hasPrefix("https://") ? "bsbHandleSharedLink" : "bsbHandleQuickAction"
        webView.evaluateJavaScript("window.\(handler)?.(...\(argument)) === true") { [weak self] result, _ in
            guard let self else { return }
            self.quickActionDeliveryInFlight = false
            if result as? Bool == true, self.pendingQuickAction == action {
                self.pendingQuickAction = nil
            }
            if self.pendingQuickAction != nil { self.retryQuickAction() }
        }
    }
}

// Expose only the public APNs environment, never a provider signing credential.
class BSBBridgeViewController: CAPBridgeViewController {
    private let offlineStore = BSBOfflineStore()
    private var toolbarOrientationScript: WKUserScript?

    // Installed beta shells also work with the currently deployed web release.
    func captureWidgetProgress() {
        guard let host = webView?.url?.host, ["bigscreenbible.com", "localhost"].contains(host) else { return }
        webView?.evaluateJavaScript("""
        (() => {
          const get = key => localStorage.getItem("lw_" + key);
          const read = (key, fallback) => {
            try { return JSON.parse(get(key)) ?? fallback; } catch { return fallback; }
          };
          return JSON.stringify({
            ...read("reading_streak", {}),
            shareReader: {
              versions: read("versions", ["BSB", "KJV"]), bookmarks: read("bookmarks", []),
              highlights: read("highlights", {}), notes: read("notes", {}),
              owner: get("account_data_owner") || "guest",
              preferred: get("share_reader_version") || "app", fallback: get("share_reader_fallback") || "BSB",
              showRecents: get("share_reader_recents") !== "false", showBadges: get("share_reader_badges") !== "false",
              recent: (get("recent_bible_versions") || "").split(",").filter(Boolean).slice(0, 3),
              format: get("passage_share_format") || "quotation", theme: get("theme") || "system",
              font: get("scripture_font") || "literata", customFont: get("custom_scripture_font") || "",
              scale: Number(get("text_scale")) || 1, listCount: read("imported_passages_v1", []).length || 0
            },
            background: get("widget_background"), fontFamily: get("widget_font"),
            ...read("widget_published_content", { favorite: null, daily: null })
          });
        })()
        """) { result, _ in
            guard let raw = result as? String, let data = raw.data(using: .utf8),
                  let value = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else { return }
            if let annotations = value["shareReader"] as? [String: Any] {
                UserDefaults(suiteName: "group.com.bigscreenbible.app")?.set(annotations, forKey: "bsbShareReaderSnapshot")
            }
            var snapshot = WidgetSnapshot(current: max(0, min(value["current"] as? Int ?? 0, 100000)),
                lastVisit: value["lastVisit"] as? String ?? "", days: Array((value["days"] as? [String] ?? []).suffix(400)), background: value["background"] as? String)
            if let item = value["favorite"] as? [String: Any], let data = try? JSONSerialization.data(withJSONObject: item),
               let favorite = try? JSONDecoder().decode(WidgetVerse.self, from: data), favorite.isValidFavorite { snapshot.favorite = favorite }
            if let item = value["daily"] as? [String: Any], let data = try? JSONSerialization.data(withJSONObject: item),
               let daily = try? JSONDecoder().decode(WidgetVerse.self, from: data), daily.isValidFavorite { snapshot.daily = daily }
            snapshot.fontFamily = (value["fontFamily"] as? String).map { String($0.prefix(100)) }
            BSBWidgetPlugin.store(snapshot)
        }
    }

    override func viewDidLayoutSubviews() {
        super.viewDidLayoutSubviews()
        publishToolbarOrientation()
    }

    override func viewWillTransition(to size: CGSize, with coordinator: UIViewControllerTransitionCoordinator) {
        super.viewWillTransition(to: size, with: coordinator)
        coordinator.animate(alongsideTransition: nil) { [weak self] _ in
            self?.publishToolbarOrientation()
        }
    }

    private func publishToolbarOrientation() {
        guard UIDevice.current.userInterfaceIdiom == .phone,
              let orientation = view.window?.windowScene?.interfaceOrientation,
              orientation != .unknown, let webView = webView else { return }
        let side: String
        switch orientation {
        // Interface landscapeRight puts the original top/camera edge on the left.
        case .landscapeRight: side = max(view.safeAreaInsets.left, view.safeAreaInsets.right) > 20 ? "left" : "none"
        case .landscapeLeft: side = max(view.safeAreaInsets.left, view.safeAreaInsets.right) > 20 ? "right" : "none"
        default: side = "none"
        }
        let source = """
        if (window.bsbIOSCameraSide !== '\(side)') {
          window.bsbIOSCameraSide = '\(side)';
          window.dispatchEvent(new Event('bsb-ios-orientation-change'));
        }
        """
        // Keep reloads/live-site navigation informed before the web app starts.
        if toolbarOrientationScript?.source != source {
            let content = webView.configuration.userContentController
            let retained = content.userScripts.filter { $0 !== toolbarOrientationScript }
            content.removeAllUserScripts()
            retained.forEach { content.addUserScript($0) }
            let script = WKUserScript(source: source, injectionTime: .atDocumentStart, forMainFrameOnly: true)
            content.addUserScript(script)
            toolbarOrientationScript = script
        }
        webView.evaluateJavaScript(source, completionHandler: nil)
    }

    func recheckReaderConnection() {
        offlineStore.recheckOnActivation()
    }

    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(BSBWidgetPlugin())
        bridge?.registerPluginInstance(BSBReleasePlugin())
        bridge?.registerPluginInstance(BSBPrintPlugin())
        bridge?.registerPluginInstance(BSBBrowserPlugin())
        bridge?.registerPluginInstance(BSBAuthPlugin())
        bridge?.registerPluginInstance(BSBAppleAuthPlugin())
        bridge?.registerPluginInstance(BSBHapticsPlugin())
        bridge?.registerPluginInstance(BSBVoiceRecallPlugin())
        bridge?.registerPluginInstance(BSBNarrationMixPlugin())
        bridge?.registerPluginInstance(BSBVoicePlayerPlugin())
        offlineStore.controller = self
        if bridge?.config.appStartServerURL.host == "bigscreenbible.com" {
            offlineStore.startMonitoring()
        }
    }

    override func webView(with frame: CGRect, configuration: WKWebViewConfiguration) -> WKWebView {
        // Capacitor replaces userContentController after webViewConfiguration().
        // Install on the final controller immediately before creating the web view.
        let environment = Bundle.main.object(forInfoDictionaryKey: "BSBPushEnvironment") as? String == "development"
            ? "development" : "production"
        let pushAvailable = Bundle.main.object(forInfoDictionaryKey: "BSBNativePushAvailable") as? String != "NO"
        configuration.userContentController.addUserScript(WKUserScript(
            source: "window.bsbShareReaderV2 = true; window.bsbAPNSEnvironment = '\(environment)'; window.bsbNativePushAvailable = \(pushAvailable);",
            injectionTime: .atDocumentStart, forMainFrameOnly: true))
        offlineStore.install(on: configuration.userContentController)
        return super.webView(with: frame, configuration: configuration)
    }
}

// A single app-owned snapshot keeps the website and bundled reader in step.
// Session credentials are deliberately excluded; offline reading never signs in.
private final class BSBOfflineStore: NSObject, WKScriptMessageHandler {
    weak var controller: BSBBridgeViewController?
    private weak var contentController: WKUserContentController?
    private let monitor = NWPathMonitor()
    private var pathStatus: NWPath.Status?
    private var pathChangedAt = ProcessInfo.processInfo.systemUptime
    private var launchTimeout: DispatchWorkItem?
    private var connectionCheck: DispatchWorkItem?
    private weak var loadAlert: UIAlertController?
    private var loadFailed = false
    private var disconnectReported = false
    private var openedOfflineAutomatically = false
    private var offlineReady = false
    private var lostConnection = false
    private var offeredReturn = false
    private var offlineSession = 0
    private var recoveryRetry: DispatchWorkItem?
    private var recoveryProbe: URLSessionDataTask?
    private var template = ""
    private var manifest = "{}"
    private var snapshot: [String: String]?
    private var storageHealthy = true
    private let marker = "/* BSB_NATIVE_OFFLINE_BRIDGE:"
    private var storageURL: URL? {
        FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask).first?
            .appendingPathComponent("BSBOffline", isDirectory: true)
            .appendingPathComponent("reader-state.json")
    }

    func install(on content: WKUserContentController) {
        guard let root = Bundle.main.resourceURL?.appendingPathComponent("public"),
              let source = try? String(contentsOf: root.appendingPathComponent("assets/native-offline-bridge.js"), encoding: .utf8),
              let catalog = try? String(contentsOf: root.appendingPathComponent("offline-bibles.json"), encoding: .utf8)
        else { return }
        template = source
        manifest = catalog
        if let url = storageURL, let data = try? Data(contentsOf: url) {
            snapshot = try? JSONDecoder().decode([String: String].self, from: data)
        }
        contentController = content
        content.add(self, name: "bsbOffline")
        updateScript()
    }

    private func updateScript() {
        guard let content = contentController, !template.isEmpty else { return }
        let encoded = snapshot.flatMap { try? JSONEncoder().encode($0) }
            .flatMap { String(data: $0, encoding: .utf8) } ?? "null"
        let source = template.replacingOccurrences(of: "__BSB_OFFLINE_MANIFEST__", with: manifest)
            .replacingOccurrences(of: "__BSB_OFFLINE_SEED__", with: encoded)
        // Preserve Capacitor/plugin scripts while updating the seed for the next
        // document. Never evaluate the seed over a running application's state.
        let retained = content.userScripts.filter { !$0.source.hasPrefix(marker) }
        content.removeAllUserScripts()
        retained.forEach { content.addUserScript($0) }
        content.addUserScript(WKUserScript(source: source, injectionTime: .atDocumentStart, forMainFrameOnly: true))
    }

    func startMonitoring() {
        monitor.pathUpdateHandler = { [weak self] path in
            let status = path.status
            DispatchQueue.main.async { self?.pathDidChange(status) }
        }
        monitor.start(queue: DispatchQueue(label: "com.bigscreenbible.reader-network"))
        armLaunchTimeout()
    }

    deinit {
        monitor.cancel()
        recoveryRetry?.cancel()
        recoveryProbe?.cancel()
    }

    private var isActive: Bool {
        controller?.viewIfLoaded?.window?.windowScene?.activationState == .foregroundActive
    }

    private func pathDidChange(_ status: NWPath.Status) {
        if pathStatus != status {
            pathStatus = status
            pathChangedAt = ProcessInfo.processInfo.systemUptime
        }
        if status == .unsatisfied { lostConnection = true }
        if status == .satisfied { disconnectReported = false }
        evaluateConnection()
        if status == .satisfied { recoverOnlineReader() }
    }

    func recheckOnActivation() {
        // Allow a fresh path update after a suspended app wakes up.
        pathChangedAt = ProcessInfo.processInfo.systemUptime
        evaluateConnection()
        recoverOnlineReader()
    }

    private func armLaunchTimeout() {
        launchTimeout?.cancel()
        loadFailed = false
        disconnectReported = false
        let work = DispatchWorkItem { [weak self] in
            self?.loadFailed = true
            self?.evaluateConnection()
        }
        launchTimeout = work
        DispatchQueue.main.asyncAfter(deadline: .now() + 12, execute: work)
    }

    private func evaluateConnection() {
        connectionCheck?.cancel()
        guard isActive, loadFailed || disconnectReported else { return }
        let grace = 2 - (ProcessInfo.processInfo.systemUptime - pathChangedAt)
        if grace > 0 {
            let work = DispatchWorkItem { [weak self] in self?.evaluateConnection() }
            connectionCheck = work
            DispatchQueue.main.asyncAfter(deadline: .now() + grace, execute: work)
            return
        }
        if pathStatus == .unsatisfied {
            if let alert = loadAlert {
                loadAlert = nil
                alert.dismiss(animated: true) { [weak self] in self?.evaluateConnection() }
                return
            }
            openOffline(automatic: true)
        } else if loadFailed {
            presentLoadFailure()
        }
    }

    private func presentLoadFailure() {
        guard let controller, controller.presentedViewController == nil, loadAlert == nil else { return }
        let alert = UIAlertController(title: "Couldn’t load Big Screen Bible",
                                      message: "Try loading the reader again or open the Bible saved on this iPhone.",
                                      preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "Retry", style: .default) { [weak self] _ in
            self?.loadAlert = nil
            self?.reconnect()
        })
        alert.addAction(UIAlertAction(title: "Read Offline", style: .default) { [weak self] _ in
            self?.loadAlert = nil
            self?.openOffline(automatic: false)
        })
        loadAlert = alert
        controller.present(alert, animated: true)
    }

    private func openOffline(automatic: Bool) {
        guard let webView = controller?.webView,
              let local = controller?.bridge?.config.localURL,
              webView.url?.path != "/offline.html",
              canLeaveReader() else { return }
        launchTimeout?.cancel()
        connectionCheck?.cancel()
        resetRecovery()
        offeredReturn = false
        lostConnection = loadFailed || pathStatus == .unsatisfied
        loadFailed = false
        disconnectReported = false
        openedOfflineAutomatically = automatic
        webView.stopLoading()
        webView.isOpaque = true
        webView.load(URLRequest(url: local.appendingPathComponent("offline.html")))
    }

    private func resetRecovery() {
        offlineSession += 1
        offlineReady = false
        recoveryRetry?.cancel()
        recoveryRetry = nil
        recoveryProbe?.cancel()
        recoveryProbe = nil
    }

    private func reconnect() {
        guard let controller, let webView = controller.webView, let url = controller.bridge?.config.appStartServerURL,
              url.host == "bigscreenbible.com", canLeaveReader() else { return }
        if offlineReady && pathStatus == .unsatisfied {
            guard controller.presentedViewController == nil else { return }
            let alert = UIAlertController(title: "Still offline", message: "Connect to the internet to return online.", preferredStyle: .alert)
            alert.addAction(UIAlertAction(title: "OK", style: .default))
            controller.present(alert, animated: true)
            return
        }
        resetRecovery()
        openedOfflineAutomatically = false
        armLaunchTimeout()
        webView.load(URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 10))
    }

    private func recoverOnlineReader() {
        guard offlineReady, !offeredReturn, isActive, pathStatus != .unsatisfied, recoveryProbe == nil,
              controller?.webView?.url?.path == "/offline.html",
              let url = URL(string: "https://bigscreenbible.com/app-version.json") else { return }
        recoveryRetry?.cancel()
        let session = offlineSession
        let request = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 5)
        let task = URLSession.shared.dataTask(with: request) { [weak self] data, response, _ in
            let status = (response as? HTTPURLResponse)?.statusCode
            let version = data.flatMap { try? JSONSerialization.jsonObject(with: $0) } as? [String: String]
            let reachable = status == 200 && response?.url?.host == url.host && version?["version"]?.isEmpty == false
            DispatchQueue.main.async {
                guard let self, self.offlineSession == session else { return }
                self.recoveryProbe = nil
                guard self.offlineReady, self.isActive,
                      let webView = self.controller?.webView, webView.url?.path == "/offline.html" else { return }
                guard reachable, self.pathStatus != .unsatisfied else {
                    self.lostConnection = true
                    let retry = DispatchWorkItem { [weak self] in self?.recoverOnlineReader() }
                    self.recoveryRetry = retry
                    DispatchQueue.main.asyncAfter(deadline: .now() + 30, execute: retry)
                    return
                }
                if !self.openedOfflineAutomatically {
                    if self.lostConnection {
                        self.offeredReturn = true
                        webView.evaluateJavaScript("window.dispatchEvent(new Event('bsb-online-available'))")
                    }
                    return
                }
                // Use the same snapshot and passage transfer as the Reconnect button.
                webView.evaluateJavaScript("window.bsbOffline?.reconnect()")
            }
        }
        recoveryProbe = task
        task.resume()
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        let origin = message.frameInfo.securityOrigin
        guard message.frameInfo.isMainFrame,
              (origin.protocol == "https" && origin.host == "bigscreenbible.com" && [0, 443].contains(origin.port))
                || (message.frameInfo.isMainFrame && origin.protocol == "capacitor" && origin.host == "localhost"),
              let body = message.body as? [String: Any], let action = body["action"] as? String else { return }
        switch action {
        case "snapshot":
            guard let values = body["values"] as? [String: String],
                  values.keys.allSatisfy({ $0.hasPrefix("lw_") && !$0.hasPrefix("lw_account_session:") }) else { return }
            guard let data = try? JSONEncoder().encode(values), data.count <= 10 * 1024 * 1024,
                  let url = storageURL else {
                storageHealthy = false
                return
            }
            do {
                var directory = url.deletingLastPathComponent()
                try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
                var resources = URLResourceValues()
                resources.isExcludedFromBackup = true
                try directory.setResourceValues(resources)
                try data.write(to: url, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
                snapshot = values
                storageHealthy = true
                updateScript()
            } catch {
                // Do not navigate away from unsaved data.
                controller?.webView?.evaluateJavaScript("window.bsbOfflineStorageFailed = true", completionHandler: nil)
                storageHealthy = false
            }
        case "ready":
            if origin.protocol == "capacitor" {
                offlineReady = true
                recoverOnlineReader()
                return
            }
            guard origin.protocol == "https" else { return }
            launchTimeout?.cancel()
            loadFailed = false
            loadAlert?.dismiss(animated: true)
            loadAlert = nil
        case "offline":
            guard origin.protocol == "https" else { return }
            if body["reason"] as? String == "manual" {
                openOffline(automatic: false)
            } else if body["reason"] as? String == "disconnect" {
                disconnectReported = true
                evaluateConnection()
            } else {
                loadFailed = true
                evaluateConnection()
            }
        case "reconnect":
            reconnect()
        default: break
        }
    }

    private func canLeaveReader() -> Bool {
        guard !storageHealthy else { return true }
        let alert = UIAlertController(title: "Could not save reading data", message: "Free some storage on this iPhone and try again. Your current reader will stay open.", preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "OK", style: .default))
        controller?.present(alert, animated: true)
        return false
    }
}

@objc(BSBPrintPlugin)
public class BSBPrintPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "BSBPrintPlugin"
    public let jsName = "BSBPrint"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "print", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "exportAnnotations", returnType: CAPPluginReturnPromise)
    ]
    private var printing = false

    @objc func exportAnnotations(_ call: CAPPluginCall) {
        guard let format = call.getString("format"), ["json", "docx", "csv", "md"].contains(format),
              let encoded = call.getString("data"), let data = Data(base64Encoded: encoded) else {
            call.reject("Invalid annotation file.")
            return
        }
        DispatchQueue.main.async { [weak self] in
            guard let host = self?.bridge?.viewController, host.view.window != nil,
                  host.presentedViewController == nil else {
                call.reject("Close the current sheet before exporting.")
                return
            }
            let folder = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
            let file = folder.appendingPathComponent("Big-Screen-Bible.\(format)")
            do {
                try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
                try data.write(to: file, options: .atomic)
            } catch {
                try? FileManager.default.removeItem(at: folder)
                call.reject("Could not prepare the annotation file.")
                return
            }
            let sheet = UIActivityViewController(activityItems: [file], applicationActivities: nil)
            sheet.popoverPresentationController?.sourceView = host.view
            sheet.popoverPresentationController?.sourceRect = CGRect(x: host.view.bounds.midX, y: host.view.bounds.midY, width: 1, height: 1)
            sheet.completionWithItemsHandler = { _, completed, _, error in
                try? FileManager.default.removeItem(at: folder)
                if let error { call.reject(error.localizedDescription) }
                else { call.resolve(["completed": completed]) }
            }
            host.present(sheet, animated: true)
        }
    }

    @objc func print(_ call: CAPPluginCall) {
        DispatchQueue.main.async { [weak self] in
            guard let self, let webView = self.bridge?.webView,
                  webView.window != nil else {
                call.reject("The reader is not ready to print.")
                return
            }
            // Ignore repeated taps while the system print sheet is open.
            guard !self.printing else {
                call.resolve(["completed": false])
                return
            }
            guard UIPrintInteractionController.isPrintingAvailable else {
                call.reject("Printing is unavailable on this device.")
                return
            }
            self.printing = true
            let controller = UIPrintInteractionController.shared
            let info = UIPrintInfo(dictionary: nil)
            info.jobName = "Big Screen Bible"
            info.outputType = .general
            controller.printInfo = info
            // WebKit applies the existing @media print stylesheet, preserving
            // passage selection, layout, verse numbers, and attribution.
            controller.printFormatter = webView.viewPrintFormatter()
            let completion: UIPrintInteractionController.CompletionHandler = { [weak self] _, completed, error in
                self?.printing = false
                controller.printFormatter = nil
                if let error {
                    call.reject("Printing failed.", nil, error)
                } else {
                    call.resolve(["completed": completed])
                }
            }
            let presented: Bool
            if UIDevice.current.userInterfaceIdiom == .pad {
                let anchor = CGRect(x: webView.bounds.midX, y: webView.bounds.midY, width: 1, height: 1)
                presented = controller.present(from: anchor, in: webView, animated: true, completionHandler: completion)
            } else {
                presented = controller.present(animated: true, completionHandler: completion)
            }
            if !presented {
                self.printing = false
                controller.printFormatter = nil
                call.reject("Could not present the print dialog.")
            }
        }
    }
}


@objc(BSBHapticsPlugin)
public class BSBHapticsPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "BSBHapticsPlugin"
    public let jsName = "BSBHaptics"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "impact", returnType: CAPPluginReturnPromise)
    ]
    private var softGenerator: UIImpactFeedbackGenerator?
    private var firmGenerator: UIImpactFeedbackGenerator?

    @objc func impact(_ call: CAPPluginCall) {
        let value = call.getDouble("intensity") ?? 0.6
        let intensity = CGFloat(value.isFinite ? min(1, max(0, value)) : 0.6)
        let soft = call.getBool("soft") ?? false
        DispatchQueue.main.async { [weak self] in
            guard let self, UIApplication.shared.applicationState == .active else {
                call.resolve()
                return
            }
            if self.softGenerator == nil {
                self.softGenerator = UIImpactFeedbackGenerator(style: .soft)
                self.firmGenerator = UIImpactFeedbackGenerator(style: .medium)
            }
            let generator = soft ? self.softGenerator : self.firmGenerator
            generator?.impactOccurred(intensity: intensity)
            generator?.prepare()
            call.resolve()
        }
    }
}


// Intercept top-level external web navigation, including target="_blank" links.
@objc(BSBBrowserPlugin)
public class BSBBrowserPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "BSBBrowserPlugin"
    public let jsName = "BSBBrowser"
    public let pluginMethods: [CAPPluginMethod] = []

    public override func shouldOverrideLoad(_ navigationAction: WKNavigationAction) -> NSNumber? {
        guard navigationAction.targetFrame == nil || navigationAction.targetFrame?.isMainFrame == true,
              let url = navigationAction.request.url,
              let scheme = url.scheme?.lowercased(), ["https", "http"].contains(scheme),
              let host = url.host?.lowercased(),
              !["bigscreenbible.com", "www.bigscreenbible.com", "localhost"].contains(host)
        else { return nil }
        DispatchQueue.main.async { [weak self] in
            guard let controller = self?.bridge?.viewController else { return }
            var presenter = controller
            while let presented = presenter.presentedViewController { presenter = presented }
            presenter.present(SFSafariViewController(url: url), animated: true)
        }
        return true
    }
}


// A system authentication sheet returns the code to the originating WebView.
// Google credentials never pass through an embedded WKWebView.
@objc(BSBAuthPlugin)
public class BSBAuthPlugin: CAPPlugin, CAPBridgedPlugin, ASWebAuthenticationPresentationContextProviding {
    public let identifier = "BSBAuthPlugin"
    public let jsName = "BSBAuth"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "open", returnType: CAPPluginReturnPromise)
    ]
    private var session: ASWebAuthenticationSession?

    public func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
        return bridge!.viewController!.view.window!
    }

    @objc func open(_ call: CAPPluginCall) {
        DispatchQueue.main.async { [weak self] in
            guard let self, self.bridge?.viewController?.view.window != nil else {
                call.reject("The reader is not ready for sign in.")
                return
            }
            guard self.session == nil else {
                call.reject("Google sign in is already open.")
                return
            }
            guard let value = call.getString("url"), let url = URL(string: value),
                  url.scheme == "https", url.host == "yyldnatfhzobyeqnvqjv.supabase.co",
                  url.path == "/auth/v1/authorize", url.user == nil, url.password == nil,
                  url.port == nil || url.port == 443 else {
                call.reject("Invalid sign-in URL.")
                return
            }
            let session = ASWebAuthenticationSession(url: url, callbackURLScheme: "com.bigscreenbible.app") { [weak self] callback, error in
                self?.session = nil
                if let error = error as? ASWebAuthenticationSessionError, error.code == .canceledLogin {
                    call.reject("Google sign in canceled.", "CANCELED")
                } else if error != nil {
                    call.reject("Google sign in could not finish. Please try again.")
                } else if let callback, callback.scheme == "com.bigscreenbible.app",
                          callback.host == "auth", callback.path == "/callback" {
                    call.resolve(["url": callback.absoluteString])
                } else {
                    call.reject("Invalid sign-in callback.")
                }
            }
            session.presentationContextProvider = self
            self.session = session
            if !session.start() {
                self.session = nil
                call.reject("Google sign in could not open. Please try again.")
            }
        }
    }
}

@objc(BSBAppleAuthPlugin)
public class BSBAppleAuthPlugin: CAPPlugin, CAPBridgedPlugin, ASAuthorizationControllerDelegate, ASAuthorizationControllerPresentationContextProviding {
    public let identifier = "BSBAppleAuthPlugin"
    public let jsName = "BSBAppleAuth"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "signIn", returnType: CAPPluginReturnPromise)
    ]
    private var pendingCall: CAPPluginCall?
    private var nonce: String?
    private var controller: ASAuthorizationController?

    @objc func signIn(_ call: CAPPluginCall) {
        DispatchQueue.main.async { [weak self] in
            guard let self, self.bridge?.viewController?.view.window != nil else {
                call.reject("The reader is not ready for sign in.")
                return
            }
            guard self.pendingCall == nil else {
                call.reject("Apple sign in is already open.")
                return
            }
            var bytes = [UInt8](repeating: 0, count: 32)
            guard SecRandomCopyBytes(kSecRandomDefault, bytes.count, &bytes) == errSecSuccess else {
                call.reject("Could not securely start Apple sign in.")
                return
            }
            let nonce = bytes.map { String(format: "%02x", $0) }.joined()
            let request = ASAuthorizationAppleIDProvider().createRequest()
            request.requestedScopes = [.fullName, .email]
            request.nonce = SHA256.hash(data: Data(nonce.utf8)).map { String(format: "%02x", $0) }.joined()
            self.pendingCall = call
            self.nonce = nonce
            let controller = ASAuthorizationController(authorizationRequests: [request])
            controller.delegate = self
            controller.presentationContextProvider = self
            self.controller = controller
            controller.performRequests()
        }
    }

    public func presentationAnchor(for controller: ASAuthorizationController) -> ASPresentationAnchor {
        return bridge!.viewController!.view.window!
    }

    public func authorizationController(controller: ASAuthorizationController, didCompleteWithAuthorization authorization: ASAuthorization) {
        defer { pendingCall = nil; nonce = nil; self.controller = nil }
        guard let credential = authorization.credential as? ASAuthorizationAppleIDCredential,
              let data = credential.identityToken, let token = String(data: data, encoding: .utf8),
              !token.isEmpty, let nonce else {
            pendingCall?.reject("Apple did not return a sign-in token.")
            return
        }
        var result: [String: Any] = ["identityToken": token, "nonce": nonce]
        if let code = credential.authorizationCode, let value = String(data: code, encoding: .utf8) {
            result["authorizationCode"] = value
        }
        if let name = credential.fullName {
            let formatted = PersonNameComponentsFormatter().string(from: name)
            if !formatted.isEmpty { result["fullName"] = formatted }
        }
        pendingCall?.resolve(result)
    }

    public func authorizationController(controller: ASAuthorizationController, didCompleteWithError error: Error) {
        defer { pendingCall = nil; nonce = nil; self.controller = nil }
        if let error = error as? ASAuthorizationError, error.code == .canceled {
            pendingCall?.reject("Apple sign in canceled.", "CANCELED")
        } else {
            pendingCall?.reject("Apple sign in could not finish. Please try again.")
        }
    }
}
