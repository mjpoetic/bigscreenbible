import Accelerate
import AVFoundation
import Capacitor

/// The narrator remains the web view's media element. Only its accompanying
/// soundscape is rendered here so suspending Web Audio does not silence it.
@objc(BSBNarrationMixPlugin)
public final class BSBNarrationMixPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "BSBNarrationMixPlugin"
    public let jsName = "BSBNarrationMix"
    public let pluginMethods = ["start", "update", "stop"].compactMap {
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
    ]
    private var engine: AVAudioEngine?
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
                        try session.setCategory(.playback, mode: .default, options: [.mixWithOthers])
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
                        self.rain = withRain ? nodes.last : nil
                        engine.mainMixerNode.outputVolume = 0
                        self.rain?.volume = Float(min(1, max(0, call.getDouble("rain") ?? 0)))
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
                        self.apply(call)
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
        let volume = Float(min(1, max(0, call.getDouble("volume") ?? 0)))
        rain?.volume = Float(min(1, max(0, call.getDouble("rain") ?? 0)))
        timer?.invalidate()
        let deadline = (call.getDouble("deadline") ?? 0) / 1000
        let remaining = deadline - Date().timeIntervalSince1970
        targetVolume = deadline > 0 ? volume * Float(min(1, max(0, remaining / 10))) : volume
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
            } else if left < 10 {
                self.targetVolume = volume * Float(left / 10)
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
