import Foundation

@main
struct ShortcutScriptureTests {
    static func main() throws {
        let source = URL(fileURLWithPath: "assets/bibles/KJV.js")
        let john = try ShortcutScripture.passage("John 3:16", source: source)
        precondition(john.text.contains("For God so loved the world"))
        precondition(john.reference == "John 3:16")
        let corinthians = try ShortcutScripture.passage("  1 Corinthians 13:4–7  ", source: source)
        precondition(corinthians.text.contains("Charity suffereth long"))
        let psalm = try ShortcutScripture.passage("Psalms 23", source: source)
        precondition(psalm.text.contains("The LORD is my shepherd"))
        for (input, expected) in [
            ("Jn. 3:16", "John 3:16"), ("John three sixteen", "John 3:16"),
            ("Please show me John chapter three, verse sixteen", "John 3:16"),
            ("First Corinthians chapter thirteen verses four through seven", "1 Corinthians 13:4-7"),
            ("2Tim 3 16", "2 Timothy 3:16"), ("Ps twenty-three", "Psalm 23"),
            ("First Timothy", "1 Timothy 1"),
            ("Deuteronomy chapter six verses four through five and seven", "Deuteronomy 6:4-5,7"),
            ("Psalm one hundred and nineteen verse one hundred and five.", "Psalm 119:105")
        ] {
            let result = try ShortcutScripture.passage(input, source: source)
            precondition(result.reference == expected, input)
        }
        for invalid in ["Jo 3:16", "John 3:1,99", "John 3:0", "John 3:99", "John 3:17-16", "John 3:16-999", "John 999", "Fake 1", "John 3:16&mode=games", "", "Psalm 119"] {
            do { _ = try ShortcutScripture.passage(invalid, source: source); fatalError("Accepted invalid reference: \(invalid)") }
            catch is ScriptureError { }
        }
        let items = URLComponents(url: john.url, resolvingAgainstBaseURL: false)!.queryItems!
        precondition(items.first(where: { $0.name == "ref" })?.value == "John 3:16")
        precondition(items.first(where: { $0.name == "version" })?.value == "KJV")
        for version in ["BSB", "KJV", "WEB", "ASV", "BBE", "YLT", "NEN", "CUVS", "CUVT", "IRVHI", "BMYO", "SRK", "RUSV"] {
            let url = URL(fileURLWithPath: "assets/bibles/\(version).js")
            let passage = try ShortcutScripture.passage("John 3:16", source: url, version: version)
            precondition(passage.version == version && !passage.text.isEmpty)
            let range = try ShortcutScripture.passage("Ps 23:1-2", source: url, version: version)
            precondition(range.reference == "Psalm 23:1-2" && range.text.contains("\n\n"), version)
            let query = URLComponents(url: passage.url, resolvingAgainstBaseURL: false)!.queryItems!
            precondition(query.first(where: { $0.name == "version" })?.value == version)
        }
        do { _ = try ShortcutScripture.passage("John 3:16", source: source, version: "BSB"); fatalError("Accepted a mismatched translation") }
        catch ScriptureError.unavailable { }
        print("Scripture cards: real bundled text, ranges, chapter references, validation and reader links passed.")
    }
}
