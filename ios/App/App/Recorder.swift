import AVFoundation
import Capacitor
import Foundation
import Speech

/// Records audio for a note. The `audio` background mode plus an active record session keeps the
/// app running with the screen locked.
///
/// Audio is written in short segments. A finished segment is a complete, readable M4A, so a crash
/// or a killed app loses only the segment in progress. On stop, the segments are joined into one file.
final class VoiceRecorder: NSObject {
    enum State: String {
        case idle, recording, paused, finishing
    }

    struct Failure: LocalizedError {
        let message: String
        var errorDescription: String? { message }
    }

    /// state, elapsed seconds, input level 0...1
    var onUpdate: ((State, TimeInterval, Float) -> Void)?
    private(set) var state: State = .idle

    private var id: String?
    private var recorder: AVAudioRecorder?
    private var segments: [URL] = []
    /// Seconds recorded in segments that are already closed.
    private var closedDuration: TimeInterval = 0
    private var segmentTimer: Timer?
    private var meterTimer: Timer?
    /// The loudest input level heard so far, in dBFS. Used to spot an empty recording.
    private var peakPowerDb: Float = -160

    /// A stray tap on Record: shorter than this is discarded at stop.
    static let minimumDuration: TimeInterval = 1.5
    /// Up to this long, a recording that never got louder than `silenceThresholdDb` is discarded too.
    static let quietDiscardDuration: TimeInterval = 4
    /// Room tone on an iPhone mic sits around -50 to -60 dBFS and speech at arm's length around
    /// -35 to -20, so this leaves a wide margin for quiet talk.
    static let silenceThresholdDb: Float = -45

    /// Short enough that a crash loses little; long enough that joining is cheap.
    private let segmentLength: TimeInterval = 60

    /// 16 kHz mono AAC at 32 kbps: about 14 MB an hour, and plenty for speech.
    private let settings: [String: Any] = [
        AVFormatIDKey: kAudioFormatMPEG4AAC,
        AVSampleRateKey: 16_000,
        AVNumberOfChannelsKey: 1,
        AVEncoderBitRateKey: 32_000,
        AVEncoderAudioQualityKey: AVAudioQuality.medium.rawValue,
    ]

    /// Where recordings are kept until the app has stored them in the workspace.
    static var folder: URL {
        let dir = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0].appendingPathComponent("recordings", isDirectory: true)
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        return dir
    }

    private func segmentDir(_ id: String) -> URL {
        let dir = Self.folder.appendingPathComponent(id, isDirectory: true)
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        return dir
    }

    override init() {
        super.init()
        let center = NotificationCenter.default
        center.addObserver(self, selector: #selector(handleInterruption(_:)), name: AVAudioSession.interruptionNotification, object: nil)
        center.addObserver(self, selector: #selector(handleMediaReset(_:)), name: AVAudioSession.mediaServicesWereResetNotification, object: nil)
    }

    var elapsed: TimeInterval {
        closedDuration + (recorder?.isRecording == true ? recorder?.currentTime ?? 0 : 0)
    }

    // MARK: - Controls

    func start() throws {
        guard state == .idle else { throw Failure(message: "Already recording.") }
        let session = AVAudioSession.sharedInstance()
        try session.setCategory(.record, mode: .default, options: [.allowBluetooth])
        try session.setActive(true)

        id = UUID().uuidString
        segments = []
        closedDuration = 0
        peakPowerDb = -160
        try startSegment()
        state = .recording
        startTimers()
        emit()
    }

    func pause() {
        guard state == .recording else { return }
        closeSegment()
        stopTimers()
        state = .paused
        emit()
    }

    func resume() throws {
        guard state == .paused else { return }
        try AVAudioSession.sharedInstance().setActive(true)
        try startSegment()
        state = .recording
        startTimers()
        emit()
    }

    /// Ends the recording. Resolves to its file and length, or nil when it was too short or silent
    /// to keep (see `minimumDuration`) or was thrown away (`keep` false).
    func stop(keep: Bool = true) async throws -> (url: URL, duration: TimeInterval)? {
        guard let id, state == .recording || state == .paused else { throw Failure(message: "Not recording.") }
        closeSegment()
        stopTimers()
        state = .finishing
        emit()

        let duration = closedDuration
        let parts = segments
        let dir = segmentDir(id)
        // Back to idle whether or not joining works, so the next recording can start.
        defer {
            try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
            self.id = nil
            segments = []
            closedDuration = 0
            state = .idle
            emit()
        }
        if !keep || Self.isAccidental(duration: duration, peakDb: peakPowerDb) {
            try? FileManager.default.removeItem(at: dir)
            return nil
        }
        let output = Self.folder.appendingPathComponent("\(id).m4a")
        try await Self.join(parts, into: output)
        try? FileManager.default.removeItem(at: dir)
        return (output, duration)
    }

    /// Too short to be a note, or short and silent: a stray tap on Record.
    static func isAccidental(duration: TimeInterval, peakDb: Float) -> Bool {
        if duration < minimumDuration { return true }
        return duration < quietDiscardDuration && peakDb < silenceThresholdDb
    }

    // MARK: - Segments

    private func startSegment() throws {
        guard let id else { return }
        let url = segmentDir(id).appendingPathComponent(String(format: "%04d.m4a", segments.count))
        let next = try AVAudioRecorder(url: url, settings: settings)
        next.isMeteringEnabled = true
        guard next.record() else { throw Failure(message: "The microphone didn't start.") }
        recorder = next
        segments.append(url)
    }

    /// Stopping an AVAudioRecorder finalizes its file, which is what makes it crash-safe.
    private func closeSegment() {
        guard let current = recorder else { return }
        if current.isRecording {
            closedDuration += current.currentTime
            current.stop()
        }
        recorder = nil
    }

    private func rotateSegment() {
        guard state == .recording else { return }
        closeSegment()
        do {
            try startSegment()
        } catch {
            pause()
        }
    }

    // MARK: - Timers

    /// Timers keep firing with the screen locked because the audio session keeps the app running.
    private func startTimers() {
        stopTimers()
        segmentTimer = Timer.scheduledTimer(withTimeInterval: segmentLength, repeats: true) { [weak self] _ in self?.rotateSegment() }
        meterTimer = Timer.scheduledTimer(withTimeInterval: 0.1, repeats: true) { [weak self] _ in self?.emit() }
    }

    private func stopTimers() {
        segmentTimer?.invalidate()
        meterTimer?.invalidate()
        segmentTimer = nil
        meterTimer = nil
    }

    private func emit() {
        var level: Float = 0
        if let recorder, recorder.isRecording {
            recorder.updateMeters()
            // -60 dB (quiet) ... 0 dB (loud) mapped to 0...1
            let db = recorder.averagePower(forChannel: 0)
            level = max(0, min(1, (db + 60) / 60))
            peakPowerDb = max(peakPowerDb, db)
        }
        onUpdate?(state, elapsed, level)
    }

    // MARK: - Interruptions

    /// A call, Siri or an alarm takes the microphone. Close the segment so nothing is lost, then
    /// pick up again when the system says we may.
    @objc private func handleInterruption(_ note: Notification) {
        guard let info = note.userInfo,
              let raw = info[AVAudioSessionInterruptionTypeKey] as? UInt,
              let type = AVAudioSession.InterruptionType(rawValue: raw) else { return }
        let optionsRaw = info[AVAudioSessionInterruptionOptionKey] as? UInt ?? 0
        DispatchQueue.main.async {
            switch type {
            case .began:
                self.pause()
            case .ended:
                // May be refused while in the background; then it stays paused and is resumed from the app.
                if AVAudioSession.InterruptionOptions(rawValue: optionsRaw).contains(.shouldResume) { try? self.resume() }
            @unknown default:
                break
            }
        }
    }

    @objc private func handleMediaReset(_ note: Notification) {
        DispatchQueue.main.async {
            guard self.state == .recording else { return }
            self.pause()
            try? self.resume()
        }
    }

    // MARK: - Joining

    /// Joins segments into one M4A. Unreadable segments (the one in progress during a crash) are
    /// skipped rather than failing the whole recording.
    static func join(_ parts: [URL], into output: URL) async throws {
        let fm = FileManager.default
        try? fm.removeItem(at: output)
        if parts.count == 1 {
            try fm.copyItem(at: parts[0], to: output)
            return
        }
        let composition = AVMutableComposition()
        guard let track = composition.addMutableTrack(withMediaType: .audio, preferredTrackID: kCMPersistentTrackID_Invalid) else {
            throw Failure(message: "Couldn't prepare the audio for joining.")
        }
        var cursor = CMTime.zero
        for url in parts {
            let asset = AVURLAsset(url: url)
            guard let source = try? await asset.loadTracks(withMediaType: .audio).first,
                  let duration = try? await asset.load(.duration),
                  duration.seconds > 0 else { continue }
            try track.insertTimeRange(CMTimeRange(start: .zero, duration: duration), of: source, at: cursor)
            cursor = CMTimeAdd(cursor, duration)
        }
        guard cursor.seconds > 0 else { throw Failure(message: "No readable audio was recorded.") }
        guard let export = AVAssetExportSession(asset: composition, presetName: AVAssetExportPresetAppleM4A) else {
            throw Failure(message: "Couldn't start the audio export.")
        }
        export.outputURL = output
        export.outputFileType = .m4a
        await export.export()
        if let error = export.error { throw error }
    }
}

/// Apple's on-device speech model (SpeechAnalyzer, iOS 26). Nothing leaves the phone and no key is needed.
@available(iOS 26.0, *)
enum OnDeviceSpeech {
    /// ready | needsDownload | downloading | unsupportedLanguage | unavailable
    static func status(language: String?) async -> String {
        guard SpeechTranscriber.isAvailable else { return "unavailable" }
        guard let locale = await locale(for: language) else { return "unsupportedLanguage" }
        let transcriber = SpeechTranscriber(locale: locale, preset: .transcription)
        switch await AssetInventory.status(forModules: [transcriber]) {
        case .installed: return "ready"
        case .downloading: return "downloading"
        case .supported: return "needsDownload"
        case .unsupported: return "unsupportedLanguage"
        @unknown default: return "unavailable"
        }
    }

    /// The recording's words, one string per stretch of speech. Downloads the language's model first if the phone lacks it.
    static func transcribe(_ audio: URL, language: String?) async throws -> [String] {
        guard SpeechTranscriber.isAvailable else { throw VoiceRecorder.Failure(message: "On-device transcription isn't available on this device.") }
        guard let locale = await locale(for: language) else {
            throw VoiceRecorder.Failure(message: "On-device transcription doesn't support \(language ?? Locale.current.identifier).")
        }
        let transcriber = SpeechTranscriber(locale: locale, preset: .transcription)
        // Keeps iOS from removing the model while the app relies on it.
        _ = try? await AssetInventory.reserve(locale: locale)
        if let request = try await AssetInventory.assetInstallationRequest(supporting: [transcriber]) {
            try await request.downloadAndInstall()
        }
        // The plain preset reports only final results, one per stretch of speech.
        let collector = Task {
            var parts: [String] = []
            for try await result in transcriber.results {
                parts.append(String(result.text.characters))
            }
            return parts
        }
        let analyzer = SpeechAnalyzer(modules: [transcriber])
        let file = try AVAudioFile(forReading: audio)
        if let end = try await analyzer.analyzeSequence(from: file) {
            try await analyzer.finalizeAndFinish(through: end)
        } else {
            await analyzer.cancelAndFinishNow()
        }
        return try await collector.value
            .map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }
            .filter { !$0.isEmpty }
    }

    /// The given language (ISO 639-1), or the phone's language when none is set.
    static func locale(for language: String?) async -> Locale? {
        let wanted = language.flatMap { $0.isEmpty ? nil : Locale(identifier: $0) } ?? Locale.current
        return await SpeechTranscriber.supportedLocale(equivalentTo: wanted)
    }
}

/// The recorder, for the web app (src/lib/recorder). `start`, `pause`, `resume` and `stop` drive
/// it; the `update` event says its state, the seconds recorded and the input level ten times a second.
@objc(RecorderPlugin)
final class RecorderPlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "RecorderPlugin"
    let jsName = "Recorder"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "start", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "pause", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "resume", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stop", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "transcribe", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "transcription", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "remove", returnType: CAPPluginReturnPromise),
    ]

    private lazy var recorder: VoiceRecorder = {
        let r = VoiceRecorder()
        r.onUpdate = { [weak self] state, elapsed, level in
            self?.notifyListeners("update", data: ["state": state.rawValue, "elapsed": elapsed, "level": level])
        }
        return r
    }()

    /// Asks for the microphone (the first time) and starts.
    @objc func start(_ call: CAPPluginCall) {
        let begin: (Bool) -> Void = { granted in
            DispatchQueue.main.async {
                guard granted else { return call.reject("Parasol Writer isn't allowed to use the microphone. Turn it on in Settings.") }
                do {
                    try self.recorder.start()
                    call.resolve()
                } catch {
                    call.reject(error.localizedDescription)
                }
            }
        }
        if #available(iOS 17.0, *) {
            AVAudioApplication.requestRecordPermission(completionHandler: begin)
        } else {
            AVAudioSession.sharedInstance().requestRecordPermission(begin)
        }
    }

    @objc func pause(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.recorder.pause()
            call.resolve()
        }
    }

    @objc func resume(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            do {
                try self.recorder.resume()
                call.resolve()
            } catch {
                call.reject(error.localizedDescription)
            }
        }
    }

    /// `{ keep }`: false throws the recording away. Resolves to `{ path, url, duration }`, or
    /// `{ discarded: true }` for one thrown away or too short or silent to keep.
    @objc func stop(_ call: CAPPluginCall) {
        let keep = call.getBool("keep", true)
        Task { @MainActor in
            do {
                guard let done = try await self.recorder.stop(keep: keep) else { return call.resolve(["discarded": true]) }
                call.resolve([
                    "path": done.url.path,
                    "url": self.bridge?.portablePath(fromLocalURL: done.url)?.absoluteString ?? "",
                    "duration": done.duration,
                ])
            } catch {
                call.reject(error.localizedDescription)
            }
        }
    }

    /// Whether this phone can turn a recording into text itself: `{ status }`.
    @objc func transcription(_ call: CAPPluginCall) {
        guard #available(iOS 26.0, *) else { return call.resolve(["status": "unavailable"]) }
        let language = call.getString("language")
        Task {
            call.resolve(["status": await OnDeviceSpeech.status(language: language)])
        }
    }

    /// `{ path, language? }` → `{ parts }`: the recording's words, on the phone.
    @objc func transcribe(_ call: CAPPluginCall) {
        guard let url = kept(call) else { return call.reject("No recording at that path.") }
        guard #available(iOS 26.0, *) else { return call.reject("On-device transcription needs iOS 26.") }
        let language = call.getString("language")
        Task {
            do {
                call.resolve(["parts": try await OnDeviceSpeech.transcribe(url, language: language)])
            } catch {
                call.reject(error.localizedDescription)
            }
        }
    }

    /// Deletes a recording's file, once the app has stored it in the workspace.
    @objc func remove(_ call: CAPPluginCall) {
        if let url = kept(call) { try? FileManager.default.removeItem(at: url) }
        call.resolve()
    }

    /// The call's `path`, only if it is one of the recorder's own files.
    private func kept(_ call: CAPPluginCall) -> URL? {
        guard let path = call.getString("path") else { return nil }
        let url = URL(fileURLWithPath: path).standardizedFileURL
        guard url.deletingLastPathComponent().path == VoiceRecorder.folder.standardizedFileURL.path, FileManager.default.fileExists(atPath: url.path) else { return nil }
        return url
    }
}
