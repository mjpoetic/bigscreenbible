#!/bin/bash
# Run with a booted iOS simulator. No app installation or network needed.
set -euo pipefail
cd "$(dirname "$0")/.."
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
# Isolate preferences and point the command-line harness at the same resource files as Xcode.
sed -e 's/UserDefaults(suiteName: "group.com.bigscreenbible.app")/UserDefaults(suiteName: CommandLine.arguments[2])/' \
    -e 's/Bundle.main.bundleURL.deletingLastPathComponent().deletingLastPathComponent()/URL(fileURLWithPath: CommandLine.arguments[1])/' \
    -e 's/Bundle.main.url(forResource: "passage-import", withExtension: "js")/URL(string: "public\/assets\/passage-import.js", relativeTo: URL(fileURLWithPath: CommandLine.arguments[1], isDirectory: true))/' \
    -e 's/Bundle.main.url(forResource: "passage-import-catalog", withExtension: "json")/URL(string: "catalog.json", relativeTo: URL(fileURLWithPath: CommandLine.arguments[1], isDirectory: true))/' \
    ios/App/PassageShare/ShareViewController.swift > "$work/main.swift"
ln -s "$PWD" "$work/public"
ln -s "$PWD/ios/App/PassageShare/passage-import-catalog.json" "$work/catalog.json"
cat >> "$work/main.swift" <<'SWIFT'

extension ShareViewController {
    func checkSelectionLayout() {
        let verses = (8...14).map { ("Romans 10:\($0)", "For with your heart you believe and are justified, and with your mouth you confess and are saved.") }
        passages = [("Romans 10:8-14", verses)]
        highlights = [verses[0].0:"blue", verses[1].0:"yellow"]
        bookmarked = [verses[1].0]
        for width in [320,390,440,850] {
            view.frame = CGRect(x:0,y:0,width:width,height:760)
            renderReader()
            let before = readingStack.bounds.width
            toggleSelection()
            let during = readingStack.bounds.width
            let body = selectionRows[0].body.bounds.width
            selectionRows[0].number.sendActions(for:.touchUpInside)
            selectionRows[2].number.sendActions(for:.touchUpInside)
            view.layoutIfNeeded()
            let expected = min(reader.bounds.width - 8, 720)
            precondition(before == expected && during == expected && readingStack.bounds.width == expected)
            precondition(body >= expected - 44)
            precondition(selectionInReadingOrder == ["Romans 10:8", "Romans 10:10"])
            precondition(groupedReferences(selectionInReadingOrder) == ["Romans 10:8, 10"])
            precondition(saveSelection.configuration?.title == "Bookmark range")
            precondition(selectionMenu.menu?.children.contains { $0.title == "Bookmark each verse" } == true)
            precondition(saveSelection.bounds.width >= 100 && reader.bounds.height > 240)
            toggleSelection()
            precondition(readingStack.bounds.width == expected && selectedRefs.isEmpty)
            print("Share selection width passed at", width)
        }
    }
}
extension ShareViewController {
    func checkShareReader() {
        let defaults = store!
        defaults.removePersistentDomain(forName: CommandLine.arguments[2])
        defer { defaults.removePersistentDomain(forName: CommandLine.arguments[2]) }
        defaults.set(["preferred": "WEB", "fallback": "ASV", "versions": ["ESV"], "scale": 1.2, "owner": "guest"] as [String: Any], forKey: "bsbShareReaderSnapshot")
        view.frame = CGRect(x:0, y:0, width:390, height:760)
        showText("John 3:16-18,20; John 3:17; Psalm 23:1-2")
        precondition(selectedVersion == "WEB" && passages.count == 3, status.text ?? "No text")
        precondition(ranges.count == 13 && Set(baselineVersions.values) == ["ASV"])
        for code in ranges.keys {
            selectVersion(code)
            precondition(notices.isEmpty && Set(displayedVersions.values) == [code], code)
            precondition(passages[0].verses.count == 4 && passages[2].verses.count == 2)
        }
        selectVersion("KJV")
        let refs = ["John 3:16-18, 20", "Psalm 23:1-2"]
        precondition(groupedReferences(allRefs) == refs)
        let copy = formattedCopy(allRefs)
        precondition(copy.contains("only begotten Son") && copy.contains("John 3:16-18, 20 (KJV)") && copy.contains("Psalm 23:1-2 (KJV)"))
        precondition(copy.components(separatedBy: "17. ").count == 2)
        toggleSelection()
        toggleAllVerses()
        precondition(saveSelection.configuration?.title == "Bookmark ranges")
        bookmarkSelection()
        precondition(bookmarked == Set(refs))
        precondition(saveSelection.configuration?.title == "Remove bookmarks")
        precondition(save(kind: "bookmarks", refs: refs, value: "remove"))
        precondition(bookmarked.isEmpty)
        toggleSelection()
        bookmarkAll()
        precondition(bookmarked == Set(refs))
        precondition(save(kind: "notes", refs: [refs[0]], value: "First"))
        precondition(save(kind: "notes", refs: [refs[0]], value: "Second"))
        let queue = defaults.array(forKey: inboxKey) as! [[String: String]]
        let note = try! JSONSerialization.jsonObject(with: Data(queue.last!["text"]!.utf8)) as! [String: Any]
        precondition(note["base"] as? String == "First")
        precondition(save(kind: "list", refs: passages.map(\.ref), value: "Study"))
        precondition(textScale == 1.2)
        applySize(0.8)
        precondition(textScale == 0.8 && defaults.double(forKey: "bsbShareTextScale") == 0.8)
        let again = ShareViewController()
        again.view.frame = view.frame
        again.showText("John 3:16-18,20; Psalm 23:1-2")
        precondition(again.textScale == 0.8 && again.notes[refs[0]] == "Second" && again.bookmarked == Set(refs))
        again.applySize(nil)
        precondition(again.textScale == 1.2 && defaults.object(forKey: "bsbShareTextScale") == nil)
        let picker = ShareVersionPicker()
        picker.languages = languages
        picker.versions = versions
        picker.offlineCodes = Set(ranges.keys)
        picker.recent = ["KJV", "WEB", "ASV"]
        picker.sizeForPresentation(width: 330)
        picker.view.frame = CGRect(x: 0, y: 0, width: 330, height: 500)
        picker.view.layoutIfNeeded()
        precondition(picker.contentStack.arrangedSubviews.compactMap { $0 as? UIButton }.count == versions.count)
        let filters = picker.pinned.arrangedSubviews[1] as! UIStackView
        let search = filters.arrangedSubviews[0] as! UISearchTextField
        search.text = "Nueva Version Internacional"
        search.sendActions(for: .editingChanged)
        precondition(picker.contentStack.arrangedSubviews.compactMap { $0 as? UIButton }.count == 1)
        search.text = ""
        search.sendActions(for: .editingChanged)
        (filters.arrangedSubviews[2] as! UIButton).sendActions(for: .touchUpInside)
        precondition(picker.contentStack.arrangedSubviews.compactMap { $0 as? UIButton }.count == 13)
        let editor = ShareNoteController()
        editor.initialText = "Existing"
        editor.loadViewIfNeeded()
        precondition(editor.navigationItem.rightBarButtonItems?.count == 2)
        print("Share Reader passed offline translations, overlap, range bookmarks, notes, copy, lists, text size and picker filters.")
    }
}
ShareViewController().checkSelectionLayout()
ShareViewController().checkShareReader()
SWIFT
xcrun --sdk iphonesimulator swiftc -target "$(uname -m)-apple-ios17.0-simulator" \
  -sdk "$(xcrun --sdk iphonesimulator --show-sdk-path)" "$work/main.swift" -o "$work/check"
xcrun simctl spawn "${SIMULATOR_UDID:-booted}" "$work/check" "$work" "bsb-share-test-$(uuidgen)"
