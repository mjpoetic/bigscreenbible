#!/bin/bash
# Run with a booted iOS simulator. No app installation or network needed.
set -euo pipefail
cd "$(dirname "$0")/.."
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
cp ios/App/PassageShare/ShareViewController.swift "$work/main.swift"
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
            toggleSelection()
            precondition(readingStack.bounds.width == expected && selectedRefs.isEmpty)
            print("Share selection width passed at", width)
        }
    }
}
ShareViewController().checkSelectionLayout()
SWIFT
xcrun --sdk iphonesimulator swiftc -target "$(uname -m)-apple-ios17.0-simulator" \
  -sdk "$(xcrun --sdk iphonesimulator --show-sdk-path)" "$work/main.swift" -o "$work/check"
xcrun simctl spawn "${SIMULATOR_UDID:-booted}" "$work/check"
