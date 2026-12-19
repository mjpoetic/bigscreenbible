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
        "piano": "peaceful-piano", "grace": "grace-lofi", "rain": "rain",
        "ocean": "ocean", "still-waters": "still-waters", "first-light": "first-light",
        "evening-stars": "evening-stars"
    ]
    private var engine: AVAudioEngine?
    private var rain: AVAudioPlayerNode?
    private var generation = 0
    private var timer: Timer?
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
            self.clear()
            let token = self.generation
            self.decoder.async {
                let buffers = Result { try ([key] + (withRain ? ["rain"] : [])).map(Self.buffer) }
                DispatchQueue.main.async {
                    guard token == self.generation else { call.resolve(); return }
                    do {
                        let samples = try buffers.get()
                        let session = AVAudioSession.sharedInstance()
                        self.previous = (session.category, session.mode, session.categoryOptions)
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
                        self.apply(call)
                        try engine.start()
                        for node in nodes { node.play() }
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
        engine.mainMixerNode.outputVolume = volume
        guard deadline > 0 else { return }
        // The web view's timers may stop while locked. Fade by wall time.
        timer = Timer.scheduledTimer(withTimeInterval: 0.25, repeats: true) { [weak self] timer in
            guard let self else { timer.invalidate(); return }
            let left = deadline - Date().timeIntervalSince1970
            if left <= 0 {
                self.clear()
                self.notifyListeners("expired", data: [:])
            } else if left < 10 {
                self.engine?.mainMixerNode.outputVolume = volume * Float(left / 10)
            }
        }
    }

    @objc public func stop(_ call: CAPPluginCall) {
        DispatchQueue.main.async { self.clear(); call.resolve() }
    }

    private func clear() {
        generation += 1
        timer?.invalidate()
        timer = nil
        engine?.stop()
        engine = nil
        rain = nil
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
        if let name = files[key], let url = Bundle.main.url(forResource: name, withExtension: "mp3",
                                                            subdirectory: "public/assets/audio/ambient") {
            let file = try AVAudioFile(forReading: url)
            guard let pcm = AVAudioPCMBuffer(pcmFormat: file.processingFormat, frameCapacity: AVAudioFrameCount(file.length))
            else { throw CocoaError(.fileReadCorruptFile) }
            try file.read(into: pcm)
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
