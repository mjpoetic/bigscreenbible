import Accelerate
import AVFoundation
import Capacitor
import MediaPlayer
import UIKit

/// Render soundscapes independently so suspending Web Audio does not silence them.
@objc(BSBNarrationMixPlugin)
public final class BSBNarrationMixPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "BSBNarrationMixPlugin"
    public let jsName = "BSBNarrationMix"
    public let pluginMethods = ["start", "update", "stop", "availableSounds"].compactMap {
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
    private var targetVolume: Float = 0
    private var previous: (AVAudioSession.Category, AVAudioSession.Mode, AVAudioSession.CategoryOptions)?
    private let decoder = DispatchQueue(label: "com.bigscreenbible.narration.mix")

    public override func load() {
        NotificationCenter.default.addObserver(self, selector: #selector(interrupted(_:)),
            name: AVAudioSession.interruptionNotification, object: AVAudioSession.sharedInstance())
    }

    @objc private func interrupted(_ notification: Notification) {
        guard notification.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt == AVAudioSession.InterruptionType.began.rawValue else { return }
        DispatchQueue.main.async {
            self.clear()
            self.notifyListeners("interrupted", data: [:])
        }
    }

    @objc public func availableSounds(_ call: CAPPluginCall) {
        let keys = (Array(Self.files.keys) + Array(Self.loopSeconds.keys)).filter { key in
            Bundle.main.url(forResource: Self.files[key] ?? key, withExtension: "mp3",
                            subdirectory: "public/assets/audio/ambient") != nil
        }
        call.resolve(["keys": keys])
    }

    @objc public func start(_ call: CAPPluginCall) {
        let key = call.getString("sound") ?? ""
        let withRain = call.getBool("music") == true
        DispatchQueue.main.async {
            self.clear(fade: true)
            let token = self.generation
            self.decoder.async {
                let buffers = Result { try ([key] + (withRain ? ["rain"] : [])).map(Self.buffer) }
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
        DispatchQueue.main.async { self.clear(fade: true); call.resolve() }
    }

    private func clear(fade: Bool = false) {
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
                let progress = min(1, (ProcessInfo.processInfo.systemUptime - start) / 0.9)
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
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.95) { [weak self] in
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

    private static func buffer(_ key: String) throws -> AVAudioPCMBuffer {
        let buffer: AVAudioPCMBuffer
        let filename = loopSeconds[key] == nil ? files[key] : key
        if let name = filename, let url = Bundle.main.url(forResource: name, withExtension: "mp3",
                                                            subdirectory: "public/assets/audio/ambient") {
            let file = try AVAudioFile(forReading: url)
            guard let pcm = AVAudioPCMBuffer(pcmFormat: file.processingFormat, frameCapacity: AVAudioFrameCount(file.length))
            else { throw CocoaError(.fileReadCorruptFile) }
            if let seconds = loopSeconds[key] {
                let rate = file.processingFormat.sampleRate
                file.framePosition = AVAudioFramePosition((rate * 0.25).rounded())
                let frames = AVAudioFrameCount((rate * seconds).rounded())
                guard frames + 128 <= pcm.frameCapacity else { throw CocoaError(.fileReadCorruptFile) }
                try file.read(into: pcm, frameCount: frames + 128)
                guard pcm.frameLength == frames + 128, let data = pcm.floatChannelData else { throw CocoaError(.fileReadCorruptFile) }
                for c in 0..<Int(pcm.format.channelCount) {
                    let samples = data[c]
                    for i in 0..<128 {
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
                case "sleep":
                    self.scheduleSleep(deadline: (call.getDouble("deadline") ?? 0) / 1000,
                                       end: call.getDouble("end") ?? 0,
                                       verses: call.getArray("verses", Double.self) ?? [])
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

    // The web view may be suspended during playback. Keep the stop on the
    // native playback clock and defer the final position update until JS wakes.
    private func scheduleSleep(deadline: Double, end: Double, verses: [Double]) {
        sleepTimer?.invalidate()
        sleepGain = 1
        player?.volume = voiceVolume
        guard deadline > 0 || end > 0 else { return }
        var limit = end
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
