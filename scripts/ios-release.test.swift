import Foundation

@main
struct ReleaseTests {
    static func main() {
        let suite = UUID().uuidString
        let defaults = UserDefaults(suiteName: suite)!
        defer { defaults.removePersistentDomain(forName: suite) }
        let release = ReleaseHistory(version: "1.1.0", defaults: defaults)
        let next = ReleaseHistory(version: "1.1.1", defaults: defaults)
        precondition(release.needsHighlights)
        release.markSeen()
        precondition(!release.needsHighlights && next.needsHighlights)
        let today = Date()
        precondition(release.canRequest(at: today))
        release.recordRequest(at: today)
        precondition(!release.canRequest(at: today.addingTimeInterval(365 * 86400)))
        precondition(!next.canRequest(at: today.addingTimeInterval(119 * 86400)))
        precondition(next.canRequest(at: today.addingTimeInterval(120 * 86400)))
        print("Release highlights and review limits passed.")
    }
}
