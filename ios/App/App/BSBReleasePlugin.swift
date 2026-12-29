import Foundation

// Native release state is shared by the online and offline readers on this device.
// A StoreKit request is an attempt only. We never learn whether anyone rated the app.
struct ReleaseHistory {
    let version: String
    let defaults: UserDefaults

    var needsHighlights: Bool { defaults.string(forKey: "release.highlights") != version }
    func markSeen() { defaults.set(version, forKey: "release.highlights") }

    func canRequest(at date: Date) -> Bool {
        if defaults.string(forKey: "release.reviewVersion") == version { return false }
        guard let previous = defaults.object(forKey: "release.reviewDate") as? Date else { return true }
        return date.timeIntervalSince(previous) >= 120 * 86400
    }

    func recordRequest(at date: Date) {
        defaults.set(version, forKey: "release.reviewVersion")
        defaults.set(date, forKey: "release.reviewDate")
    }
}

#if os(iOS)
import Capacitor
import StoreKit
import SwiftUI

@objc(BSBReleasePlugin)
public final class BSBReleasePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "BSBReleasePlugin"
    public let jsName = "BSBRelease"
    public let pluginMethods = ["highlights", "review"].compactMap {
        CAPPluginMethod(name: $0, returnType: CAPPluginReturnPromise)
    }

    private let history = ReleaseHistory(
        version: Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "",
        defaults: .standard
    )
    private var welcomed = false

    @objc func highlights(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            let automatic = call.getBool("automatic") == true
            if automatic && call.getBool("firstVisit") == true {
                // The introductory tour already covers first launch.
                self.history.markSeen()
                return call.resolve()
            }
            guard !automatic || self.history.needsHighlights,
                  let controller = self.bridge?.viewController, controller.presentedViewController == nil,
                  controller.view.window?.windowScene?.activationState == .foregroundActive else { return call.resolve() }
            let sheet = UIHostingController(rootView: ReleaseHighlights(version: self.history.version))
            sheet.modalPresentationStyle = .formSheet
            sheet.preferredContentSize = CGSize(width: 510, height: 680)
            sheet.sheetPresentationController?.prefersGrabberVisible = true
            controller.present(sheet, animated: true) {
                self.history.markSeen()
                self.welcomed = true
                call.resolve()
            }
        }
    }

    @objc func review(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard let controller = self.bridge?.viewController, controller.presentedViewController == nil,
                  let scene = controller.view.window?.windowScene, scene.activationState == .foregroundActive
            else { return call.resolve() }
            if call.getBool("manual") == true {
                let link = URL(string: "https://apps.apple.com/app/id6823966917?action=write-review")!
                UIApplication.shared.open(link) { opened in
                    if opened {
                        self.history.recordRequest(at: Date())
                        call.resolve()
                    } else { call.reject("Could not open the App Store.") }
                }
                return
            }
            let now = Date()
            if !self.welcomed && self.history.canRequest(at: now) {
                self.history.recordRequest(at: now)
                if #available(iOS 16.0, *) { AppStore.requestReview(in: scene) }
                else { SKStoreReviewController.requestReview(in: scene) }
            }
            call.resolve()
        }
    }
}

private struct ReleaseHighlights: View {
    let version: String
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        VStack(spacing: 0) {
            ScrollView {
                VStack(spacing: 6) {
                    Image(systemName: "book.closed.fill")
                        .font(.system(size: 32)).foregroundStyle(.white)
                        .frame(width: 64, height: 64)
                        .background(LinearGradient(colors: [.blue, .indigo], startPoint: .topLeading, endPoint: .bottomTrailing),
                                    in: RoundedRectangle(cornerRadius: 17))
                        .accessibilityHidden(true)
                    Text("What’s New").font(.largeTitle.bold()).accessibilityAddTraits(.isHeader)
                    Text("Big Screen Bible \(version)").font(.subheadline.weight(.medium)).foregroundStyle(.secondary)
                }
                .padding(.top, 32)
                VStack(alignment: .leading, spacing: 21) {
                    feature("headphones", .blue, "Listen at your own pace",
                            "Mix narration with rain or music, set a sleep timer and control playback from the Lock Screen.")
                    feature("globe", .teal, "13 Bibles offline",
                            "Read without a connection or choose a translation in the Show Bible Passage shortcut on iOS 26 or later.")
                    feature("calendar", .orange, "Read and pray together",
                            "Start a reading plan, keep a private journal or share prayer requests with your group.")
                    feature("rectangle.on.rectangle", .indigo, "Present from a second device",
                            "In Big Screen settings, open Presenter Remote to queue passages and guide your presentation.")
                    feature("play.rectangle", .red, "Explore the books of the Bible",
                            "Open Videos for introductions from BibleProject and Spoken Gospel.")
                }
                .padding(.vertical, 26)
                .frame(maxWidth: 470, alignment: .leading)
            }
            Button { dismiss() } label: {
                Text("Continue").font(.headline).frame(maxWidth: .infinity, minHeight: 36)
            }
            .buttonStyle(.borderedProminent).controlSize(.large)
            .padding(.vertical, 14)
        }
        .padding(.horizontal, 24)
        .background(Color(uiColor: .systemBackground))
    }

    private func feature(_ icon: String, _ color: Color, _ title: String, _ detail: String) -> some View {
        HStack(alignment: .top, spacing: 14) {
            Image(systemName: icon).font(.title2.weight(.medium)).foregroundStyle(color)
                .frame(width: 34, height: 30).accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 3) {
                Text(title).font(.headline)
                Text(detail).font(.subheadline).foregroundStyle(.secondary)
            }
        }
        .accessibilityElement(children: .combine)
    }
}
#endif
