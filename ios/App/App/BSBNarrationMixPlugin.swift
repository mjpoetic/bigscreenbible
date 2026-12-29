import Accelerate
import CryptoKit
import AVFoundation
import Capacitor
import MediaPlayer
import UIKit

/// Only the mixer decoder queue accesses the soundscape directory.
private struct SoundscapeStore {
    struct Track {
        let key: String
        let digest: String
        let duration: Int
        let lead: Int
        let url: URL

        var info: [String: Any] {
            let size = try? url.resourceValues(forKeys: [.fileSizeKey]).fileSize
            var result: [String: Any] = ["key": key, "hash": digest, "bytes": size ?? 0]
            if let data = try? Data(contentsOf: metadataURL),
               let meta = try? JSONSerialization.jsonObject(with: data) as? [String: Any] {
                result.merge(meta) { current, _ in current }
            }
            return result
        }
        var metadataURL: URL { url.deletingPathExtension().appendingPathExtension("json") }
        func remove() throws {
            try FileManager.default.removeItem(at: url)
            try? FileManager.default.removeItem(at: metadataURL)
        }
    }

    let folder: URL
    init(root: URL = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]) {
        folder = root.appendingPathComponent("BibleSoundscapes", isDirectory: true)
    }

    static func hash(_ data: Data) -> String {
        SHA256.hash(data: data).map { String(format: "%02x", $0) }.joined()
    }

    func tracks() -> [Track] {
        let urls = (try? FileManager.default.contentsOfDirectory(at: folder, includingPropertiesForKeys: [.fileSizeKey], options: .skipsHiddenFiles)) ?? []
        return urls.compactMap { url in
            let parts = url.lastPathComponent.components(separatedBy: ".")
            guard parts.count == 5, parts[4] == "mp3", let duration = Int(parts[2]), let lead = Int(parts[3]) else { return nil }
            return Track(key: parts[0], digest: parts[1], duration: duration, lead: lead, url: url)
        }
    }

    func remove(_ key: String?) throws {
        for track in tracks() where key == nil || key == track.key {
            try track.remove()
        }
    }

    func install(_ data: Data, key: String, hash: String, duration: Int, lead: Int, metadata: [String: Any]) throws {
        guard Self.hash(data) == hash else { throw CocoaError(.fileReadCorruptFile) }
        let fm = FileManager.default
        var dir = folder
        try fm.createDirectory(at: dir, withIntermediateDirectories: true)
        var flags = URLResourceValues()
        flags.isExcludedFromBackup = true
        try dir.setResourceValues(flags)
        let url = dir.appendingPathComponent("\(key).\(hash).\(duration).\(lead).mp3")
        let temp = dir.appendingPathComponent(".\(UUID().uuidString).mp3")
        defer { try? fm.removeItem(at: temp) }
        try data.write(to: temp)
        let audio = try AVAudioFile(forReading: temp)
        let rate = audio.processingFormat.sampleRate
        guard (8000...48000).contains(rate), audio.processingFormat.channelCount <= 2,
              audio.length <= Int64(rate * 365),
              audio.length >= Int64((rate * Double(duration + lead) / 1000).rounded()) + (lead > 0 ? 128 : 0)
        else { throw CocoaError(.fileReadCorruptFile) }
        // Publish the validated file before retiring the last working version.
        if fm.fileExists(atPath: url.path) { _ = try fm.replaceItemAt(url, withItemAt: temp) }
        else { try fm.moveItem(at: temp, to: url) }
        let track = Track(key: key, digest: hash, duration: duration, lead: lead, url: url)
        try JSONSerialization.data(withJSONObject: metadata).write(to: track.metadataURL, options: .atomic)
        for old in tracks() where old.key == key && old.url.lastPathComponent != url.lastPathComponent { try? old.remove() }
    }
}

/// Render soundscapes independently so suspending Web Audio does not silence them.
@objc(BSBNarrationMixPlugin)
public final class BSBNarrationMixPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "BSBNarrationMixPlugin"
    public let jsName = "BSBNarrationMix"
    public let pluginMethods = ["start", "update", "stop", "availableSounds", "downloadSound", "removeSound"].compactMap {
        CAPPluginMethod(name: $0, returnType: CAPPluginReturnPromise)
    }

    private static let files = [
        "rain": "rain",
        "ocean": "ocean", "still-waters": "still-waters", "first-light": "first-light",
        "evening-stars": "evening-stars"
    ]
    // The mixes carry a quarter second of circular padding on each side.
    private static let loopSeconds: [String: Double] = [
        "peaceful-piano-leberch": 128,
        "amazing-grace-quendel": 120,
        "lofi-cafe": 88.025,
        "lofi-daybreak": 108,
        "lofi-unwind": 87.697,
        "lofi-glow": 101.829,
        "lofi-focus": 86.155,
        "rising-hope": 124,
        "the-ascent": 153,
        "day-of-awe": 140,
        "sweet-by-and-by": 99,
        "jesus-paid-it-all": 208,
        "garden-birdsong": 160,
        "night-crickets": 174,
    ]
    private var engine: AVAudioEngine?
    private var primary: AVAudioPlayerNode?
    private var rain: AVAudioPlayerNode?
    private var generation = 0
    private var timer: Timer?
    private var entrance: Timer?
    private var linkedToNarration = false
    private var retiredAtBoundary = false
    private var targetVolume: Float = 0
    private var previous: (AVAudioSession.Category, AVAudioSession.Mode, AVAudioSession.CategoryOptions)?
    private let decoder = DispatchQueue(label: "com.bigscreenbible.narration.mix")

    public override func load() {
        NotificationCenter.default.addObserver(self, selector: #selector(narrationFinished(_:)),
            name: Notification.Name("BSBNarrationFinished"), object: nil)
        NotificationCenter.default.addObserver(self, selector: #selector(interrupted(_:)),
            name: AVAudioSession.interruptionNotification, object: AVAudioSession.sharedInstance())
    }

    // The web view may be suspended when the native player reaches its limit.
    @objc private func narrationFinished(_ notification: Notification) {
        guard linkedToNarration else { return }
        retiredAtBoundary = true
        clear(fade: true, duration: 3)
    }

    @objc private func interrupted(_ notification: Notification) {
        guard notification.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt == AVAudioSession.InterruptionType.began.rawValue else { return }
        DispatchQueue.main.async {
            self.clear()
            self.notifyListeners("interrupted", data: [:])
        }
    }

    private let store = SoundscapeStore()
    private var transfers: [String: URLSessionDownloadTask] = [:]
    private var bundleHashes: [String: String]?

    private func inventory() -> [String: Any] {
        if bundleHashes == nil {
            var result: [String: String] = [:]
            for key in Array(Self.files.keys) + Array(Self.loopSeconds.keys) {
                if let url = Bundle.main.url(forResource: Self.files[key] ?? key, withExtension: "mp3",
                                             subdirectory: "public/assets/audio/ambient"),
                   let data = try? Data(contentsOf: url, options: .mappedIfSafe) {
                    result[key] = SoundscapeStore.hash(data)
                }
            }
            // Drop redundant downloads when a later binary includes the same file.
            for track in store.tracks() where result[track.key] == track.digest { try? track.remove() }
            bundleHashes = result
        }
        let hashes = bundleHashes ?? [:]
        return ["keys": Array(hashes.keys), "hashes": hashes, "downloads": store.tracks().map { $0.info }]
    }

    @objc public func availableSounds(_ call: CAPPluginCall) {
        decoder.async { call.resolve(self.inventory()) }
    }

    @objc public func removeSound(_ call: CAPPluginCall) {
        let key = call.getString("sound")
        guard key != nil || call.getBool("all") == true else { call.reject("Missing sound"); return }
        decoder.async {
            for id in Array(self.transfers.keys) where key == nil || key == id {
                self.transfers.removeValue(forKey: id)?.cancel()
            }
            do {
                try self.store.remove(key)
                call.resolve(self.inventory())
            } catch { call.reject("Could not remove downloads") }
        }
    }

    @objc public func downloadSound(_ call: CAPPluginCall) {
        guard let key = call.getString("sound"), key.range(of: #"^[a-z0-9][a-z0-9-]{0,63}\z"#, options: .regularExpression) != nil,
              let hash = call.getString("hash"), hash.range(of: #"^[a-f0-9]{64}\z"#, options: .regularExpression) != nil,
              let duration = call.getInt("duration"), (1000...360000).contains(duration),
              let lead = call.getInt("lead"), (0...2000).contains(lead),
              let url = URL(string: "https://bigscreenbible.com/assets/audio/ambient/\(key).mp3?v=\(hash)")
        else { call.reject("Invalid soundscape"); return }
        decoder.async {
            self.transfers[key]?.cancel()
            let request = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 30)
            let task = URLSession.shared.downloadTask(with: request) { file, response, error in
                // URLSession removes the temporary file when this callback returns.
                self.decoder.sync {
                    guard self.transfers[key]?.taskDescription == call.callbackId else {
                        call.reject("Cancelled"); return
                    }
                    self.transfers[key] = nil
                    do {
                        guard error == nil, let file, response?.url == url,
                              (response as? HTTPURLResponse)?.statusCode == 200,
                              let size = try file.resourceValues(forKeys: [.fileSizeKey]).fileSize,
                              (1...20000000).contains(size) else { throw CocoaError(.fileReadUnknown) }
                        try self.store.install(Data(contentsOf: file), key: key, hash: hash, duration: duration, lead: lead,
                            metadata: ["name": String((call.getString("name") ?? key).prefix(120)),
                                       "credit": String((call.getString("credit") ?? "").prefix(512)),
                                       "mixRain": (call.getBool("mixRain") ?? call.getBool("music")) == true,
                                       "music": (call.getBool("isMusic") ?? call.getBool("music")) == true])
                        call.resolve(self.inventory())
                    } catch { call.reject("Soundscape download failed") }
                }
            }
            task.taskDescription = call.callbackId
            self.transfers[key] = task
            task.resume()
        }
    }

    @objc public func start(_ call: CAPPluginCall) {
        let key = call.getString("sound") ?? ""
        let withRain = (call.getBool("mixRain") ?? call.getBool("music")) == true
        DispatchQueue.main.async {
            self.clear(fade: true)
            self.retiredAtBoundary = false
            self.linkedToNarration = call.getBool("linked") == true
            let token = self.generation
            self.decoder.async {
                let buffers = Result { try ([key] + (withRain ? ["rain"] : [])).map { try self.buffer($0) } }
                DispatchQueue.main.async {
                    guard token == self.generation else { call.resolve(); return }
                    do {
                        let samples = try buffers.get()
                        let session = AVAudioSession.sharedInstance()
                        if self.previous == nil { self.previous = (session.category, session.mode, session.categoryOptions) }
                        if session.category != .playback {
                            try session.setCategory(.playback, mode: .default, options: [.mixWithOthers])
                        }
                        try session.setActive(true)
                        let engine = AVAudioEngine()
                        self.engine = engine
                        var nodes: [AVAudioPlayerNode] = []
                        for buffer in samples {
                            let node = AVAudioPlayerNode()
                            engine.attach(node)
                            engine.connect(node, to: engine.mainMixerNode, format: buffer.format)
                            node.scheduleBuffer(buffer, at: nil, options: [.loops])
                            nodes.append(node)
                        }
                        self.primary = nodes.first
                        self.rain = withRain ? nodes.last : nil
                        self.apply(call)
                        engine.mainMixerNode.outputVolume = 0
                        try engine.start()
                        for node in nodes { node.play() }
                        let start = ProcessInfo.processInfo.systemUptime
                        self.entrance = Timer.scheduledTimer(withTimeInterval: 1.0 / 60, repeats: true) { [weak self = self] timer in
                            guard let self, self.engine === engine else { timer.invalidate(); return }
                            let t = min(1, (ProcessInfo.processInfo.systemUptime - start) / 0.9)
                            engine.mainMixerNode.outputVolume = self.targetVolume * Float(t * t * (3 - 2 * t))
                            if t >= 1 {
                                timer.invalidate()
                                self.entrance = nil
                            }
                        }
                        call.resolve()
                    } catch {
                        self.clear()
                        call.reject("Soundscape unavailable", nil, error)
                    }
                }
            }
        }
    }

    @objc public func update(_ call: CAPPluginCall) {
        DispatchQueue.main.async { self.apply(call); call.resolve() }
    }

    private func apply(_ call: CAPPluginCall) {
        guard let engine else { return }
        let independent = call.getBool("independent") == true
        let music = Float(min(1, max(0, call.getDouble("volume") ?? 0)))
        primary?.volume = independent ? music : 1
        rain?.volume = Float(min(1, max(0, call.getDouble("rain") ?? 0))) * (independent ? 0.3 : 1)
        let volume: Float = independent ? 1 : music
        timer?.invalidate()
        let sleepDeadline = (call.getDouble("sleepDeadline") ?? 0) / 1000
        let deadline = sleepDeadline > 0 ? sleepDeadline : (call.getDouble("deadline") ?? 0) / 1000
        let fade: Double = sleepDeadline > 0 ? 15 : 10
        let remaining = deadline - Date().timeIntervalSince1970
        targetVolume = deadline > 0 ? volume * Float(min(1, max(0, remaining / fade))) : volume
        // The web layer sends a level update immediately after start.
        if entrance == nil { engine.mainMixerNode.outputVolume = targetVolume }
        guard deadline > 0 else { return }
        // The web view's timers may stop while locked. Fade by wall time.
        timer = Timer.scheduledTimer(withTimeInterval: 0.25, repeats: true) { [weak self] timer in
            guard let self else { timer.invalidate(); return }
            let left = deadline - Date().timeIntervalSince1970
            if left <= 0 {
                self.clear()
                self.notifyListeners("expired", data: [:])
            } else if left < fade {
                self.targetVolume = volume * Float(left / fade)
                if self.entrance == nil { self.engine?.mainMixerNode.outputVolume = self.targetVolume }
            }
        }
    }

    @objc public func stop(_ call: CAPPluginCall) {
        let duration = min(5, max(0.1, call.getDouble("fadeSeconds") ?? 0.9))
        DispatchQueue.main.async {
            // A native boundary may already have retired this engine.
            if !self.retiredAtBoundary {
                self.clear(fade: true, duration: duration)
            }
            call.resolve()
        }
    }

    private func clear(fade: Bool = false, duration: Double = 0.9) {
        linkedToNarration = false
        generation += 1
        entrance?.invalidate()
        entrance = nil
        timer?.invalidate()
        timer = nil
        // Retire only this engine. A rapid restart can already have a new one.
        if fade, let outgoing = engine, outgoing.isRunning {
            let initial = outgoing.mainMixerNode.outputVolume
            let start = ProcessInfo.processInfo.systemUptime
            Timer.scheduledTimer(withTimeInterval: 1.0 / 60, repeats: true) { timer in
                let progress = min(1, (ProcessInfo.processInfo.systemUptime - start) / duration)
                outgoing.mainMixerNode.outputVolume = initial * Float(1 - progress)
                if progress >= 1 {
                    timer.invalidate()
                    outgoing.stop()
                }
            }
        } else {
            engine?.stop()
        }
        engine = nil
        primary = nil
        rain = nil
        if fade, previous != nil {
            let token = generation
            DispatchQueue.main.asyncAfter(deadline: .now() + duration + 0.05) { [weak self] in
                guard let self, self.generation == token, self.engine == nil else { return }
                self.restoreSession()
            }
        } else {
            restoreSession()
        }
    }

    private func restoreSession() {
        // Never deactivate the shared session while Scripture is still playing.
        if let (category, mode, options) = previous {
            let session = AVAudioSession.sharedInstance()
            if session.category == .playback && session.categoryOptions.contains(.mixWithOthers) {
                try? session.setCategory(category, mode: mode, options: options)
            }
        }
        previous = nil
    }

    private func buffer(_ key: String) throws -> AVAudioPCMBuffer {
        let buffer: AVAudioPCMBuffer
        let cached = store.tracks().first { $0.key == key }
        let filename = Self.loopSeconds[key] == nil ? Self.files[key] : key
        let bundled = filename.flatMap { Bundle.main.url(forResource: $0, withExtension: "mp3",
                                                         subdirectory: "public/assets/audio/ambient") }
        if let url = cached?.url ?? bundled {
            let file = try AVAudioFile(forReading: url)
            guard let pcm = AVAudioPCMBuffer(pcmFormat: file.processingFormat, frameCapacity: AVAudioFrameCount(file.length))
            else { throw CocoaError(.fileReadCorruptFile) }
            let lead = cached.map { Double($0.lead) / 1000 } ?? 0.25
            if let seconds = cached.map({ Double($0.duration) / 1000 }) ?? Self.loopSeconds[key] {
                let rate = file.processingFormat.sampleRate
                file.framePosition = AVAudioFramePosition((rate * lead).rounded())
                let frames = AVAudioFrameCount((rate * seconds).rounded())
                let padding: AVAudioFrameCount = lead > 0 ? 128 : 0
                guard frames + padding <= pcm.frameCapacity else { throw CocoaError(.fileReadCorruptFile) }
                try file.read(into: pcm, frameCount: frames + padding)
                guard pcm.frameLength == frames + padding, let data = pcm.floatChannelData else { throw CocoaError(.fileReadCorruptFile) }
                for c in 0..<Int(pcm.format.channelCount) {
                    let samples = data[c]
                    for i in 0..<Int(padding) {
                        samples[i] += (samples[Int(frames) + i] - samples[i]) * (1 - Float(i) / 128)
                    }
                }
                pcm.frameLength = frames
            } else {
                try file.read(into: pcm)
            }
            buffer = pcm
        } else {
            guard ["brown", "pink", "white"].contains(key),
                  let format = AVAudioFormat(standardFormatWithSampleRate: 44100, channels: 1),
                  let pcm = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: 44100 * 12),
                  let samples = pcm.floatChannelData?[0] else { throw CocoaError(.fileNoSuchFile) }
            pcm.frameLength = pcm.frameCapacity
            var brown: Float = 0, b0: Float = 0, b1: Float = 0, b2: Float = 0
            for i in 0..<Int(pcm.frameLength) {
                let white = Float.random(in: -1...1)
                brown = (brown + white * 0.025) / 1.025
                b0 = 0.99765 * b0 + white * 0.099046
                b1 = 0.963 * b1 + white * 0.2965164
                b2 = 0.57 * b2 + white * 1.0526913
                samples[i] = key == "brown" ? brown : key == "pink" ? b0 + b1 + b2 + white * 0.1848 : white
            }
            buffer = pcm
        }
        // Match the web mix's RMS and peak cap at the same slider settings.
        guard let data = buffer.floatChannelData, buffer.frameLength > 0 else { throw CocoaError(.fileReadCorruptFile) }
        let count = Int(buffer.format.channelCount)
        let length = vDSP_Length(buffer.frameLength)
        var energy: Float = 0, peak: Float = 0
        for channel in 0..<count {
            var rms: Float = 0, maximum: Float = 0
            vDSP_rmsqv(data[channel], 1, &rms, length)
            vDSP_maxmgv(data[channel], 1, &maximum, length)
            energy += rms * rms
            peak = max(peak, maximum)
        }
        if energy > 0 {
            var scale = min(0.065 / sqrt(energy / Float(count)), 0.7 / peak)
            for channel in 0..<count {
                vDSP_vsmul(data[channel], 1, &scale, data[channel], 1, length)
            }
        }
        return buffer
    }
}

/// Per-recording volume on iPhones where the web media element ignores volume.
/// All transport callbacks carry a source id so an old load cannot move a new chapter.
@objc(BSBVoicePlayerPlugin)
public final class BSBVoicePlayerPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "BSBVoicePlayerPlugin"
    public let jsName = "BSBVoicePlayer"
    public let pluginMethods = ["control"].compactMap { CAPPluginMethod(name: $0, returnType: CAPPluginReturnPromise) }

    private var player: AVPlayer?
    private var sleepTimer: Timer?
    private var stopAtBoundary = false
    private var sleepGain: Float = 1
    private var voiceVolume: Float = 1
    private var source = ""
    private var revision = 0
    private var periodic: Any?
    private var observers = [NSKeyValueObservation]()
    private var notifications = [NSObjectProtocol]()
    private var commands = [(MPRemoteCommand, Any)]()

    private var chapterTitle = ""
    private var edition = ""
    private var chapterStart = 0.0
    private var chapterEnd = 0.0
    private var published = false
    private static let cover: MPMediaItemArtwork? = {
        guard let path = Bundle.main.path(forResource: "icon-source", ofType: "png", inDirectory: "public/assets/icons"),
              let image = UIImage(contentsOfFile: path) else { return nil }
        return MPMediaItemArtwork(boundsSize: image.size) { _ in image }
    }()

    private func readChapter(_ call: CAPPluginCall) {
        chapterTitle = call.getString("reference") ?? "Audio Bible"
        edition = call.getString("edition") ?? ""
        chapterStart = call.getDouble("start") ?? 0
        chapterEnd = call.getDouble("end") ?? 0
        updateNowPlaying()
    }

    private func updateNowPlaying() {
        guard published, let player else { return }
        let duration = chapterEnd > chapterStart ? chapterEnd - chapterStart : player.currentItem?.duration.seconds ?? 0
        let position = player.currentTime().seconds - chapterStart
        var info: [String: Any] = [
            MPMediaItemPropertyTitle: chapterTitle,
            MPMediaItemPropertyArtist: edition.isEmpty ? "Big Screen Bible" : "Big Screen Bible · " + edition,
            MPNowPlayingInfoPropertyPlaybackRate: player.timeControlStatus == .playing ? player.rate : 0
        ]
        if duration.isFinite && duration > 0 {
            info[MPMediaItemPropertyPlaybackDuration] = duration
            if position.isFinite { info[MPNowPlayingInfoPropertyElapsedPlaybackTime] = min(duration, max(0, position)) }
        }
        info[MPMediaItemPropertyArtwork] = Self.cover
        MPNowPlayingInfoCenter.default().nowPlayingInfo = info
    }

    @objc public func control(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard let id = call.getString("id"), let action = call.getString("action") else {
                call.reject("Missing playback command")
                return
            }
            let volume = Float(max(0, min(1, call.getDouble("volume") ?? 1)))
            if action == "load" {
                guard let url = URL(string: call.getString("url") ?? ""), url.scheme == "https" else {
                    call.reject("Invalid recording URL")
                    return
                }
                self.open(url, id: id, volume: volume)
                self.readChapter(call)
            } else if id == self.source, let player = self.player {
                switch action {
                case "chapter": self.readChapter(call)
                case "play":
                    let session = AVAudioSession.sharedInstance()
                    do {
                        try session.setCategory(.playback, mode: .default)
                        try session.setActive(true)
                        player.rate = Float(max(0.5, min(2, call.getDouble("rate") ?? 1)))
                        self.published = true
                        self.updateNowPlaying()
                    } catch {
                        call.reject("Unable to start playback")
                        return
                    }
                case "pause": player.pause()
                case "volume":
                    self.voiceVolume = volume
                    player.volume = volume * self.sleepGain
                case "boundary":
                    self.setBoundary(call.getDouble("end") ?? 0)
                case "sleep":
                    let deadline = (call.getDouble("deadline") ?? 0) / 1000
                    if deadline > 0 {
                        self.scheduleSleep(deadline: deadline, verses: call.getArray("verses", Double.self) ?? [])
                    } else {
                        // Older web bundles also send passage stops through sleep.
                        self.setBoundary(call.getDouble("end") ?? 0)
                    }
                case "seek":
                    let revision = call.getInt("revision") ?? 0
                    self.revision = revision
                    let time = CMTime(seconds: max(0, call.getDouble("time") ?? 0), preferredTimescale: 600)
                    player.seek(to: time, toleranceBefore: .zero, toleranceAfter: .zero) { [weak self = self] _ in
                        DispatchQueue.main.async {
                            guard let self, self.source == id, self.revision == revision else { return }
                            self.updateNowPlaying()
                            self.emit("seeked")
                        }
                    }
                case "close": self.close()
                default: break
                }
            }
            call.resolve()
        }
    }

    // End the media at its exact recording position, including while locked.
    // Only wall-clock sleep timers should attenuate the narrator.
    private func setBoundary(_ end: Double) {
        sleepTimer?.invalidate()
        sleepTimer = nil
        sleepGain = 1
        player?.volume = voiceVolume
        stopAtBoundary = end.isFinite && end > 0
        player?.currentItem?.forwardPlaybackEndTime = stopAtBoundary
            ? CMTime(seconds: end, preferredTimescale: 600) : .invalid
    }

    private func scheduleSleep(deadline: Double, verses: [Double]) {
        setBoundary(0)
        var limit = 0.0
        sleepTimer = Timer.scheduledTimer(withTimeInterval: 0.1, repeats: true) { [weak self] timer in
            guard let self, let player = self.player else { timer.invalidate(); return }
            let position = player.currentTime().seconds
            guard position.isFinite else { return }
            let rate = Double(player.rate)
            var left = deadline - Date().timeIntervalSince1970
            if deadline > 0 && !verses.isEmpty && left <= 15 && rate > 0 && (left > 0 || limit == 0) {
                limit = verses.first { $0 >= position + max(0, left) * rate - 0.001 } ?? 0
            }
            if limit > 0 {
                guard rate > 0 else { return }
                left = (limit - position) / rate
            }
            self.sleepGain = Float(min(1, max(0, left / 15)))
            player.volume = self.voiceVolume * self.sleepGain
            if left <= 0 {
                timer.invalidate()
                player.pause()
                self.emit("sleepstop")
            }
        }
    }

    private func emit(_ type: String) {
        guard let player else { return }
        if stopAtBoundary && type == "ended" {
            NotificationCenter.default.post(name: Notification.Name("BSBNarrationFinished"), object: self)
        }
        let time = player.currentTime().seconds
        let duration = player.currentItem?.duration.seconds ?? 0
        notifyListeners("transport", data: [
            "id": source, "type": type, "revision": revision,
            "time": time.isFinite ? time : 0, "duration": duration.isFinite ? duration : 0
        ])
    }

    private func open(_ url: URL, id: String, volume: Float) {
        close()
        source = id
        revision = 0
        let item = AVPlayerItem(url: url)
        let player = AVPlayer(playerItem: item)
        voiceVolume = volume
        player.volume = volume
        self.player = player
        observers.append(item.observe(\.status, options: [.initial, .new]) { [weak self] item, _ in
            DispatchQueue.main.async {
                guard let self, self.source == id else { return }
                if item.status == .failed { self.emit("error") }
                if item.status == .readyToPlay { self.emit("ready") }
            }
        })
        observers.append(player.observe(\.timeControlStatus, options: [.new]) { [weak self] player, _ in
            DispatchQueue.main.async {
                guard let self, self.source == id else { return }
                self.updateNowPlaying()
                if player.timeControlStatus == .playing { self.emit("playing") }
            }
        })
        periodic = player.addPeriodicTimeObserver(forInterval: CMTime(value: 1, timescale: 5), queue: .main) { [weak self] _ in
            guard let self, self.source == id else { return }
            self.emit("timeupdate")
        }
        let center = NotificationCenter.default
        for (name, event) in [(AVPlayerItem.didPlayToEndTimeNotification, "ended"),
                              (AVPlayerItem.failedToPlayToEndTimeNotification, "error")] {
            notifications.append(center.addObserver(forName: name, object: item, queue: .main) { [weak self] _ in
                guard self?.source == id else { return }
                self?.emit(event)
            })
        }
        notifications.append(center.addObserver(forName: AVAudioSession.interruptionNotification, object: nil, queue: .main) { [weak self] note in
            if note.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt == AVAudioSession.InterruptionType.began.rawValue {
                self?.emit("pause")
            }
        })
        let remote = MPRemoteCommandCenter.shared()
        for (command, event) in [(remote.playCommand, "resume"), (remote.pauseCommand, "pause")] {
            let handle = command.addTarget { [weak self] _ in
                DispatchQueue.main.async { if self?.source == id { self?.emit(event) } }
                return .success
            }
            commands.append((command, handle))
        }
    }

    private func close() {
        if published { MPNowPlayingInfoCenter.default().nowPlayingInfo = nil }
        published = false
        sleepTimer?.invalidate()
        sleepTimer = nil
        stopAtBoundary = false
        sleepGain = 1
        source = ""
        observers.removeAll()
        notifications.forEach { NotificationCenter.default.removeObserver($0) }
        notifications.removeAll()
        for (command, handle) in commands { command.removeTarget(handle) }
        commands.removeAll()
        if let periodic { player?.removeTimeObserver(periodic) }
        periodic = nil
        player?.pause()
        player = nil
    }
}
