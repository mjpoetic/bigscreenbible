import UIKit
import UniformTypeIdentifiers
import JavaScriptCore
import WebKit
import SafariServices
import CoreText

// A focused Reader hosted by the share extension, never the containing app.
final class ShareViewController: UIViewController, WKNavigationDelegate {
    private let reader = UIScrollView()
    private let readingStack = UIStackView()
    private let selectButton = UIButton(type: .system)
    private let selectionBar = UIStackView()
    private let toggleAll = UIButton(type: .system)
    private let saveSelection = UIButton(type: .system)
    private let colorSelection = UIButton(type: .system)
    private var selecting = false
    private var selectedRefs = Set<String>()
    private var selectionRows: [(ref: String, number: UIButton, body: UILabel)] = []
    private let highlightButton = UIButton(type: .system)
    private var scriptureFont: UIFont = .systemFont(ofSize: 26)
    private let status = UILabel()
    private let footer = UIStackView()
    private let bookmarks = UIButton(type: .system)
    private var passages: [(ref: String, verses: [(ref: String, text: String)])] = []
    private var issues: [String] = []
    private var highlights: [String: String] = [:]
    private var notes: [String: String] = [:]
    private var bookmarked = Set<String>()
    private let store = UserDefaults(suiteName: "group.com.bigscreenbible.app")
    private let versionButton = UIButton(type: .system)
    private var baselineVersions: [String: String] = [:]
    private var ranges: [String: [String: [Int]]] = [:]
    private var languages: [[String]] = []
    private lazy var snapshot = store?.dictionary(forKey: "bsbShareReaderSnapshot") ?? [:]
    private let retryButton = UIButton(type: .system)
    private let appearanceButton = UIButton(type: .system)
    private let copySelection = UIButton(type: .system)
    private let selectionMenu = UIButton(type: .system)
    private let saveListButton = UIButton(type: .system)
    private var textScale: CGFloat = 1
    private var appScale: CGFloat = 1
    private var pendingLists = 0
    private var combinedLabels: [String: String] = [:]
    private var anchors: [(id: String, row: UIView)] = []
    private var offlineFallback: String {
        if let code = snapshot["fallback"] as? String, ranges[code] != nil { return code }
        return "BSB"
    }
    private var recentCodes: [String] {
        let local = store?.stringArray(forKey: "bsbShareRecent") ?? []
        let recent = snapshot["recent"] as? [String] ?? []
        let app = snapshot["versions"] as? [String] ?? []
        var seen = Set<String>()
        return Array((local + recent + app.prefix(1)).filter { code in
            versions.contains { $0["code"] as? String == code } && seen.insert(code).inserted
        }.prefix(3))
    }
    private var preferredVersion: String {
        let choice = snapshot["preferred"] as? String ?? "app"
        let primary = (snapshot["versions"] as? [String])?.first ?? "BSB"
        if choice == "last" { return store?.stringArray(forKey: "bsbShareRecent")?.first ?? primary }
        return choice == "app" ? primary : choice
    }
    private var swatches: [[String: String]] = []
    private var baseline: [(ref: String, verses: [(ref: String, text: String)])] = []
    private var online: [String: Any] = [:]
    private var versions: [[String: Any]] = []
    private var selectedVersion = "BSB"
    private var displayedVersions: [String: String] = [:]
    private var notices: [String: String] = [:]
    private var copyrights: [String: String] = [:]
    private var onlineTask: Task<Void, Never>?
    private var generation = UUID()
    private var tracker: WKWebView?
    private var trackedTokens = Set<String>()
    private var loading = false
    private let inboxKey = "bsbShareReaderInbox"

    private var accent: UIColor {
        UIColor { $0.userInterfaceStyle == .dark ? UIColor(red: 0.91, green: 0.72, blue: 0.44, alpha: 1) : UIColor(red: 0.59, green: 0.35, blue: 0.12, alpha: 1) }
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .systemBackground
        view.tintColor = accent
        switch snapshot["theme"] as? String {
        case "dark": overrideUserInterfaceStyle = .dark
        case "light": overrideUserInterfaceStyle = .light
        default: break
        }
        appScale = min(2, max(0.65, CGFloat(snapshot["scale"] as? Double ?? 1)))
        textScale = (store?.object(forKey: "bsbShareTextScale") as? Double).map { min(2, max(0.6, CGFloat($0))) } ?? appScale
        registerScriptureFont()
        configureAppearance()
        let logo = UIImageView(image: UIImage(systemName: "book.pages"))
        let appBundle = Bundle.main.bundleURL.deletingLastPathComponent().deletingLastPathComponent()
        if let image = UIImage(contentsOfFile: appBundle.appendingPathComponent("public/assets/brand-mark.png").path) { logo.image = image }
        logo.contentMode = .scaleAspectFit
        logo.tintColor = accent
        logo.widthAnchor.constraint(equalToConstant: 34).isActive = true
        logo.heightAnchor.constraint(equalToConstant: 34).isActive = true
        let heading = label("Big Screen Bible", style: .headline)
        let subtitle = label("Imported passages", style: .caption1, color: .secondaryLabel)
        let brand = UIStackView(arrangedSubviews: [heading, subtitle])
        brand.axis = .vertical
        brand.spacing = 2
        let done = UIButton(type: .system)
        stylePill(done, title: "", symbol: "xmark")
        done.accessibilityLabel = "Done"
        done.addTarget(self, action: #selector(close), for: .touchUpInside)
        stylePill(versionButton, title: "BSB", symbol: "chevron.down")
        versionButton.configuration?.imagePlacement = .trailing
        versionButton.accessibilityLabel = "Bible translation"
        versionButton.addTarget(self, action: #selector(chooseVersion), for: .touchUpInside)
        versionButton.setContentHuggingPriority(.required, for: .horizontal)
        done.setContentHuggingPriority(.required, for: .horizontal)
        let header = UIStackView(arrangedSubviews: [logo, brand, versionButton, done])
        header.alignment = .center
        header.spacing = 10
        status.text = "Finding passages…"
        status.font = .preferredFont(forTextStyle: .footnote)
        status.adjustsFontForContentSizeCategory = true
        status.numberOfLines = 0
        status.textColor = .secondaryLabel
        status.accessibilityTraits = .updatesFrequently
        reader.alwaysBounceVertical = true
        reader.contentInset.bottom = 28
        readingStack.axis = .vertical
        readingStack.spacing = 24
        readingStack.translatesAutoresizingMaskIntoConstraints = false
        reader.addSubview(readingStack)
        NSLayoutConstraint.activate([
            reader.contentLayoutGuide.widthAnchor.constraint(equalTo: reader.frameLayoutGuide.widthAnchor),
            readingStack.topAnchor.constraint(equalTo: reader.contentLayoutGuide.topAnchor, constant: 28),
            readingStack.bottomAnchor.constraint(equalTo: reader.contentLayoutGuide.bottomAnchor, constant: -24),
            readingStack.centerXAnchor.constraint(equalTo: reader.frameLayoutGuide.centerXAnchor),
            readingStack.widthAnchor.constraint(lessThanOrEqualTo: reader.frameLayoutGuide.widthAnchor, constant: -8),
            readingStack.widthAnchor.constraint(lessThanOrEqualToConstant: 720)
        ])
        let preferredWidth = readingStack.widthAnchor.constraint(equalTo: reader.frameLayoutGuide.widthAnchor, constant: -8)
        // Keep the viewport width even when Select hides the footer. Only the
        // required 720-point tablet cap should override this preference.
        preferredWidth.priority = UILayoutPriority(999)
        preferredWidth.isActive = true
        stylePill(bookmarks, title: "Bookmark all", symbol: "bookmark")
        bookmarks.addTarget(self, action: #selector(bookmarkAll), for: .touchUpInside)
        stylePill(highlightButton, title: "Highlight all", symbol: "highlighter")
        highlightButton.addTarget(self, action: #selector(highlightAll), for: .touchUpInside)
        footer.axis = .vertical
        footer.spacing = 14
        footer.addArrangedSubview(label("Save these passages", style: .headline))
        stylePill(saveListButton, title: "Save to Imported Passages", symbol: "text.badge.plus")
        saveListButton.addAction(UIAction { [weak self] _ in self?.promptForList() }, for: .touchUpInside)
        let actions = UIStackView(arrangedSubviews: [bookmarks, highlightButton, saveListButton])
        actions.axis = .vertical
        actions.spacing = 10
        actions.alignment = .leading
        footer.addArrangedSubview(actions)
        footer.addArrangedSubview(label("Saved changes appear when you next open Big Screen Bible.", style: .footnote, color: .secondaryLabel))
        footer.isHidden = true
        let separator = UIView()
        separator.backgroundColor = .separator
        separator.heightAnchor.constraint(equalToConstant: 0.5).isActive = true
        for button in [selectButton, toggleAll] {
            var config = UIButton.Configuration.plain()
            config.contentInsets = .init(top: 4, leading: 0, bottom: 4, trailing: 0)
            config.baseForegroundColor = accent
            button.configuration = config
        }
        selectButton.configuration?.title = "Select"
        selectButton.isHidden = true
        selectButton.setContentCompressionResistancePriority(.required, for: .horizontal)
        selectButton.addTarget(self, action: #selector(toggleSelection), for: .touchUpInside)
        retryButton.setImage(UIImage(systemName: "arrow.clockwise"), for: .normal)
        retryButton.accessibilityLabel = "Retry translation"
        retryButton.isHidden = true
        retryButton.addAction(UIAction { [weak self] _ in
            guard let self else { return }
            self.selectVersion(self.selectedVersion)
        }, for: .touchUpInside)
        for button in [retryButton, appearanceButton, selectButton] {
            let touchWidth = button.widthAnchor.constraint(greaterThanOrEqualToConstant: 44)
            touchWidth.priority = UILayoutPriority(999)
            touchWidth.isActive = true
            button.heightAnchor.constraint(greaterThanOrEqualToConstant: 44).isActive = true
        }
        toggleAll.isHidden = true
        toggleAll.heightAnchor.constraint(greaterThanOrEqualToConstant: 44).isActive = true
        toggleAll.setContentCompressionResistancePriority(.required, for: .horizontal)
        let info = UIStackView(arrangedSubviews: [status, retryButton, appearanceButton, toggleAll, selectButton])
        info.spacing = 8
        info.alignment = .center
        toggleAll.addTarget(self, action: #selector(toggleAllVerses), for: .touchUpInside)
        stylePill(saveSelection, title: "", symbol: "bookmark")
        saveSelection.accessibilityLabel = "Bookmark selected verses"
        saveSelection.addTarget(self, action: #selector(bookmarkSelection), for: .touchUpInside)
        stylePill(colorSelection, title: "", symbol: "highlighter")
        colorSelection.accessibilityLabel = "Highlight selected verses"
        colorSelection.addTarget(self, action: #selector(highlightSelection), for: .touchUpInside)
        copySelection.setImage(UIImage(systemName: "doc.on.doc"), for: .normal)
        copySelection.accessibilityLabel = "Copy selected verses"
        copySelection.addAction(UIAction { [weak self] _ in
            guard let self else { return }
            self.copyVerses(self.selectionInReadingOrder)
        }, for: .touchUpInside)
        selectionMenu.setImage(UIImage(systemName: "ellipsis.circle"), for: .normal)
        selectionMenu.accessibilityLabel = "More selection actions"
        selectionMenu.showsMenuAsPrimaryAction = true
        for button in [saveSelection, colorSelection, copySelection, selectionMenu] {
            button.heightAnchor.constraint(greaterThanOrEqualToConstant: 44).isActive = true
            let width = button.widthAnchor.constraint(greaterThanOrEqualToConstant: 44)
            width.priority = UILayoutPriority(999)
            width.isActive = true
            selectionBar.addArrangedSubview(button)
        }
        selectionBar.spacing = 4
        saveSelection.configuration?.contentInsets = .init(top: 8, leading: 8, bottom: 8, trailing: 8)
        colorSelection.configuration?.contentInsets = .init(top: 8, leading: 8, bottom: 8, trailing: 8)
        selectionBar.distribution = .fill
        saveSelection.setContentHuggingPriority(.defaultLow, for: .horizontal)
        saveSelection.configuration?.titleLineBreakMode = .byWordWrapping
        selectionBar.isHidden = true
        let stack = UIStackView(arrangedSubviews: [header, info, separator, reader, selectionBar])
        stack.axis = .vertical
        stack.spacing = 12
        stack.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(stack)
        NSLayoutConstraint.activate([
            stack.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor, constant: 18),
            stack.leadingAnchor.constraint(equalTo: view.safeAreaLayoutGuide.leadingAnchor, constant: 20),
            stack.trailingAnchor.constraint(equalTo: view.safeAreaLayoutGuide.trailingAnchor, constant: -20),
            stack.bottomAnchor.constraint(equalTo: view.safeAreaLayoutGuide.bottomAnchor)
        ])
        preferredContentSize = CGSize(width: 600, height: 820)
        loadText()
    }

    override func traitCollectionDidChange(_ previousTraitCollection: UITraitCollection?) {
        super.traitCollectionDidChange(previousTraitCollection)
        if let previousTraitCollection,
           previousTraitCollection.preferredContentSizeCategory != traitCollection.preferredContentSizeCategory
            || previousTraitCollection.hasDifferentColorAppearance(comparedTo: traitCollection) { renderReader() }
    }

    private func applySize(_ scale: CGFloat?) {
        if let scale {
            textScale = min(2, max(0.6, scale))
            store?.set(Double(textScale), forKey: "bsbShareTextScale")
        } else {
            store?.removeObject(forKey: "bsbShareTextScale")
            textScale = appScale
        }
        configureAppearance()
        renderReader()
    }

    private func configureAppearance() {
        appearanceButton.setImage(UIImage(systemName: "textformat.size"), for: .normal)
        appearanceButton.accessibilityLabel = "Scripture size"
        appearanceButton.accessibilityValue = "\(Int((textScale * 100).rounded()))%"
        appearanceButton.showsMenuAsPrimaryAction = true
        func sizeAction(_ title: String, _ symbol: String, _ scale: CGFloat?) -> UIAction {
            let disabled = scale.map { min(2, max(0.6, $0)) == textScale } ?? (store?.object(forKey: "bsbShareTextScale") == nil)
            return UIAction(title: title, image: UIImage(systemName: symbol),
                            attributes: disabled ? .disabled : []) { [weak self] _ in self?.applySize(scale) }
        }
        appearanceButton.menu = UIMenu(title: "Scripture size · \(appearanceButton.accessibilityValue ?? "")", children: [
            sizeAction("Larger", "plus", textScale + 0.1),
            sizeAction("Smaller", "minus", textScale - 0.1),
            sizeAction("Use Reader size", "arrow.counterclockwise", nil)
        ])
    }

    private func registerScriptureFont() {
        let code = snapshot["font"] as? String ?? "literata"
        let names = ["libre": "Libre Baskerville", "lora": "Lora", "crimson": "Crimson Text",
                     "noto-sans": "Noto Sans", "figtree": "Figtree", "source-sans": "Source Sans 3",
                     "manrope": "Manrope", "lexend": "Lexend", "opendyslexic": "OpenDyslexic",
                     "montserrat": "Montserrat", "jost": "Jost", "custom": snapshot["customFont"] as? String ?? ""]
        if let name = names[code], !name.isEmpty, let font = UIFont(name: name, size: 26) {
            scriptureFont = font
            return
        }
        let appBundle = Bundle.main.bundleURL.deletingLastPathComponent().deletingLastPathComponent()
        let file = ["literata", "libre", "lora", "crimson", "custom"].contains(code) ? "literata" : "inter"
        let url = appBundle.appendingPathComponent("public/assets/fonts/\(file)-400.ttf")
        if FileManager.default.fileExists(atPath: url.path) {
            CTFontManagerRegisterFontsForURL(url as CFURL, .process, nil)
            if let descriptors = CTFontManagerCreateFontDescriptorsFromURL(url as CFURL) as? [CTFontDescriptor],
               let descriptor = descriptors.first,
               let name = CTFontDescriptorCopyAttribute(descriptor, kCTFontNameAttribute) as? String,
               let font = UIFont(name: name, size: 26) { scriptureFont = font; return }
        }
        scriptureFont = UIFont(name: "Georgia", size: 26) ?? .systemFont(ofSize: 26)
    }

    private func label(_ text: String, style: UIFont.TextStyle, color: UIColor = .label) -> UILabel {
        let label = UILabel()
        label.text = text
        label.font = .preferredFont(forTextStyle: style)
        label.adjustsFontForContentSizeCategory = true
        label.textColor = color
        label.numberOfLines = 0
        return label
    }

    private func stylePill(_ button: UIButton, title: String, symbol: String) {
        var config = UIButton.Configuration.bordered()
        config.title = title
        config.image = UIImage(systemName: symbol)
        config.imagePadding = 8
        config.cornerStyle = .capsule
        config.baseForegroundColor = .label
        config.background.backgroundColor = .secondarySystemBackground
        config.background.strokeColor = .separator
        config.background.strokeWidth = 0.5
        config.contentInsets = NSDirectionalEdgeInsets(top: 11, leading: 14, bottom: 11, trailing: 14)
        config.titleTextAttributesTransformer = UIConfigurationTextAttributesTransformer { attributes in
            var result = attributes
            result.font = UIFont.preferredFont(forTextStyle: .subheadline).withTraits(.traitBold)
            return result
        }
        config.imageColorTransformer = UIConfigurationColorTransformer { [weak self] _ in self?.accent ?? .systemBrown }
        button.configuration = config
        button.heightAnchor.constraint(greaterThanOrEqualToConstant: 44).isActive = true
    }

    private func loadText() {
        let items = extensionContext?.inputItems as? [NSExtensionItem] ?? []
        let providers = items.flatMap { $0.attachments ?? [] }
        let group = DispatchGroup()
        var parts = Array(repeating: "", count: providers.count)
        for (index, provider) in providers.enumerated() {
            let type = provider.hasItemConformingToTypeIdentifier(UTType.plainText.identifier)
                ? UTType.plainText.identifier : UTType.url.identifier
            guard provider.hasItemConformingToTypeIdentifier(type) else { continue }
            group.enter()
            provider.loadItem(forTypeIdentifier: type, options: nil) { value, _ in
                let text = (value as? String) ?? (value as? URL)?.absoluteString ?? (value as? Data).flatMap { String(data: $0, encoding: .utf8) } ?? ""
                DispatchQueue.main.async { parts[index] = text; group.leave() }
            }
        }
        group.notify(queue: .main) { [weak self] in
            self?.showText(parts.filter { !$0.isEmpty }.joined(separator: "\n\n"))
        }
    }

    private func offlineChapter(_ key: String, code: String, range: [Int]) -> [String: Any]? {
        let app = Bundle.main.bundleURL.deletingLastPathComponent().deletingLastPathComponent()
        let url = app.appendingPathComponent("public/assets/bibles/\(code).js")
        guard range.count == 2, range[0] >= 0, range[1] > 0,
              let file = try? FileHandle(forReadingFrom: url) else { return nil }
        defer { try? file.close() }
        do {
            try file.seek(toOffset: UInt64(range[0]))
            guard let data = try file.read(upToCount: range[1]),
                  let chapter = try JSONSerialization.jsonObject(with: data) as? [String: Any],
                  chapter["title"] as? String == (code == "BBE" ? key.replacingOccurrences(of: "Psalm ", with: "Psalms ") : key) else { return nil }
            return chapter
        } catch { return nil }
    }

    private typealias Verse = (ref: String, text: String)

    // Read only the requested byte ranges. Never keep a whole Bible in extension memory.
    private func localVerses(_ key: String, numbers: [Int], code: String) -> [Verse]? {
        guard let range = ranges[code]?[key],
              let rows = offlineChapter(key, code: code, range: range)?["verses"] as? [[String: Any]] else { return nil }
        var texts: [Int: String] = [:]
        for row in rows {
            guard let n = row["n"] as? Int, let text = row["text"] as? String,
                  !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { continue }
            texts[n] = text
            if let range = row["range"] as? [String: Int], let start = range["start"], let end = range["end"] {
                combinedLabels["\(code)|\(key):\(n)"] = "\(start)-\(end)"
            }
        }
        let verses: [Verse] = numbers.compactMap { n in texts[n].map { ("\(key):\(n)", $0) } }
        return verses.count == numbers.count && !verses.isEmpty ? verses : nil
    }

    private func showText(_ text: String) {
        guard !text.isEmpty, text.utf16.count <= 100000 else {
            status.text = text.isEmpty ? "No text was shared. Share the devotional text itself." : "Please share no more than 100,000 characters."
            return
        }
        guard let engine = JSContext(),
              let parserURL = Bundle.main.url(forResource: "passage-import", withExtension: "js"),
              let catalogURL = Bundle.main.url(forResource: "passage-import-catalog", withExtension: "json"),
              let parser = try? String(contentsOf: parserURL, encoding: .utf8),
              let data = try? Data(contentsOf: catalogURL),
              let catalog = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else {
            status.text = "Scripture could not load. Please try again."
            return
        }
        engine.evaluateScript(parser)
        engine.setObject(["aliases": catalog["aliases"] ?? [:], "chapters": catalog["validation"] ?? [:]], forKeyedSubscript: "importCatalog" as NSString)
        engine.setObject(text, forKeyedSubscript: "sharedDevotionalText" as NSString)
        let result = engine.evaluateScript("BSBPassageImport.extract(sharedDevotionalText, importCatalog.aliases, importCatalog.chapters)")
        guard engine.exception == nil, let matches = result?.toArray() as? [[String: Any]],
              let ranges = catalog["ranges"] as? [String: [String: [Int]]] else {
            status.text = "This text has too many passages. Share a smaller section and try again."
            return
        }
        self.ranges = ranges
        languages = catalog["languages"] as? [[String]] ?? []
        online = catalog["online"] as? [String: Any] ?? [:]
        versions = online["translations"] as? [[String: Any]] ?? []
        swatches = catalog["highlights"] as? [[String: String]] ?? []
        for item in matches {
            guard let ref = item["ref"] as? String, let key = item["key"] as? String else { continue }
            if let error = item["error"] as? String, !error.isEmpty { issues.append("\(ref): \(error)"); continue }
            let numbers = item["verses"] as? [Int] ?? []
            var tried = Set<String>()
            // Some versifications contain references absent from both BSB and KJV.
            let candidates = [offlineFallback, "BSB", "KJV", preferredVersion] + ranges.keys.sorted()
            for code in candidates where tried.insert(code).inserted {
                guard let verses = localVerses(key, numbers: numbers, code: code) else { continue }
                passages.append((ref, verses))
                baselineVersions[ref] = code
                break
            }
            if baselineVersions[ref] == nil { issues.append("\(ref): No offline Bible contains this complete passage.") }
        }
        guard !passages.isEmpty else {
            status.text = issues.isEmpty ? "No Bible references found. Share the devotional text itself; a webpage link does not contain its text." : issues.joined(separator: "\n")
            return
        }
        baseline = passages
        restoreAnnotations()
        footer.isHidden = false
        selectVersion(preferredVersion)
    }

    private func restoreAnnotations() {
        highlights = snapshot["highlights"] as? [String: String] ?? [:]
        notes = snapshot["notes"] as? [String: String] ?? [:]
        bookmarked = Set(snapshot["bookmarks"] as? [String] ?? [])
        for item in store?.array(forKey: inboxKey) as? [[String: String]] ?? [] {
            guard let text = item["text"], let data = text.data(using: .utf8),
                  let payload = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
                  let kind = payload["kind"] as? String, let refs = payload["refs"] as? [String],
                  let value = payload["value"] as? String else { continue }
            if let owner = payload["owner"] as? String, owner != (snapshot["owner"] as? String ?? "guest") { continue }
            if kind == "list" { pendingLists += 1 }
            if kind == "bookmarks" {
                if value == "remove" { bookmarked.subtract(refs) } else { bookmarked.formUnion(refs) }
            }
            if kind == "highlights" { for ref in refs { highlights[ref] = value == "none" ? nil : value } }
            if kind == "notes", let ref = refs.first { notes[ref] = value.isEmpty ? nil : value }
        }
        updateBookmarkButton()
    }

    // Use the Reader's reference keys, including comma-space for gaps. Never
    // fill unselected verses or span chapters in a single bookmark.
    private func groupedReferences(_ refs: [String]) -> [String] {
        var chapters: [String] = []
        var groups: [String: Set<Int>] = [:]
        for ref in refs {
            let parts = ref.split(separator: ":")
            guard parts.count == 2, let n = Int(parts[1]) else { continue }
            let key = String(parts[0])
            if groups[key] == nil { chapters.append(key) }
            groups[key, default: []].insert(n)
        }
        return chapters.map { key in
            var runs: [ClosedRange<Int>] = []
            for n in (groups[key] ?? []).sorted() {
                if let last = runs.last, last.upperBound + 1 == n {
                    runs[runs.count - 1] = last.lowerBound...n
                } else { runs.append(n...n) }
            }
            let suffix = runs.map { $0.lowerBound == $0.upperBound ? "\($0.lowerBound)" : "\($0.lowerBound)-\($0.upperBound)" }
            return key + ":" + suffix.joined(separator: ", ")
        }
    }

    private func updateBookmarkButton() {
        let refs = groupedReferences(allRefs)
        let saved = !refs.isEmpty && refs.allSatisfy(bookmarked.contains)
        bookmarks.configuration?.title = saved ? "Remove saved \(refs.count == 1 ? "bookmark" : "bookmarks")"
            : allRefs.count <= 1 ? "Bookmark" : refs.count == 1 ? "Bookmark range" : "Bookmark all ranges"
        bookmarks.configuration?.image = UIImage(systemName: saved ? "bookmark.slash" : "bookmark")
        bookmarks.accessibilityHint = refs.joined(separator: ". ")
    }

    private func toggleBookmarks(_ refs: [String]) {
        guard !refs.isEmpty else { return }
        let missing = refs.filter { !bookmarked.contains($0) }
        if !missing.isEmpty {
            save(kind: "bookmarks", refs: missing)
            return
        }
        let title = refs.count == 1 ? "Remove bookmark?" : "Remove \(refs.count) bookmarks?"
        let alert = UIAlertController(title: title, message: refs.joined(separator: "\n"), preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "Cancel", style: .cancel))
        alert.addAction(UIAlertAction(title: "Remove", style: .destructive) { [weak self] _ in
            self?.save(kind: "bookmarks", refs: refs, value: "remove")
        })
        present(alert, animated: true)
    }

    private func promptForList() {
        guard (snapshot["listCount"] as? Int ?? 0) + pendingLists < 100 else {
            status.text = "You have 100 lists. Delete a list in Imported Passages to make room."
            return
        }
        let alert = UIAlertController(title: "Save to Imported Passages", message: "Save this list of references on this device.", preferredStyle: .alert)
        alert.addTextField { field in
            field.placeholder = "List name"
            field.text = self.passages.first?.ref
            field.clearButtonMode = .whileEditing
        }
        alert.addAction(UIAlertAction(title: "Cancel", style: .cancel))
        alert.addAction(UIAlertAction(title: "Save", style: .default) { [weak self, weak alert] _ in
            guard let self else { return }
            let title = alert?.textFields?.first?.text?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
            guard title.utf16.count <= 120 else { self.status.text = "Use a list name of up to 120 characters."; return }
            if self.save(kind: "list", refs: self.passages.map(\.ref), value: title.isEmpty ? "Imported passages" : title) {
                self.pendingLists += 1
                self.saveListButton.configuration?.title = "List saved"
                self.saveListButton.isEnabled = false
            }
        })
        present(alert, animated: true)
    }

    private func renderReader() {
        guard isViewLoaded else { return }
        if presentedViewController is ShareVersePalette { dismiss(animated: false) }
        let offset = reader.contentOffset
        let firstVisible = offset.y > 0 ? anchors.first { $0.row.convert($0.row.bounds, to: reader).maxY > offset.y } : nil
        let relativeY = firstVisible.map { $0.row.convert($0.row.bounds, to: reader).minY - offset.y } ?? 0
        readingStack.arrangedSubviews.forEach { readingStack.removeArrangedSubview($0); $0.removeFromSuperview() }
        anchors.removeAll()
        selectionRows.removeAll()
        selectButton.isHidden = allRefs.count < 2
        selectedRefs.formIntersection(allRefs)
        footer.isHidden = selecting
        let paragraph = NSMutableParagraphStyle()
        paragraph.lineSpacing = 6
        let font = UIFontMetrics(forTextStyle: .title2).scaledFont(for: scriptureFont.withSize(26 * textScale))
        for (index, passage) in passages.enumerated() {
            let section = UIStackView()
            section.axis = .vertical
            section.spacing = 20
            let heading = label("\(passage.ref) (\(displayCode(displayedVersions[passage.ref] ?? "BSB")))", style: .title2)
            heading.font = UIFontMetrics(forTextStyle: .title2).scaledFont(for: UIFont(name: "Georgia-Italic", size: 23) ?? scriptureFont.withSize(23))
            let copy = UIButton(type: .system)
            copy.setImage(UIImage(systemName: "doc.on.doc"), for: .normal)
            copy.accessibilityLabel = "Copy \(passage.ref)"
            copy.widthAnchor.constraint(equalToConstant: 44).isActive = true
            copy.heightAnchor.constraint(equalToConstant: 44).isActive = true
            copy.addAction(UIAction { [weak self] _ in self?.copyVerses(passage.verses.map(\.ref), index: index) }, for: .touchUpInside)
            let titleRow = UIStackView(arrangedSubviews: selecting ? [heading] : [heading, copy])
            titleRow.alignment = .center
            heading.accessibilityTraits.insert(.header)
            section.addArrangedSubview(titleRow)
            if let range = groupedReferences(passage.verses.map(\.ref)).first, passage.verses.count > 1, !selecting {
                let tools = UIStackView()
                tools.spacing = 8
                tools.distribution = .fillEqually
                func addTool(_ title: String, _ symbol: String, _ action: @escaping () -> Void) {
                    var config = UIButton.Configuration.tinted()
                    config.title = title
                    config.image = UIImage(systemName: symbol)
                    config.imagePadding = 6
                    config.cornerStyle = .capsule
                    config.titleLineBreakMode = .byWordWrapping
                    config.titleTextAttributesTransformer = UIConfigurationTextAttributesTransformer { attributes in
                        var result = attributes
                        result.font = UIFont.preferredFont(forTextStyle: .footnote)
                        return result
                    }
                    let button = UIButton(configuration: config, primaryAction: UIAction { _ in action() })
                    button.heightAnchor.constraint(greaterThanOrEqualToConstant: 44).isActive = true
                    button.accessibilityLabel = "\(title) for \(range)"
                    tools.addArrangedSubview(button)
                }
                if notes[range] != nil {
                    addTool("Edit note", "square.and.pencil") { [weak self] in self?.editNote(range, verses: passage.verses) }
                }
                if bookmarked.contains(range) {
                    addTool("Remove bookmark", "bookmark.slash") { [weak self] in self?.toggleBookmarks([range]) }
                }
                if !tools.arrangedSubviews.isEmpty {
                    section.setCustomSpacing(6, after: titleRow)
                    section.addArrangedSubview(tools)
                }
            }
            if let notice = notices[passage.ref] { section.addArrangedSubview(label(notice, style: .footnote, color: .secondaryLabel)) }
            var shownLabels = Set<String>()
            for verse in passage.verses {
                let combined = combinedLabels["\(displayedVersions[passage.ref] ?? "")|\(verse.ref)"]
                if !selecting, let combined, !shownLabels.insert(combined).inserted { continue }
                let number = UIButton(type: .system)
                number.setTitle((selecting ? nil : combined) ?? String(verse.ref.split(separator: ":").last ?? ""), for: .normal)
                number.titleLabel?.adjustsFontSizeToFitWidth = true
                number.titleLabel?.font = .preferredFont(forTextStyle: .caption1)
                number.setTitleColor(.secondaryLabel, for: .normal)
                number.widthAnchor.constraint(equalToConstant: 32).isActive = true
                number.heightAnchor.constraint(greaterThanOrEqualToConstant: 44).isActive = true
                number.accessibilityLabel = "Tools for \(verse.ref)"
                let body = UILabel()
                body.numberOfLines = 0
                body.adjustsFontForContentSizeCategory = true
                var attributes: [NSAttributedString.Key: Any] = [.font: font, .foregroundColor: UIColor.label, .paragraphStyle: paragraph]
                // Only actual Scripture glyphs receive color: no number, padding or trailing newline.
                if let color = highlights[verse.ref] {
                    attributes[.backgroundColor] = highlightColor(color)
                    attributes[.foregroundColor] = UIColor.black
                }
                body.attributedText = NSAttributedString(string: verse.text, attributes: attributes)
                body.isUserInteractionEnabled = true
                body.accessibilityTraits = [.staticText, .button]
                if selecting {
                    var config = UIButton.Configuration.plain()
                    config.title = number.currentTitle
                    config.imagePlacement = .top
                    config.contentInsets = .zero
                    config.imagePadding = 3
                    config.titleTextAttributesTransformer = UIConfigurationTextAttributesTransformer { attributes in
                        var result = attributes
                        result.font = UIFont.preferredFont(forTextStyle: .caption1)
                        return result
                    }
                    number.configuration = config
                    number.accessibilityLabel = verse.ref
                    body.accessibilityHint = "Toggles verse selection"
                    selectionRows.append((verse.ref, number, body))
                } else {
                    body.accessibilityHint = "Opens highlights, bookmark, note, and copy tools"
                }
                let open: () -> Void = { [weak self, weak number] in
                    guard let self, let number else { return }
                    self.verseTools(verse.ref, passageIndex: index, anchor: number)
                }
                number.addAction(UIAction { _ in open() }, for: .touchUpInside)
                let tap = ShareVerseTap(open)
                body.addGestureRecognizer(tap)
                body.accessibilityCustomActions = [UIAccessibilityCustomAction(name: selecting ? "Toggle selection" : "Verse tools", actionHandler: { _ in open(); return true })]
                let row = UIStackView(arrangedSubviews: [number, body])
                row.alignment = .top
                row.spacing = 6
                section.addArrangedSubview(row)
                anchors.append(("\(index)|\(verse.ref)", row))
                if notes[verse.ref] != nil || bookmarked.contains(verse.ref) {
                    let annotation = UIButton(type: .system)
                    let title = [bookmarked.contains(verse.ref) ? "Bookmarked" : nil, notes[verse.ref] != nil ? "View & edit note" : nil].compactMap { $0 }.joined(separator: " · ")
                    var config = UIButton.Configuration.plain()
                    config.title = title
                    config.image = UIImage(systemName: notes[verse.ref] != nil ? "note.text" : "bookmark.fill")
                    config.imagePadding = 6
                    config.baseForegroundColor = .secondaryLabel
                    annotation.configuration = config
                    annotation.contentHorizontalAlignment = .leading
                    annotation.addAction(UIAction { [weak self, weak number] _ in
                        guard let self, let number else { return }
                        if !self.selecting && self.notes[verse.ref] != nil { self.editNote(verse.ref, verses: [verse]) }
                        else { self.verseTools(verse.ref, passageIndex: index, anchor: number) }
                    }, for: .touchUpInside)
                    annotation.heightAnchor.constraint(greaterThanOrEqualToConstant: 44).isActive = true
                    section.addArrangedSubview(annotation)
                }
            }
            readingStack.addArrangedSubview(section)
            let separator = UIView()
            separator.backgroundColor = .separator
            separator.heightAnchor.constraint(equalToConstant: 0.5).isActive = true
            readingStack.addArrangedSubview(separator)
        }
        if !issues.isEmpty { readingStack.addArrangedSubview(label("References needing correction\n" + issues.joined(separator: "\n"), style: .footnote, color: .secondaryLabel)) }
        if !passages.isEmpty { readingStack.addArrangedSubview(footer) }
        var credits = copyrights
        for version in versions {
            guard let code = version["code"] as? String, displayedVersions.values.contains(code),
                  let credit = version["credit"] as? String else { continue }
            credits[code] = credit
        }
        for (version, copyright) in credits.sorted(by: { $0.key < $1.key }) {
            let attribution = UIStackView()
            attribution.axis = .vertical
            attribution.spacing = 8
            attribution.addArrangedSubview(label("\(displayCode(version)) · \(copyright)", style: .footnote, color: .secondaryLabel))
            for (title, url) in publisherLinks(version) {
                let link = UIButton(type: .system)
                link.setTitle(title, for: .normal)
                link.titleLabel?.font = .preferredFont(forTextStyle: .footnote)
                link.contentHorizontalAlignment = .leading
                link.heightAnchor.constraint(greaterThanOrEqualToConstant: 44).isActive = true
                link.addAction(UIAction { [weak self] _ in self?.present(SFSafariViewController(url: url), animated: true) }, for: .touchUpInside)
                attribution.addArrangedSubview(link)
            }
            readingStack.addArrangedSubview(attribution)
        }
        if selecting { refreshSelection() }
        view.layoutIfNeeded()
        var y = offset.y
        if let id = firstVisible?.id, let row = anchors.first(where: { $0.id == id })?.row {
            y = row.convert(row.bounds, to: reader).minY - relativeY
        }
        reader.setContentOffset(CGPoint(x: 0, y: max(0, min(y, reader.contentSize.height + reader.contentInset.bottom - reader.bounds.height))), animated: false)
    }

    private var allRefs: [String] {
        var seen = Set<String>()
        return passages.flatMap { $0.verses.map(\.ref) }.filter { seen.insert($0).inserted }
    }

    @objc private func toggleSelection() {
        selecting.toggle()
        selectedRefs.removeAll()
        selectionBar.isHidden = !selecting
        appearanceButton.isHidden = selecting
        toggleAll.isHidden = !selecting
        selectButton.configuration?.title = selecting ? "Done" : "Select"
        status.text = "Tap a verse for tools."
        renderReader()
    }

    @objc private func toggleAllVerses() {
        selectedRefs = selectedRefs.isEmpty ? Set(allRefs) : []
        refreshSelection()
    }

    private func refreshSelection() {
        status.text = selectedRefs.isEmpty ? "Tap verses to select." : "\(selectedRefs.count) selected"
        toggleAll.configuration?.title = selectedRefs.isEmpty ? "Select all" : "Clear"
        let refs = selectionInReadingOrder
        let grouped = groupedReferences(refs)
        let saved = !refs.isEmpty && grouped.allSatisfy(bookmarked.contains)
        let title = saved ? "Remove bookmark\(grouped.count > 1 ? "s" : "")"
            : refs.count <= 1 ? "Bookmark" : grouped.count == 1 ? "Bookmark range" : "Bookmark ranges"
        saveSelection.configuration?.title = title
        saveSelection.configuration?.image = UIImage(systemName: saved ? "bookmark.slash" : "bookmark")
        saveSelection.accessibilityLabel = title
        saveSelection.accessibilityHint = grouped.joined(separator: ". ")
        saveSelection.isEnabled = !refs.isEmpty
        copySelection.isEnabled = !refs.isEmpty
        var actions: [UIAction] = []
        if let ref = grouped.first, grouped.count == 1 {
            actions.append(UIAction(title: notes[ref] == nil ? "Add note" : "Edit note", image: UIImage(systemName: "square.and.pencil")) { [weak self] _ in
                guard let self else { return }
                var remaining = Set(refs)
                self.editNote(ref, verses: self.passages.flatMap(\.verses).filter { remaining.remove($0.ref) != nil })
            })
        }
        if refs.count > grouped.count {
            let individual = refs.allSatisfy(bookmarked.contains)
            actions.append(UIAction(title: individual ? "Remove individual bookmarks" : "Bookmark each verse", image: UIImage(systemName: "bookmark")) { [weak self] _ in
                self?.toggleBookmarks(refs)
            })
        }
        selectionMenu.menu = UIMenu(title: grouped.joined(separator: " · "), children: actions)
        selectionMenu.isHidden = actions.isEmpty && !refs.isEmpty
        selectionMenu.isEnabled = !actions.isEmpty
        colorSelection.isEnabled = !selectedRefs.isEmpty
        for row in selectionRows {
            let chosen = selectedRefs.contains(row.ref)
            row.number.configuration?.image = UIImage(systemName: chosen ? "checkmark.circle.fill" : "circle")
            row.number.accessibilityTraits = chosen ? [.button, .selected] : .button
            row.body.accessibilityTraits = chosen ? [.button, .selected] : .button
            row.body.backgroundColor = chosen ? accent.withAlphaComponent(0.10) : .clear
        }
    }

    private var selectionInReadingOrder: [String] {
        var remaining = selectedRefs
        return passages.flatMap { $0.verses.map { $0.ref } }.filter { remaining.remove($0) != nil }
    }

    @objc private func bookmarkSelection() {
        toggleBookmarks(groupedReferences(selectionInReadingOrder))
    }

    @objc private func highlightSelection() {
        guard !selectedRefs.isEmpty else { return }
        showPalette(title: "Highlight (\(selectedRefs.count))", refs: selectionInReadingOrder, anchor: colorSelection)
    }

    private func verseTools(_ ref: String, passageIndex: Int, anchor: UIView) {
        if selecting {
            if selectedRefs.remove(ref) == nil { selectedRefs.insert(ref) }
            refreshSelection()
            return
        }
        showPalette(title: ref, refs: [ref], anchor: anchor, passageIndex: passageIndex)
    }

    @objc private func bookmarkAll() { toggleBookmarks(groupedReferences(allRefs)) }
    @objc private func highlightAll() { showPalette(title: "Highlight all", refs: allRefs, anchor: highlightButton) }

    private func showPalette(title: String, refs: [String], anchor: UIView, passageIndex: Int? = nil) {
        guard presentedViewController == nil else { return }
        let palette = ShareVersePalette()
        palette.heading = title
        palette.accent = accent
        palette.swatches = swatches
        let legacy = ["#fde68a": "yellow", "#bfdbfe": "blue", "#fbcfe8": "pink", "#bbf7d0": "green", "#ddd6fe": "purple"]
        let selected = refs.count == 1 ? highlights[refs[0]] : nil
        palette.selectedColor = selected.map { legacy[$0] ?? $0 }
        palette.isBookmarked = refs.count == 1 && bookmarked.contains(refs[0])
        palette.hasVerseActions = passageIndex != nil
        palette.hasNote = refs.first.map { notes[$0] != nil } ?? false
        palette.onColor = { [weak self, weak palette] color in
            palette?.dismiss(animated: true) { self?.save(kind: "highlights", refs: refs, value: color) }
        }
        palette.onAction = { [weak self, weak palette] action in
            palette?.dismiss(animated: true) {
                guard let self, let index = passageIndex, self.passages.indices.contains(index), let ref = refs.first else { return }
                if action == "bookmark" { self.toggleBookmarks(refs) }
                if action == "note" { self.editNote(ref, verses: self.passages[index].verses.filter { $0.ref == ref }) }
                if action == "copy" { self.copyVerses(refs, index: index) }
            }
        }
        presentTools(palette, anchor: anchor, width: min(360, view.bounds.width - 32))
    }

    private func formattedCopy(_ refs: [String], index: Int? = nil) -> String {
        var remaining = Set(refs)
        var blocks: [String] = []
        for (i, passage) in passages.enumerated() where index == nil || index == i {
            let rows = passage.verses.filter { remaining.remove($0.ref) != nil }
            guard !rows.isEmpty else { continue }
            let code = displayedVersions[passage.ref] ?? "BSB"
            var seen = Set<String>()
            var lines: [String] = []
            var cited: [String] = []
            for row in rows {
                let parts = row.ref.components(separatedBy: ":")
                let label = combinedLabels["\(code)|\(row.ref)"] ?? parts[1]
                guard seen.insert(label).inserted else { continue }
                let bounds = label.split(separator: "-").compactMap { Int($0) }
                if let start = bounds.first, let end = bounds.last, start <= end {
                    cited += (start...end).map { "\(parts[0]):\($0)" }
                }
                lines.append(rows.count > 1 ? "\(label). \(row.text)" : row.text)
            }
            let citation = "\(groupedReferences(cited).joined(separator: ", ")) (\(displayCode(code)))"
            let text = lines.joined(separator: "\n")
            switch snapshot["format"] as? String {
            case "plain": blocks.append("\(text)\n\(citation)")
            case "compact": blocks.append("“\(lines.joined(separator: " "))” — \(citation)")
            default: blocks.append("“\(text)”\n— \(citation)")
            }
        }
        return blocks.joined(separator: "\n\n")
    }

    private func copyVerses(_ refs: [String], index: Int? = nil) {
        let text = formattedCopy(refs, index: index)
        guard !text.isEmpty else { return }
        UIPasteboard.general.string = text
        status.text = refs.count == 1 ? "Verse copied." : "Copied \(refs.count) verses."
        UIAccessibility.post(notification: .announcement, argument: status.text)
    }

    private func editNote(_ ref: String, verses: [Verse]) {
        let editor = ShareNoteController()
        editor.title = notes[ref] == nil ? "Add note" : "Edit note"
        editor.preview = "\(ref) · " + verses.map(\.text).joined(separator: " ")
        editor.initialText = notes[ref] ?? ""
        editor.onSave = { [weak self] text in self?.save(kind: "notes", refs: [ref], value: text) ?? false }
        let navigation = UINavigationController(rootViewController: editor)
        navigation.overrideUserInterfaceStyle = traitCollection.userInterfaceStyle
        navigation.presentationController?.delegate = editor
        present(navigation, animated: true)
    }

    @discardableResult private func save(kind: String, refs: [String], value: String = "") -> Bool {
        guard let store else { status.text = "Could not save. Please try again."; return false }
        var queue = store.array(forKey: inboxKey) as? [[String: String]] ?? []
        guard queue.count < 500 else { status.text = "Open Big Screen Bible to sync saved changes before adding more."; return false }
        guard let first = refs.first else { return false }
        var payload: [String: Any] = ["kind": kind, "refs": refs, "value": value,
            "sources": Array(Set(baselineVersions.values)), "owner": snapshot["owner"] as? String ?? "guest"]
        if kind == "notes" { payload["base"] = notes[first] ?? "" }
        guard let data = try? JSONSerialization.data(withJSONObject: payload), let text = String(data: data, encoding: .utf8) else { return false }
        queue.append(["id": UUID().uuidString, "text": text, "schema": "2"])
        store.set(queue, forKey: inboxKey)
        guard let saved = store.array(forKey: inboxKey) as? [[String: String]], saved == queue else {
            status.text = "Could not save. Please try again."; return false
        }
        if kind == "bookmarks" {
            if value == "remove" { bookmarked.subtract(refs) } else { bookmarked.formUnion(refs) }
        }
        if kind == "highlights" { for ref in refs { highlights[ref] = value == "none" ? nil : value } }
        if kind == "notes" { notes[refs[0]] = value.isEmpty ? nil : value }
        updateBookmarkButton()
        renderReader()
        switch kind {
        case "notes": status.text = value.isEmpty ? "Note deleted." : "Note saved."
        case "bookmarks":
            let action = value == "remove" ? "Removed" : "Bookmarked"
            status.text = refs.count == 1 ? "\(action) · \(first)" : "\(action) · \(refs.count) references"
        case "list": status.text = "List saved. Open Big Screen Bible to view it."
        default: status.text = "Saved · Changes appear when you next open Big Screen Bible."
        }
        UIAccessibility.post(notification: .announcement, argument: status.text)
        return true
    }

    private func displayCode(_ code: String) -> String {
        versions.first(where: { $0["code"] as? String == code })?["displayCode"] as? String ?? code
    }

    private func presentTools(_ controller: ShareToolsController, anchor: UIView, width: CGFloat) {
        controller.modalPresentationStyle = .popover
        controller.overrideUserInterfaceStyle = traitCollection.userInterfaceStyle
        controller.maximumHeight = min(540, max(180, view.bounds.height - 100))
        let popover = controller.popoverPresentationController
        popover?.backgroundColor = .secondarySystemBackground
        popover?.sourceView = anchor
        popover?.sourceRect = anchor.bounds
        popover?.permittedArrowDirections = [.up, .down]
        popover?.delegate = controller
        controller.sizeForPresentation(width: width)
        present(controller, animated: true)
    }

    @objc private func chooseVersion() {
        guard presentedViewController == nil else { return }
        let picker = ShareVersionPicker()
        picker.accent = accent
        picker.selectedVersion = selectedVersion
        picker.versions = versions.sorted { ($0["code"] as? String ?? "") < ($1["code"] as? String ?? "") }
        picker.languages = languages
        picker.offlineCodes = Set(ranges.keys)
        picker.recent = snapshot["showRecents"] as? Bool == false ? [] : recentCodes
        picker.showBadges = snapshot["showBadges"] as? Bool != false
        picker.onSelect = { [weak self, weak picker] code in
            guard let self else { return }
            self.store?.set(Array(([code] + self.recentCodes.filter { $0 != code }).prefix(3)), forKey: "bsbShareRecent")
            picker?.dismiss(animated: true) { self.selectVersion(code) }
        }
        presentTools(picker, anchor: versionButton, width: min(360, view.bounds.width - 32))
    }

    private func selectVersion(_ requested: String) {
        onlineTask?.cancel()
        generation = UUID()
        let version = versions.first(where: { $0["code"] as? String == requested })
        selectedVersion = version == nil ? offlineFallback : requested
        versionButton.configuration?.title = displayCode(selectedVersion)
        versionButton.accessibilityValue = displayCode(selectedVersion)
        retryButton.isHidden = true
        passages = baseline
        displayedVersions = baselineVersions
        notices.removeAll()
        copyrights.removeAll()
        loading = false
        if ranges[selectedVersion] != nil {
            for (index, passage) in baseline.enumerated() {
                let key = passage.ref.components(separatedBy: ":")[0]
                let numbers = passage.verses.compactMap { Int($0.ref.split(separator: ":").last ?? "") }
                if displayedVersions[passage.ref] != selectedVersion,
                   let verses = localVerses(key, numbers: numbers, code: selectedVersion) {
                    passages[index] = (passage.ref, verses)
                    displayedVersions[passage.ref] = selectedVersion
                }
                if displayedVersions[passage.ref] != requested {
                    notices[passage.ref] = "\(displayCode(requested)) unavailable. Showing \(displayCode(displayedVersions[passage.ref] ?? offlineFallback)) instead."
                }
            }
            status.text = notices.isEmpty ? "Tap a verse for tools." : "Offline replacements are labeled below."
            renderReader()
            return
        }
        guard let version, let endpoint = version["endpoint"] as? String, !endpoint.isEmpty,
              let base = online["url"] as? String, let key = online["anonKey"] as? String,
              let baseURL = URL(string: base), baseURL.scheme == "https", baseURL.host == "yyldnatfhzobyeqnvqjv.supabase.co" else {
            status.text = "Couldn’t connect. Showing offline text."
            retryButton.isHidden = false
            renderReader()
            return
        }
        loading = true
        status.text = "Loading \(displayCode(selectedVersion))… Offline text is available while you wait."
        for passage in passages { notices[passage.ref] = "Loading \(displayCode(selectedVersion))… showing offline text for now." }
        renderReader()
        let requestID = generation
        let code = selectedVersion
        let chapters = Array(Set(baseline.compactMap { $0.verses.first?.ref.components(separatedBy: ":").first })).sorted()
        let needsTracking = version["tracksFums"] as? Bool == true
        onlineTask = Task { @MainActor [weak self] in
            // Two requests at a time; responses are kept only for this share session.
            await withTaskGroup(of: (String, Data?).self) { group in
                var iterator = chapters.makeIterator()
                func enqueue(_ chapter: String) {
                    group.addTask {
                        var components = URLComponents(url: baseURL.appendingPathComponent("functions/v1/" + endpoint), resolvingAgainstBaseURL: false)!
                        components.queryItems = [URLQueryItem(name: "ref", value: chapter), URLQueryItem(name: "version", value: code)]
                        guard let url = components.url, !Task.isCancelled else { return (chapter, nil) }
                        var request = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 12)
                        request.setValue(key, forHTTPHeaderField: "apikey")
                        // The public publishable key is not a JWT. No account/session token enters the extension.
                        do {
                            let config = URLSessionConfiguration.ephemeral
                            config.urlCache = nil
                            let session = URLSession(configuration: config)
                            defer { session.invalidateAndCancel() }
                            let (data, response) = try await session.data(for: request)
                            guard let http = response as? HTTPURLResponse, http.statusCode == 200, data.count < 2_000_000 else { return (chapter, nil) }
                            return (chapter, data)
                        } catch { return (chapter, nil) }
                    }
                }
                for _ in 0..<2 { if let chapter = iterator.next() { enqueue(chapter) } }
                for await (chapter, data) in group {
                    guard !Task.isCancelled, let self, self.generation == requestID else { group.cancelAll(); return }
                    self.applyOnlineChapter(chapter, data: data, code: code, needsTracking: needsTracking)
                    if let next = iterator.next() { enqueue(next) }
                }
            }
            guard !Task.isCancelled, let self, self.generation == requestID else { return }
            self.loading = false
            let failures = self.notices.count
            self.retryButton.isHidden = failures == 0
            if self.selecting { self.refreshSelection(); return }
            self.status.text = failures == 0 ? "Tap a verse for tools." : "\(self.displayCode(code)) unavailable for \(failures) \(failures == 1 ? "passage" : "passages"). Showing offline text."
        }
    }

    private func applyOnlineChapter(_ chapter: String, data: Data?, code: String, needsTracking: Bool) {
        let payload = data.flatMap { try? JSONSerialization.jsonObject(with: $0) as? [String: Any] }
        let validVersion = payload?["version"] as? String == code
        let verses = validVersion ? payload?["verses"] as? [[String: Any]] ?? [] : []
        var texts: [Int: String] = [:]
        for verse in verses {
            if let n = verse["n"] as? Int, let text = verse["text"] as? String, !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty { texts[n] = text }
        }
        var displayed = false
        for index in passages.indices where baseline[index].verses.first?.ref.hasPrefix(chapter + ":") == true {
            let source = baseline[index]
            let translated = source.verses.compactMap { verse -> (ref: String, text: String)? in
                guard let n = Int(verse.ref.components(separatedBy: ":").last ?? ""), let text = texts[n] else { return nil }
                return (verse.ref, text)
            }
            if translated.count == source.verses.count && !translated.isEmpty {
                passages[index] = (source.ref, translated)
                displayedVersions[source.ref] = code
                notices.removeValue(forKey: source.ref)
                displayed = true
            } else {
                notices[source.ref] = "\(displayCode(code)) could not load this complete passage. Showing \(displayCode(displayedVersions[source.ref] ?? "BSB")) instead."
            }
        }
        if displayed {
            copyrights[code] = payload?["copyright"] as? String ?? (code == "ESV" ? "ESV® Bible © 2001 by Crossway. Used by permission. All rights reserved." : "")
            if needsTracking, let token = payload?["fumsToken"] as? String, !token.isEmpty { trackView(token) }
        }
        renderReader()
    }

    private func publisherLinks(_ code: String) -> [(String, URL)] {
        let links: [String: (String, String)] = [
            "NLT": ("Tyndale", "https://www.tyndale.com/"), "NKJV": ("Thomas Nelson", "https://www.thomasnelsonbibles.com/"),
            "CEV": ("American Bible Society", "https://www.americanbible.org/"), "ESV": ("ESV (Crossway)", "https://www.esv.org/"),
            "NASB1995": ("The Lockman Foundation", "https://www.lockman.org/"),
            "NASB2020": ("The Lockman Foundation", "https://www.lockman.org/"), "AMP": ("The Lockman Foundation", "https://www.lockman.org/"),
            "NIV": ("Biblica", "https://www.biblica.com/"), "NIRV": ("Biblica", "https://www.biblica.com/")]
        var result: [(String, URL)] = []
        if let source = versions.first(where: { $0["code"] as? String == code })?["source"] as? String,
           let url = URL(string: source), url.scheme == "https" { result.append(("Translation source", url)) }
        if let link = links[code], let url = URL(string: link.1) { result.append((link.0, url)) }
        if ["NLT", "NKJV", "CEV"].contains(code) { result.append(("API.Bible", URL(string: "https://api.bible/")!)) }
        if code == "ESV" { result.append(("Full ESV copyright and copying limits", URL(string: "https://bigscreenbible.com/terms/#bible-rights")!)) }
        return result
    }

    private func trackView(_ token: String) {
        guard trackedTokens.insert(token).inserted else { return }
        if let store {
            var pending = store.stringArray(forKey: "bsbShareFumsInbox") ?? []
            if !pending.contains(token) { pending.append(token); store.set(pending, forKey: "bsbShareFumsInbox") }
        }
        if tracker == nil {
            let config = WKWebViewConfiguration()
            // Dedicated provider storage, with no main-app cookies or sign-in credentials.
            config.websiteDataStore = .default()
            let web = WKWebView(frame: CGRect(x: 0, y: 0, width: 1, height: 1), configuration: config)
            web.navigationDelegate = self
            web.isHidden = true
            view.addSubview(web)
            tracker = web
            web.loadHTMLString("""
            <!doctype html><meta name="referrer" content="no-referrer">
            <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' https://pkg.api.bible; connect-src https://fums.api.bible">
            <script>window.fumsData=[];window.fums=function(){fumsData.push(arguments);};</script>
            <script src="https://pkg.api.bible/fumsV3.min.js" onload="window.bsbFumsReady=true"></script>
            """, baseURL: URL(string: "https://bigscreenbible.com/"))
        } else if tracker?.isLoading == false { deliverTracking() }
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) { deliverTracking() }

    private func deliverTracking() {
        let pending = store?.stringArray(forKey: "bsbShareFumsInbox") ?? Array(trackedTokens)
        guard !pending.isEmpty else { return }
        tracker?.callAsyncJavaScript("""
        if (!window.bsbFumsReady) return false;
        await window.fums('trackView', tokens);
        return true;
        """, arguments: ["tokens": pending], in: nil, in: .page) { [weak self] result in
            guard case .success(let value) = result, value as? Bool == true, let store = self?.store else { return }
            let latest = store.stringArray(forKey: "bsbShareFumsInbox") ?? []
            store.set(latest.filter { !pending.contains($0) }, forKey: "bsbShareFumsInbox")
        }
    }

    private func highlightColor(_ value: String) -> UIColor {
        // Legacy pastel values are rendered with their matching standard swatch.
        let legacy = ["#fde68a": "yellow", "#bfdbfe": "blue", "#fbcfe8": "pink", "#bbf7d0": "green", "#ddd6fe": "purple"]
        let name = legacy[value] ?? value
        let hex = swatches.first(where: { $0["value"] == name })?["hex"] ?? value
        let rgb = UInt32(hex.dropFirst(), radix: 16) ?? 0xfff740
        return UIColor(red: CGFloat((rgb >> 16) & 255) / 255, green: CGFloat((rgb >> 8) & 255) / 255, blue: CGFloat(rgb & 255) / 255, alpha: 1)
    }

    @objc private func close() {
        onlineTask?.cancel()
        tracker?.stopLoading()
        extensionContext?.completeRequest(returningItems: nil)
    }

    deinit { onlineTask?.cancel() }

}

private final class ShareNoteController: UIViewController, UITextViewDelegate, UIAdaptivePresentationControllerDelegate {
    let input = UITextView()
    var initialText = ""
    var preview = ""
    var onSave: ((String) -> Bool)?

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .systemBackground
        let passage = UILabel()
        passage.text = preview
        passage.numberOfLines = 3
        passage.font = .preferredFont(forTextStyle: .subheadline)
        passage.adjustsFontForContentSizeCategory = true
        passage.textColor = .secondaryLabel
        passage.setContentCompressionResistancePriority(.defaultLow, for: .vertical)
        input.text = initialText
        input.delegate = self
        input.font = .preferredFont(forTextStyle: .body)
        input.adjustsFontForContentSizeCategory = true
        input.accessibilityLabel = "Verse note"
        let stack = UIStackView(arrangedSubviews: [passage, input])
        stack.axis = .vertical
        stack.spacing = 8
        stack.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(stack)
        NSLayoutConstraint.activate([
            stack.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor, constant: 8),
            stack.leadingAnchor.constraint(equalTo: view.safeAreaLayoutGuide.leadingAnchor, constant: 16),
            stack.trailingAnchor.constraint(equalTo: view.safeAreaLayoutGuide.trailingAnchor, constant: -16),
            stack.bottomAnchor.constraint(equalTo: view.keyboardLayoutGuide.topAnchor)
        ])
        navigationItem.leftBarButtonItem = UIBarButtonItem(barButtonSystemItem: .cancel, target: self, action: #selector(cancel))
        navigationItem.rightBarButtonItem = UIBarButtonItem(barButtonSystemItem: .save, target: self, action: #selector(save))
        if !initialText.isEmpty {
            let delete = UIBarButtonItem(barButtonSystemItem: .trash, target: self, action: #selector(deleteNote))
            delete.accessibilityLabel = "Delete note"
            delete.tintColor = .systemRed
            navigationItem.rightBarButtonItems?.append(delete)
        }
        textViewDidChange(input)
    }

    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        navigationController?.presentationController?.delegate = self
        if initialText.isEmpty { input.becomeFirstResponder() }
    }

    func textViewDidChange(_ textView: UITextView) {
        let changed = textView.text != initialText
        navigationController?.isModalInPresentation = changed
        navigationItem.rightBarButtonItems?.first?.isEnabled = changed && !textView.text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
    }

    func presentationControllerDidAttemptToDismiss(_ presentationController: UIPresentationController) { cancel() }

    private func confirm(_ title: String, action: String, completion: @escaping () -> Void) {
        let alert = UIAlertController(title: title, message: nil, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "Keep editing", style: .cancel))
        alert.addAction(UIAlertAction(title: action, style: .destructive) { _ in completion() })
        present(alert, animated: true)
    }

    @objc private func cancel() {
        guard input.text != initialText else { dismiss(animated: true); return }
        confirm("Discard unsaved changes?", action: "Discard") { [weak self] in self?.dismiss(animated: true) }
    }

    @objc private func deleteNote() {
        confirm("Delete this note?", action: "Delete note") { [weak self] in self?.commit("") }
    }

    @objc private func save() {
        let text = input.text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !text.isEmpty else { return }
        commit(text)
    }

    private func commit(_ text: String) {
        let tooLong = text.utf16.count > 20000
        if !tooLong, onSave?(text) == true { dismiss(animated: true); return }
        let alert = UIAlertController(title: tooLong ? "Note too long" : "Couldn’t save note",
            message: tooLong ? "Please keep notes to 20,000 characters or fewer." : "Your edit is still here. Copy it before closing, then open Big Screen Bible to sync pending changes.",
            preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "OK", style: .default))
        present(alert, animated: true)
    }
}

private extension UIFont {
    func withTraits(_ traits: UIFontDescriptor.SymbolicTraits) -> UIFont {
        guard let descriptor = fontDescriptor.withSymbolicTraits(fontDescriptor.symbolicTraits.union(traits)) else { return self }
        return UIFont(descriptor: descriptor, size: pointSize)
    }
}

private final class ShareVerseTap: UITapGestureRecognizer {
    private let perform: () -> Void
    init(_ perform: @escaping () -> Void) {
        self.perform = perform
        super.init(target: nil, action: nil)
        addTarget(self, action: #selector(run))
    }
    @objc private func run() { perform() }
}


// Size real presented content, including the popover's arrow safe area. Scroll
// when the system gives us less room rather than clipping controls at the edges.
private class ShareToolsController: UIViewController, UIPopoverPresentationControllerDelegate {
    let pinned = UIStackView()
    let contentStack = UIStackView()
    let scroll = UIScrollView()
    var maximumHeight: CGFloat = 600
    var accent: UIColor = .systemBrown
    private let padding: CGFloat = 20

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .secondarySystemBackground
        view.tintColor = accent
        let surface = UIView()
        surface.backgroundColor = .secondarySystemBackground
        surface.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(surface)
        NSLayoutConstraint.activate([
            surface.leadingAnchor.constraint(equalTo: view.leadingAnchor), surface.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            surface.topAnchor.constraint(equalTo: view.topAnchor), surface.bottomAnchor.constraint(equalTo: view.bottomAnchor)
        ])
        pinned.translatesAutoresizingMaskIntoConstraints = false
        pinned.axis = .vertical
        pinned.spacing = 6
        view.addSubview(pinned)
        if self is ShareVersionPicker {
            pinned.isLayoutMarginsRelativeArrangement = true
            pinned.directionalLayoutMargins = .init(top: 0, leading: 0, bottom: 12, trailing: 0)
        } else {
            pinned.heightAnchor.constraint(equalToConstant: 0).isActive = true
        }
        scroll.translatesAutoresizingMaskIntoConstraints = false
        scroll.alwaysBounceVertical = false
        view.addSubview(scroll)
        contentStack.axis = .vertical
        contentStack.spacing = 14
        contentStack.translatesAutoresizingMaskIntoConstraints = false
        scroll.addSubview(contentStack)
        NSLayoutConstraint.activate([
            pinned.leadingAnchor.constraint(equalTo: scroll.leadingAnchor),
            pinned.trailingAnchor.constraint(equalTo: scroll.trailingAnchor),
            pinned.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor, constant: padding),
            scroll.topAnchor.constraint(equalTo: pinned.bottomAnchor),
            scroll.bottomAnchor.constraint(equalTo: view.safeAreaLayoutGuide.bottomAnchor, constant: -padding),
            scroll.leadingAnchor.constraint(equalTo: view.safeAreaLayoutGuide.leadingAnchor, constant: padding),
            scroll.trailingAnchor.constraint(equalTo: view.safeAreaLayoutGuide.trailingAnchor, constant: -padding),
            contentStack.topAnchor.constraint(equalTo: scroll.contentLayoutGuide.topAnchor),
            contentStack.bottomAnchor.constraint(equalTo: scroll.contentLayoutGuide.bottomAnchor),
            contentStack.leadingAnchor.constraint(equalTo: scroll.contentLayoutGuide.leadingAnchor),
            contentStack.trailingAnchor.constraint(equalTo: scroll.contentLayoutGuide.trailingAnchor),
            contentStack.widthAnchor.constraint(equalTo: scroll.frameLayoutGuide.widthAnchor)
        ])
    }

    func addHeader(_ text: String) {
        let title = UILabel()
        title.text = text
        title.font = .preferredFont(forTextStyle: .subheadline)
        title.adjustsFontForContentSizeCategory = true
        title.numberOfLines = 0
        let close = UIButton(type: .system)
        close.setImage(UIImage(systemName: "xmark"), for: .normal)
        close.tintColor = .secondaryLabel
        close.accessibilityLabel = "Close \(text)"
        close.widthAnchor.constraint(equalToConstant: 44).isActive = true
        close.heightAnchor.constraint(equalToConstant: 44).isActive = true
        close.addAction(UIAction { [weak self] _ in self?.dismiss(animated: true) }, for: .touchUpInside)
        let header = UIStackView(arrangedSubviews: [title, close])
        header.alignment = .center
        header.spacing = 10
        if self is ShareVersionPicker { pinned.addArrangedSubview(header) }
        else { contentStack.addArrangedSubview(header) }
    }

    func sizeForPresentation(width: CGFloat) {
        preferredContentSize.width = width
        loadViewIfNeeded()
        if self is ShareVersionPicker {
            preferredContentSize = CGSize(width: width, height: maximumHeight)
            return
        }
        let fittingWidth = max(1, width - padding * 2)
        let height = contentStack.systemLayoutSizeFitting(CGSize(width: fittingWidth, height: 0), withHorizontalFittingPriority: .required, verticalFittingPriority: .fittingSizeLevel).height
        preferredContentSize = CGSize(width: width, height: min(maximumHeight, height + padding * 2 + 16))
    }

    override func viewDidLayoutSubviews() {
        super.viewDidLayoutSubviews()
        guard !(self is ShareVersionPicker), scroll.bounds.width > 0 else { return }
        let height = contentStack.systemLayoutSizeFitting(CGSize(width: scroll.bounds.width, height: 0), withHorizontalFittingPriority: .required, verticalFittingPriority: .fittingSizeLevel).height
        let wanted = min(maximumHeight, height + padding * 2 + view.safeAreaInsets.top + view.safeAreaInsets.bottom)
        if abs(wanted - preferredContentSize.height) > 1 { preferredContentSize.height = wanted }
    }

    func adaptivePresentationStyle(for controller: UIPresentationController) -> UIModalPresentationStyle { .none }
    func adaptivePresentationStyle(for controller: UIPresentationController, traitCollection: UITraitCollection) -> UIModalPresentationStyle { .none }
}

private final class ShareVersePalette: ShareToolsController {
    var heading = ""
    var swatches: [[String: String]] = []
    var selectedColor: String?
    var isBookmarked = false
    var hasVerseActions = true
    var hasNote = false
    var onColor: ((String) -> Void)?
    var onAction: ((String) -> Void)?

    override func viewDidLoad() {
        super.viewDidLoad()
        addHeader(heading)
        // Six circles in site order; wrap on narrow phones to retain 44-point targets.
        let columns = preferredContentSize.width >= 344 ? 6 : 3
        for start in stride(from: 0, to: swatches.count, by: columns) {
            let row = UIStackView()
            row.distribution = .fillEqually
            row.spacing = 6
            for swatch in swatches[start..<min(start + columns, swatches.count)] {
                guard let value = swatch["value"], let hex = swatch["hex"], let name = swatch["name"] else { continue }
                let button = UIButton(type: .system)
                let rgb = UInt32(hex.dropFirst(), radix: 16) ?? 0xfff740
                var config = UIButton.Configuration.filled()
                config.baseBackgroundColor = UIColor(red: CGFloat((rgb >> 16) & 255) / 255, green: CGFloat((rgb >> 8) & 255) / 255, blue: CGFloat(rgb & 255) / 255, alpha: 1)
                config.baseForegroundColor = .black
                config.cornerStyle = .capsule
                config.image = selectedColor == value ? UIImage(systemName: "checkmark") : nil
                button.configuration = config
                button.heightAnchor.constraint(equalToConstant: 44).isActive = true
                button.accessibilityLabel = "Highlight \(name.lowercased())"
                if selectedColor == value { button.accessibilityTraits.insert(.selected) }
                button.addAction(UIAction { [weak self] _ in self?.onColor?(value) }, for: .touchUpInside)
                let slot = UIView()
                button.translatesAutoresizingMaskIntoConstraints = false
                slot.addSubview(button)
                NSLayoutConstraint.activate([
                    button.centerXAnchor.constraint(equalTo: slot.centerXAnchor),
                    button.centerYAnchor.constraint(equalTo: slot.centerYAnchor),
                    button.widthAnchor.constraint(equalToConstant: 44),
                    slot.heightAnchor.constraint(equalToConstant: 44),
                    slot.widthAnchor.constraint(greaterThanOrEqualToConstant: 44)
                ])
                row.addArrangedSubview(slot)
            }
            contentStack.addArrangedSubview(row)
        }
        let clear = UIButton(type: .system)
        var config = UIButton.Configuration.plain()
        config.title = "Remove highlight"
        config.image = UIImage(systemName: "eraser")
        config.imagePadding = 8
        config.baseForegroundColor = .secondaryLabel
        clear.configuration = config
        clear.heightAnchor.constraint(greaterThanOrEqualToConstant: 44).isActive = true
        clear.addAction(UIAction { [weak self] _ in self?.onColor?("none") }, for: .touchUpInside)
        contentStack.addArrangedSubview(clear)
        if hasVerseActions {
            let divider = UIView()
            divider.backgroundColor = .separator
            divider.heightAnchor.constraint(equalToConstant: 0.5).isActive = true
            contentStack.addArrangedSubview(divider)
            let row = UIStackView()
            row.distribution = .fillEqually
            row.spacing = 4
            for (title, symbol, action) in [(isBookmarked ? "Remove bookmark" : "Bookmark", isBookmarked ? "bookmark.fill" : "bookmark", "bookmark"), (hasNote ? "Edit note" : "Add note", "square.and.pencil", "note"), ("Copy", "doc.on.doc", "copy")] {
                let button = UIButton(type: .system)
                var config = UIButton.Configuration.plain()
                config.title = title
                config.image = UIImage(systemName: symbol)
                config.imagePlacement = .top
                config.imagePadding = 8
                config.contentInsets = NSDirectionalEdgeInsets(top: 6, leading: 2, bottom: 6, trailing: 2)
                config.baseForegroundColor = .label
                config.titleTextAttributesTransformer = UIConfigurationTextAttributesTransformer { attributes in
                    var result = attributes
                    result.font = UIFont.preferredFont(forTextStyle: .caption1)
                    return result
                }
                button.configuration = config
                button.configuration?.titleLineBreakMode = .byWordWrapping
                button.heightAnchor.constraint(greaterThanOrEqualToConstant: 56).isActive = true
                button.addAction(UIAction { [weak self] _ in self?.onAction?(action) }, for: .touchUpInside)
                row.addArrangedSubview(button)
            }
            contentStack.addArrangedSubview(row)
        }
    }
}

private final class ShareVersionPicker: ShareToolsController {
    var versions: [[String: Any]] = []
    var selectedVersion = "BSB"
    var languages: [[String]] = []
    var offlineCodes = Set<String>()
    var recent: [String] = []
    var showBadges = true
    private var language = ""
    private var offlineOnly = false
    private let search = UISearchTextField()
    private let globe = UIButton(type: .system)
    private let offlineFilter = UIButton(type: .system)
    private let recentRow = UIStackView()
    private let recentHeading = UILabel()
    var onSelect: ((String) -> Void)?

    override func viewDidLoad() {
        super.viewDidLoad()
        addHeader("Bible version")
        contentStack.spacing = 6
        search.placeholder = "Search versions"
        search.backgroundColor = .tertiarySystemBackground
        search.layer.cornerRadius = 12
        search.clipsToBounds = true
        search.accessibilityLabel = "Search Bible versions"
        search.autocorrectionType = .no
        search.spellCheckingType = .no
        search.returnKeyType = .done
        search.addAction(UIAction { [weak self] _ in self?.reloadRows() }, for: .editingChanged)
        search.addAction(UIAction { [weak self] _ in self?.search.resignFirstResponder() }, for: .editingDidEndOnExit)
        globe.accessibilityLabel = "Filter by language"
        globe.showsMenuAsPrimaryAction = true
        offlineFilter.accessibilityLabel = "Offline versions only"
        globe.toolTip = "Filter by language"
        offlineFilter.addAction(UIAction { [weak self] _ in
            self?.offlineOnly.toggle()
            self?.reloadRows()
        }, for: .touchUpInside)
        for button in [globe, offlineFilter] {
            button.widthAnchor.constraint(equalToConstant: 44).isActive = true
        }
        let filters = UIStackView(arrangedSubviews: [search, globe, offlineFilter])
        filters.heightAnchor.constraint(greaterThanOrEqualToConstant: 44).isActive = true
        pinned.addArrangedSubview(filters)
        recentHeading.text = "Recently used"
        recentHeading.font = .preferredFont(forTextStyle: .caption1)
        recentHeading.textColor = .secondaryLabel
        recentRow.spacing = 6
        recentRow.distribution = .fillEqually
        pinned.addArrangedSubview(recentHeading)
        pinned.addArrangedSubview(recentRow)
        for code in recent {
            let chip = UIButton(type: .system)
            var config = UIButton.Configuration.tinted()
            config.cornerStyle = .capsule
            config.title = versions.first { $0["code"] as? String == code }?["displayCode"] as? String ?? code
            config.contentInsets = .init(top: 6, leading: 3, bottom: 6, trailing: 3)
            chip.configuration = config
            chip.titleLabel?.adjustsFontSizeToFitWidth = true
            chip.heightAnchor.constraint(greaterThanOrEqualToConstant: 44).isActive = true
            chip.addAction(UIAction { [weak self] _ in self?.onSelect?(code) }, for: .touchUpInside)
            recentRow.addArrangedSubview(chip)
        }
        scroll.keyboardDismissMode = .onDrag
        reloadRows()
    }

    override func viewDidLayoutSubviews() {
        super.viewDidLayoutSubviews()
        updateRecentVisibility()
    }

    private func updateRecentVisibility() {
        let hide = recent.isEmpty || !(search.text ?? "").isEmpty || !language.isEmpty || offlineOnly || view.bounds.height < 355
        if recentRow.isHidden != hide {
            recentRow.isHidden = hide
            recentHeading.isHidden = hide
        }
    }

    private func normalized(_ term: String) -> String {
        term.folding(options: [.diacriticInsensitive, .caseInsensitive], locale: .current)
            .filter { !$0.isWhitespace && $0 != "-" && $0 != "." }
    }

    private func reloadRows() {
        let options = [["", "All languages"]] + languages
        globe.menu = UIMenu(children: options.map { item in
            UIAction(title: item[1], state: language == item[0] ? .on : .off) { [weak self] _ in
                self?.language = item[0]
                self?.reloadRows()
            }
        })
        globe.setImage(UIImage(systemName: "globe"), for: .normal)
        globe.accessibilityValue = options.first { $0[0] == language }?[1]
        globe.backgroundColor = language.isEmpty ? .clear : accent.withAlphaComponent(0.15)
        globe.layer.cornerRadius = 12
        offlineFilter.setImage(UIImage(systemName: offlineOnly ? "arrow.down.circle.fill" : "arrow.down.circle"), for: .normal)
        offlineFilter.accessibilityTraits = offlineOnly ? [.button, .selected] : .button
        offlineFilter.toolTip = offlineOnly ? "Show all versions" : "Show offline versions only"
        search.placeholder = offlineOnly ? "Search offline" : "Search versions"
        updateRecentVisibility()
        contentStack.arrangedSubviews.forEach { $0.removeFromSuperview() }
        let query = normalized(search.text ?? "")
        for item in languages where language.isEmpty || item[0] == language {
            let matches = versions.filter { version in
                guard let code = version["code"] as? String, (version["language"] as? String ?? "en") == item[0],
                      !offlineOnly || offlineCodes.contains(code) else { return false }
                return query.isEmpty || [code, version["displayCode"] as? String ?? "", version["name"] as? String ?? "", item[1]]
                    .contains { normalized($0).contains(query) }
            }
            guard !matches.isEmpty else { continue }
            let heading = UILabel()
            heading.font = .preferredFont(forTextStyle: .footnote).withTraits(.traitBold)
            heading.textColor = .secondaryLabel
            heading.accessibilityTraits = .header
            heading.text = item[1]
            contentStack.addArrangedSubview(heading)
            for version in matches { addVersion(version) }
        }
        if contentStack.arrangedSubviews.isEmpty {
            let empty = UILabel()
            empty.text = "No matching versions"
            empty.textColor = .secondaryLabel
            empty.numberOfLines = 0
            contentStack.addArrangedSubview(empty)
        }
        scroll.setContentOffset(.zero, animated: false)
    }

    private func addVersion(_ version: [String: Any]) {
        guard let code = version["code"] as? String, let name = version["name"] as? String else { return }
        let offline = showBadges && offlineCodes.contains(code)
        let selected = code == selectedVersion
        let button = UIButton(type: .system)
        var config = UIButton.Configuration.plain()
        config.title = version["displayCode"] as? String ?? code
        config.subtitle = name + (offline ? " · Offline" : "")
        config.titleAlignment = .leading
        config.imagePlacement = .trailing
        config.image = selected ? UIImage(systemName: "checkmark.circle.fill") : nil
        config.baseForegroundColor = .label
        config.background.backgroundColor = selected ? accent.withAlphaComponent(0.12) : .clear
        config.background.cornerRadius = 12
        config.contentInsets = NSDirectionalEdgeInsets(top: 10, leading: 12, bottom: 10, trailing: 12)
        config.titleTextAttributesTransformer = UIConfigurationTextAttributesTransformer { attributes in
            var result = attributes; result.font = UIFont.preferredFont(forTextStyle: .body); return result
        }
        config.subtitleTextAttributesTransformer = UIConfigurationTextAttributesTransformer { attributes in
            var result = attributes
            result.font = UIFont.preferredFont(forTextStyle: .caption1)
            result.foregroundColor = UIColor.secondaryLabel
            return result
        }
        config.subtitleLineBreakMode = .byWordWrapping
        button.configuration = config
        button.contentHorizontalAlignment = .leading
        button.heightAnchor.constraint(greaterThanOrEqualToConstant: 60).isActive = true
        if selected { button.accessibilityTraits.insert(.selected) }
        button.addAction(UIAction { [weak self] _ in self?.onSelect?(code) }, for: .touchUpInside)
        contentStack.addArrangedSubview(button)
    }
}
