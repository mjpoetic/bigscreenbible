import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

// Exercise the actual Swift store against disposable files without a device or network.
const root = fileURLToPath(new URL("../", import.meta.url));
const source = readFileSync(path.join(root, "ios/App/App/BSBNarrationMixPlugin.swift"), "utf8");
const ambient = readFileSync(path.join(root, "assets/ambient-audio.js"), "utf8");
const scope = { window: { addEventListener() {} }, document: { addEventListener() {} } };
vm.runInNewContext(ambient, scope);
const loops = scope.window.bsbAmbient.catalog.filter(sound => sound.lead)
  .map(sound => [sound.nativeKey || sound.key, Math.round(sound.seconds * 1000), Math.round(sound.lead * 1000)]);
const store = source.slice(source.indexOf("private struct SoundscapeStore"), source.indexOf("/// Render soundscapes"));
const temp = mkdtempSync(path.join(tmpdir(), "soundscape-test-"));
try {
  const test = path.join(temp, "test.swift");
  writeFileSync(test, `import AVFoundation
import CryptoKit
import Accelerate
${store}
private struct TestMixer {
    let store: SoundscapeStore
    ${source.slice(source.indexOf("    private static let files"), source.indexOf("    private var engine"))}
    ${source.slice(source.indexOf("    private func buffer("), source.indexOf("/// Per-recording volume")).replace("private func buffer", "func buffer")}

func verify() throws {
    let root = URL(fileURLWithPath: CommandLine.arguments[1])
    let store = SoundscapeStore(root: root)
    let a = try Data(contentsOf: URL(fileURLWithPath: "assets/audio/ambient/thunderstorm.mp3"))
    let b = try Data(contentsOf: URL(fileURLWithPath: "assets/audio/ambient/the-ascent.mp3"))
    func install(_ data: Data, _ name: String, _ digest: String, _ duration: Int) throws {
        try store.install(data, key: name, hash: digest, duration: duration, lead: 250,
                          metadata: ["name": "Test", "music": true])
    }
    try install(a, "thunderstorm", SoundscapeStore.hash(a), 56000)
    let reopened = SoundscapeStore(root: root)
    let loop = try TestMixer(store: reopened).buffer("thunderstorm")
    precondition(Double(loop.frameLength) / loop.format.sampleRate == 56)
    precondition(reopened.tracks().first?.info["bytes"] as? Int == a.count)
    precondition(reopened.tracks().first?.info["name"] as? String == "Test")
    do { try install(b, "thunderstorm", SoundscapeStore.hash(a), 153000); fatalError("Wrong hash accepted") }
    catch {}
    do { try install(b, "thunderstorm", SoundscapeStore.hash(b), 300000); fatalError("Short audio accepted") }
    catch {}
    precondition(store.tracks().first?.digest == SoundscapeStore.hash(a))
    try install(b, "thunderstorm", SoundscapeStore.hash(b), 153000)
    precondition(store.tracks().count == 1 && store.tracks()[0].digest == SoundscapeStore.hash(b))
    try install(a, "other", SoundscapeStore.hash(a), 56000)
    try store.remove("thunderstorm")
    precondition(store.tracks().map { $0.key } == ["other"])
    try store.remove(nil)
    let remaining = try FileManager.default.contentsOfDirectory(atPath: store.folder.path)
    precondition(remaining.isEmpty)
    // Every padded loop must also decode when moved out of the app bundle.
    for (key, duration, lead) in [${loops.map(([key, duration, lead]) => `("${key}", ${duration}, ${lead})`).join(", ")}] {
        let data = try Data(contentsOf: URL(fileURLWithPath: "assets/audio/ambient/\\(key).mp3"))
        try store.install(data, key: key, hash: SoundscapeStore.hash(data), duration: duration, lead: lead, metadata: [:])
        let decoded = try TestMixer(store: reopened).buffer(key)
        precondition(Int((Double(decoded.frameLength) * 1000 / decoded.format.sampleRate).rounded()) == duration, key)
        try store.remove(key)
    }
}
try verify()
print("Soundscape cache integrity, replacement, persistence and removal passed")
`);
  execFileSync("swift", [test, temp], { cwd: root, stdio: "inherit" });
} finally {
  rmSync(temp, { recursive: true, force: true });
}
