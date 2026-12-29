import Foundation

struct ShortcutScripture {
    let reference: String
    let text: String
    let version: String
    var credit: String? = nil

    var url: URL {
        var parts = URLComponents(string: "https://bigscreenbible.com/")!
        parts.queryItems = [URLQueryItem(name: "ref", value: reference), URLQueryItem(name: "version", value: version), URLQueryItem(name: "mode", value: "reader")]
        return parts.url!
    }

    private static let spokenNumbers: [String: String] = {
        let formatter = NumberFormatter()
        formatter.locale = Locale(identifier: "en_US")
        formatter.numberStyle = .spellOut
        var words = [String: String]()
        for n in 1...176 {
            if let name = formatter.string(from: NSNumber(value: n)) {
                words[name.replacingOccurrences(of: "-", with: " ")] = String(n)
            }
        }
        return words
    }()

    private static func normalize(_ input: String) -> String {
        var text = input.lowercased().trimmingCharacters(in: .whitespacesAndNewlines)
        func replace(_ pattern: String, _ replacement: String) {
            text = text.replacingOccurrences(of: pattern, with: replacement, options: .regularExpression)
        }
        replace(#"^(?:please\s+)?(?:(?:show|read|find|open|look up|go to)(?: me)?\s+)?(?:the (?:book|gospel) of )?"#, "")
        replace(#"\s+please[.?!]?$|[.?!]$"#, "")
        replace(#"^(?:first|1st|i)\s+"#, "1 ")
        replace(#"^(?:second|2nd|ii)\s+"#, "2 ")
        replace(#"^(?:third|3rd|iii)\s+"#, "3 ")
        replace(#"([a-z])\."#, "$1")
        replace(#"\s+"#, " ")
        replace(#"\bhundred and "#, "hundred ")
        replace(#",? *(?:and )?\b(?:verses?|vv?|colon)\b"#, ":")
        replace(#"\band\b|,"#, " , ")
        replace(#"\b(?:chapter|chap|ch)\b"#, " ")
        replace(#"\b(?:through|thru|to)\b|[–—]"#, "-")
        replace(#"([a-z])-([a-z])"#, "$1 $2")
        for mark in [":", "-"] { replace(" *" + mark + " *", " " + mark + " ") }
        var tokens = text.split(separator: " ").map(String.init)[...]
        var result = [String]()
        while let token = tokens.first {
            let count = stride(from: min(4, tokens.count), through: 1, by: -1).first {
                spokenNumbers[tokens.prefix($0).joined(separator: " ")] != nil
            }
            if let count {
                result.append(spokenNumbers[tokens.prefix(count).joined(separator: " ")]!)
                tokens = tokens.dropFirst(count)
            } else {
                result.append(token)
                tokens = tokens.dropFirst()
            }
        }
        return result.joined(separator: " ")
            .replacingOccurrences(of: #" *([:,-]) *"#, with: "$1", options: .regularExpression)
    }

    static func passage(_ input: String, source: URL, version: String = "KJV") throws -> ShortcutScripture {
        guard input.count <= 200 else { throw ScriptureError.reference }
        var input = normalize(input)
        if input.last?.isLetter == true { input += " 1" }
        let regex = try NSRegularExpression(pattern: #"^([1-3]? *[a-z ]+?) *([0-9]{1,3})(?:(?: *[:.] *| +)([0-9]{1,3}(?:-[0-9]{1,3})?(?:,[0-9]{1,3}(?:-[0-9]{1,3})?)*))?$"#)
        guard let match = regex.firstMatch(in: input, range: NSRange(input.startIndex..., in: input)) else { throw ScriptureError.reference }
        func group(_ index: Int) -> String? { Range(match.range(at: index), in: input).map { String(input[$0]) } }
        let aliasesURL = source.deletingLastPathComponent().appendingPathComponent("book-aliases.json")
        let aliases = try JSONDecoder().decode([String: String].self, from: Data(contentsOf: aliasesURL))
        let name = group(1)!
        let compact = name.replacingOccurrences(of: " ", with: "")
        let matches = Set(aliases.values.filter { $0.lowercased().replacingOccurrences(of: " ", with: "").hasPrefix(compact) })
        guard let book = aliases[name] ?? aliases[compact] ?? (compact.filter(\.isLetter).count >= 3 && matches.count == 1 ? matches.first : nil),
              let chapter = group(2).flatMap(Int.init) else { throw ScriptureError.reference }
        let key = "\(book) \(chapter)"
        let chapterKey = version == "BBE" && book == "Psalm" ? "Psalms \(chapter)" : key
        let raw = try String(contentsOf: source, encoding: .utf8)
        guard raw.hasPrefix("window.BIGSCREEN_BIBLE_\(version)="), let start = raw.firstIndex(of: "{"), let end = raw.lastIndex(of: "}") else { throw ScriptureError.unavailable }
        let data = Data(raw[start...end].utf8)
        guard let root = try JSONSerialization.jsonObject(with: data) as? [String: Any], root["code"] as? String == version, let chapters = root["chapters"] as? [String: [String: Any]],
              let verses = chapters[chapterKey]?["verses"] as? [[String: Any]] else { throw ScriptureError.reference }
        var requested = Set<Int>()
        var reference = key
        if let list = group(3) {
            for part in list.split(separator: ",") {
                let bounds = part.split(separator: "-").compactMap { Int($0) }
                guard let first = bounds.first, let last = bounds.last, first > 0, first <= last else { throw ScriptureError.reference }
                requested.formUnion(first...last)
            }
            reference += ":" + list
        }
        let selected = verses.filter { verse in
            guard let number = verse["n"] as? Int else { return false }
            return requested.isEmpty || requested.contains(number)
        }
        guard !selected.isEmpty, requested.isEmpty || selected.count == requested.count else { throw ScriptureError.reference }
        guard selected.count <= 40 else { throw ScriptureError.tooLong }
        let text = selected.compactMap { $0["text"] as? String }.joined(separator: "\n\n")
        return ShortcutScripture(reference: reference, text: text, version: version)
    }
}

enum ScriptureError: LocalizedError {
    case reference, unavailable, tooLong
    var errorDescription: String? {
        switch self {
        case .reference: return "Enter a Bible reference such as John 3:16, Psalm 23, or 1 Corinthians 13:4-7. Use one chapter at a time."
        case .unavailable: return "The bundled Scripture text is unavailable. Open Big Screen Bible and try again."
        case .tooLong: return "Choose a passage of up to 40 verses for the Scripture card."
        }
    }
}
