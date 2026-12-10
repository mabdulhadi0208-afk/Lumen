import AVFoundation
import Speech
import SwiftUI

/// Voice search for the start page's mic button: Apple's speech recognizer, on the device when it can be.
/// Nothing is recorded or kept; the words only fill the search field.
@MainActor
final class VoiceSearch: ObservableObject {
    @Published private(set) var listening = false
    @Published private(set) var text = ""
    @Published private(set) var denied = false

    private let engine = AVAudioEngine()
    private var request: SFSpeechAudioBufferRecognitionRequest?
    private var task: SFSpeechRecognitionTask?
    private var silence: Task<Void, Never>?
    private var onDone: ((String) -> Void)?

    func toggle(onDone: @escaping (String) -> Void) {
        if listening { finish() } else { begin(onDone) }
    }

    private func begin(_ done: @escaping (String) -> Void) {
        onDone = done
        SFSpeechRecognizer.requestAuthorization { status in
            Task { @MainActor in
                guard status == .authorized else { self.denied = true; return }
                AVAudioApplication.requestRecordPermission { ok in
                    Task { @MainActor in
                        if ok { self.startEngine() } else { self.denied = true }
                    }
                }
            }
        }
    }

    private func startEngine() {
        guard let recognizer = SFSpeechRecognizer(), recognizer.isAvailable else { denied = true; return }
        let session = AVAudioSession.sharedInstance()
        do {
            try session.setCategory(.record, mode: .measurement, options: .duckOthers)
            try session.setActive(true, options: .notifyOthersOnDeactivation)
        } catch { return }
        let req = SFSpeechAudioBufferRecognitionRequest()
        req.shouldReportPartialResults = true
        if recognizer.supportsOnDeviceRecognition { req.requiresOnDeviceRecognition = true }
        request = req
        let input = engine.inputNode
        let format = input.outputFormat(forBus: 0)
        input.removeTap(onBus: 0)
        input.installTap(onBus: 0, bufferSize: 1024, format: format) { buffer, _ in req.append(buffer) }
        engine.prepare()
        do { try engine.start() } catch { cleanUp(); return }
        text = ""
        listening = true
        Haptics.tap()
        task = recognizer.recognitionTask(with: req) { [weak self] result, error in
            Task { @MainActor in
                guard let self else { return }
                if let result {
                    self.text = result.bestTranscription.formattedString
                    self.armSilence()
                    if result.isFinal { self.finish() }
                } else if error != nil {
                    self.finish()
                }
            }
        }
        armSilence(seconds: 6)
    }

    /// Stop by itself after a short pause in speech.
    private func armSilence(seconds: Double = 1.6) {
        silence?.cancel()
        silence = Task { [weak self] in
            try? await Task.sleep(for: .seconds(seconds))
            guard !Task.isCancelled else { return }
            self?.finish()
        }
    }

    func finish() {
        guard listening else { return }
        let said = text.trimmingCharacters(in: .whitespacesAndNewlines)
        cleanUp()
        if !said.isEmpty { onDone?(said) }
        onDone = nil
    }

    private func cleanUp() {
        silence?.cancel()
        engine.stop()
        engine.inputNode.removeTap(onBus: 0)
        request?.endAudio()
        task?.cancel()
        request = nil
        task = nil
        listening = false
        try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
    }
}
