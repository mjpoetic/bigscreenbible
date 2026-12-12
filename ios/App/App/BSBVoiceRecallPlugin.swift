import AVFoundation
import Capacitor
import Speech
import UIKit

@objc(BSBVoiceRecallPlugin)
public class BSBVoiceRecallPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "BSBVoiceRecallPlugin"
    public let jsName = "BSBVoiceRecall"
    public let pluginMethods = ["start", "finish", "cancel"].compactMap {
        CAPPluginMethod(name: $0, returnType: CAPPluginReturnPromise)
    }

    private var active: CAPPluginCall?
    private var recognizer: SFSpeechRecognizer?
    private var task: SFSpeechRecognitionTask?
    private var request: SFSpeechAudioBufferRecognitionRequest?
    private var engine: AVAudioEngine?
    private var transcript = ""
    private var previous: (AVAudioSession.Category, AVAudioSession.Mode, AVAudioSession.CategoryOptions)?

    public override func load() {
        NotificationCenter.default.addObserver(self, selector: #selector(interrupt), name: UIApplication.didEnterBackgroundNotification, object: nil)
        NotificationCenter.default.addObserver(self, selector: #selector(interrupt), name: AVAudioSession.interruptionNotification, object: nil)
    }

    @objc private func interrupt() {
        DispatchQueue.main.async { self.end("Recording interrupted.") }
    }

    @objc func start(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard self.active == nil else { call.reject("Already listening."); return }
            guard let recognizer = SFSpeechRecognizer(locale: Locale(identifier: "en-US")),
                  recognizer.supportsOnDeviceRecognition else {
                call.reject("On-device English recognition is unavailable.")
                return
            }
            self.active = call
            self.recognizer = recognizer
            SFSpeechRecognizer.requestAuthorization { status in
                DispatchQueue.main.async {
                    guard self.active === call else { return }
                    guard status == .authorized else { self.end("Allow Speech Recognition in Settings."); return }
                    AVAudioSession.sharedInstance().requestRecordPermission { granted in
                        DispatchQueue.main.async {
                            guard self.active === call else { return }
                            guard granted else { self.end("Allow microphone access in Settings."); return }
                            self.listen(call, recognizer)
                        }
                    }
                }
            }
        }
    }

    private func listen(_ call: CAPPluginCall, _ recognizer: SFSpeechRecognizer) {
        guard UIApplication.shared.applicationState != .background, recognizer.isAvailable else {
            end("Speech recognition is unavailable.")
            return
        }
        let session = AVAudioSession.sharedInstance()
        do {
            previous = (session.category, session.mode, session.categoryOptions)
            try session.setCategory(.record, mode: .measurement)
            try session.setActive(true)
            let audio = AVAudioEngine()
            let input = audio.inputNode
            let format = input.outputFormat(forBus: 0)
            guard format.sampleRate > 0, format.channelCount > 0 else { end("No microphone available."); return }
            let buffer = SFSpeechAudioBufferRecognitionRequest()
            buffer.requiresOnDeviceRecognition = true
            buffer.shouldReportPartialResults = true
            request = buffer
            input.installTap(onBus: 0, bufferSize: 1024, format: format) { pcm, _ in buffer.append(pcm) }
            engine = audio
            try audio.start()
            task = recognizer.recognitionTask(with: buffer) { result, error in
                DispatchQueue.main.async {
                    guard self.active === call else { return }
                    if let result {
                        self.transcript = result.bestTranscription.formattedString
                        self.notifyListeners("progress", data: ["text": self.transcript])
                    }
                    if error != nil || result?.isFinal == true { self.end() }
                }
            }
            notifyListeners("progress", data: ["text": ""])
            DispatchQueue.main.asyncAfter(deadline: .now() + 55) { [weak self, weak call] in
                if let call, self?.active === call { self?.stopListening() }
            }
        } catch { end("Could not start the microphone.") }
    }

    @objc func finish(_ call: CAPPluginCall) {
        DispatchQueue.main.async { self.stopListening(); call.resolve() }
    }

    @objc func cancel(_ call: CAPPluginCall) {
        DispatchQueue.main.async { self.end("Canceled."); call.resolve() }
    }

    private func stopAudio() {
        engine?.stop()
        engine?.inputNode.removeTap(onBus: 0)
        engine = nil
        request?.endAudio()
        request = nil
        if let previous {
            let session = AVAudioSession.sharedInstance()
            try? session.setActive(false, options: .notifyOthersOnDeactivation)
            try? session.setCategory(previous.0, mode: previous.1, options: previous.2)
            self.previous = nil
        }
    }

    private func stopListening() {
        guard let call = active else { return }
        guard engine != nil else { end(); return }
        stopAudio()
        DispatchQueue.main.asyncAfter(deadline: .now() + 2) {
            if self.active === call { self.end() }
        }
    }

    private func end(_ error: String? = nil) {
        guard let call = active else { return }
        active = nil
        stopAudio()
        task?.cancel()
        task = nil
        recognizer = nil
        if transcript.isEmpty { call.reject(error ?? "No speech recognized.") }
        else { call.resolve(["text": transcript]) }
        transcript = ""
    }
}
