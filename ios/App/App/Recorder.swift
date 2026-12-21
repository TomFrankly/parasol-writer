import ActivityKit
@preconcurrency import AVFoundation
import Capacitor
import Foundation
import Speech
import UIKit

/// Records audio for a note. The `audio` background mode plus an active record session keeps the
/// app running with the screen locked.
///
/// Audio is written in short segments. A finished segment is a complete, readable M4A, so a crash
/// or a killed app loses only the segment in progress. On stop, the segments are joined into one file.
///
/// On the main actor throughout: `stop` waits on the join and comes back to it, so the state it
/// reports is always reported there.
@MainActor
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
    nonisolated static var folder: URL {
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
        segmentTimer = Timer.scheduledTimer(withTimeInterval: segmentLength, repeats: true) { [weak self] _ in
            MainActor.assumeIsolated { self?.rotateSegment() }
        }
        meterTimer = Timer.scheduledTimer(withTimeInterval: 0.1, repeats: true) { [weak self] _ in
            MainActor.assumeIsolated { self?.emit() }
        }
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
    @objc nonisolated private func handleInterruption(_ note: Notification) {
        guard let info = note.userInfo,
              let raw = info[AVAudioSessionInterruptionTypeKey] as? UInt,
              let type = AVAudioSession.InterruptionType(rawValue: raw) else { return }
        let optionsRaw = info[AVAudioSessionInterruptionOptionKey] as? UInt ?? 0
        Task { @MainActor in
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

    @objc nonisolated private func handleMediaReset(_ note: Notification) {
        Task { @MainActor in
            guard self.state == .recording else { return }
            self.pause()
            try? self.resume()
        }
    }

    // MARK: - Joining

    /// Joins segments into one M4A. Unreadable segments (the one in progress during a crash) are
    /// skipped rather than failing the whole recording.
    nonisolated static func join(_ parts: [URL], into output: URL) async throws {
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

    /// Fetches the language's speech model if the phone lacks it. iOS keeps it from then on.
    static func install(language: String?) async throws {
        guard SpeechTranscriber.isAvailable, let locale = await locale(for: language) else { return }
        let transcriber = SpeechTranscriber(locale: locale, preset: .transcription)
        _ = try? await AssetInventory.reserve(locale: locale)
        if let request = try await AssetInventory.assetInstallationRequest(supporting: [transcriber]) {
            try await request.downloadAndInstall()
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

/// The words as they're said, for the record screen only.
///
/// While the recorder records, an AVAudioEngine tap reads a copy of the microphone next to the
/// recorder's AVAudioRecorder, and Apple's SpeechAnalyzer turns it into text (drafts that change,
/// then settled results). Nothing here touches the recorded file. It keeps running with the screen
/// locked or the app in the background (the recorder's audio session keeps the app awake), so a
/// long recording has its words the moment it ends: `finish` hands them over, and says whether
/// they cover the whole recording. Only when they don't is the saved audio transcribed again.
@available(iOS 26.0, *)
@MainActor
final class LiveCaptions {
    /// Set from the audio thread when the analyzer fell behind and a buffer was dropped.
    private final class Flag: @unchecked Sendable {
        private let lock = NSLock()
        private var on = false
        func set() { lock.lock(); on = true; lock.unlock() }
        func clear() { lock.lock(); on = false; lock.unlock() }
        var isSet: Bool { lock.lock(); defer { lock.unlock() }; return on }
    }

    /// settled text, draft text. Paragraphs are separated by a blank line.
    var onUpdate: ((String, String) -> Void)?

    private(set) var finalText = ""
    private var volatileText = ""
    /// End of the last settled result in the current session's audio.
    private var lastFinalEnd: CMTime?
    /// The next text starts a new paragraph (after a pause or a trip to the background).
    private var breakNext = false
    private var running = false
    /// Bumped on every start and stop, so a slow start that finishes after a stop does nothing.
    private var generation = 0
    private var engine: AVAudioEngine?
    private var input: AsyncStream<AnalyzerInput>.Continuation?
    private var analyzer: SpeechAnalyzer?
    /// Reads the session's results; `finish` waits for it to end.
    private var results: Task<Void, Never>?
    /// Some of the recording wasn't heard (no model, a session that failed, a change of microphone, dropped audio).
    private var gaps = false
    private let dropped = Flag()
    /// `finish` has run: nothing starts again until the next recording.
    private var closing = false
    private var routeObserver: NSObjectProtocol?
    /// Silence longer than this between results starts a new paragraph.
    private let paragraphGap: Double = 2.5

    /// Follows the recorder: runs while it records, in front or not, and stops while it's paused.
    func sync(_ state: VoiceRecorder.State) {
        guard !closing else { return }
        let wanted = state == .recording
        if wanted, !running {
            running = true
            breakNext = !finalText.isEmpty
            generation += 1
            let gen = generation
            Task { await self.begin(gen) }
        } else if !wanted, running {
            // Paused: settle what was heard; the next words start a new paragraph.
            endSession(finalize: state == .paused)
        }
    }

    /// A new recording starts with no words.
    func reset() {
        endSession(finalize: false)
        finalText = ""
        volatileText = ""
        breakNext = false
        gaps = false
        closing = false
        dropped.clear()
    }

    /// Ends live text for this recording and settles the words still in draft. `complete` is true
    /// when the words cover the whole recording, so the saved audio needn't be transcribed again.
    func finish() async -> (text: String, complete: Bool) {
        closing = true
        let wasRunning = running
        generation += 1
        running = false
        stopEngine()
        input?.finish()
        input = nil
        let analyzer = self.analyzer
        let results = self.results
        self.analyzer = nil
        self.results = nil
        if let analyzer {
            do { try await analyzer.finalizeAndFinishThroughEndOfInput() } catch {
                gaps = true
                await analyzer.cancelAndFinishNow()
            }
            // The results end once the analyzer has finished; a few seconds is plenty, and Stop must never hang on it.
            if let results {
                let ended = await withTaskGroup(of: Bool.self) { group in
                    group.addTask { await results.value; return true }
                    group.addTask { try? await Task.sleep(nanoseconds: 5_000_000_000); return false }
                    let first = await group.next() ?? false
                    group.cancelAll()
                    return first
                }
                if !ended { gaps = true }
            }
        } else if wasRunning {
            // It was still starting: the last words weren't heard.
            gaps = true
        }
        if !volatileText.isEmpty { gaps = true }
        return (finalText, !gaps && !dropped.isSet && !finalText.isEmpty)
    }

    private func stopEngine() {
        if let routeObserver { NotificationCenter.default.removeObserver(routeObserver) }
        routeObserver = nil
        if let engine {
            engine.inputNode.removeTap(onBus: 0)
            engine.stop()
        }
        engine = nil
    }

    private func begin(_ gen: Int) async {
        guard SpeechTranscriber.isAvailable, let locale = await OnDeviceSpeech.locale(for: nil) else { return }
        let transcriber = SpeechTranscriber(locale: locale, preset: .progressiveTranscription)
        // Never downloads here: only a model that's on the phone is used (the plugin fetches a missing one).
        guard await AssetInventory.status(forModules: [transcriber]) == .installed,
              let format = await SpeechAnalyzer.bestAvailableAudioFormat(compatibleWith: [transcriber]),
              gen == generation else {
            if gen == generation {
                running = false
                gaps = true
            }
            return
        }
        let analyzer = SpeechAnalyzer(modules: [transcriber])
        let (stream, continuation) = AsyncStream<AnalyzerInput>.makeStream(bufferingPolicy: .bufferingNewest(64))
        let engine = AVAudioEngine()
        do {
            try await analyzer.prepareToAnalyze(in: format)
            guard gen == generation else { return }
            try Self.installTap(on: engine, to: format, continuation: continuation, dropped: dropped)
            engine.prepare()
            try engine.start()
            try await analyzer.start(inputSequence: stream)
        } catch {
            engine.inputNode.removeTap(onBus: 0)
            engine.stop()
            continuation.finish()
            await analyzer.cancelAndFinishNow()
            if gen == generation {
                running = false
                gaps = true
            }
            return
        }
        guard gen == generation else {
            engine.inputNode.removeTap(onBus: 0)
            engine.stop()
            continuation.finish()
            await analyzer.cancelAndFinishNow()
            return
        }
        self.engine = engine
        self.input = continuation
        self.analyzer = analyzer
        lastFinalEnd = nil
        // A new microphone (AirPods in or out) stops the engine: end this session, and the recorder's next tick starts another.
        routeObserver = NotificationCenter.default.addObserver(forName: .AVAudioEngineConfigurationChange, object: engine, queue: .main) { [weak self] _ in
            MainActor.assumeIsolated {
                guard let self, gen == self.generation else { return }
                self.gaps = true
                self.endSession(finalize: true)
            }
        }
        results = Task { @MainActor in
            do {
                for try await result in transcriber.results { self.handle(result) }
            } catch {
                // The session died (iOS may refuse it in the background): what follows isn't heard until another starts.
                guard gen == self.generation else { return }
                self.gaps = true
                self.endSession(finalize: false)
            }
        }
    }

    /// `finalize` lets the analyzer settle the words still in draft before it finishes.
    private func endSession(finalize: Bool) {
        generation += 1
        running = false
        stopEngine()
        input?.finish()
        input = nil
        results = nil
        guard let analyzer else { return }
        self.analyzer = nil
        Task {
            if finalize {
                do { try await analyzer.finalizeAndFinishThroughEndOfInput() } catch { await analyzer.cancelAndFinishNow() }
            } else {
                await analyzer.cancelAndFinishNow()
            }
        }
    }

    private func handle(_ result: SpeechTranscriber.Result) {
        let text = String(result.text.characters).trimmingCharacters(in: .whitespacesAndNewlines)
        let start = result.range.start
        let newParagraph = breakNext || (lastFinalEnd.map { (start - $0).seconds > paragraphGap } ?? false)
        let separator = finalText.isEmpty ? "" : newParagraph ? "\n\n" : " "
        if result.isFinal {
            if !text.isEmpty {
                finalText += separator + text
                breakNext = false
            }
            lastFinalEnd = result.range.end
            volatileText = ""
        } else {
            volatileText = text.isEmpty ? "" : (separator == "\n\n" ? "\n\n" : "") + text
        }
        onUpdate?(finalText, volatileText)
    }

    /// Built outside the main actor: the tap block runs on the audio thread.
    private nonisolated static func installTap(on engine: AVAudioEngine, to format: AVAudioFormat, continuation: AsyncStream<AnalyzerInput>.Continuation, dropped: Flag) throws {
        let node = engine.inputNode
        let natural = node.outputFormat(forBus: 0)
        guard natural.sampleRate > 0, natural.channelCount > 0 else { throw VoiceRecorder.Failure(message: "No microphone input for live text.") }
        let converter = natural == format ? nil : AVAudioConverter(from: natural, to: format)
        if natural != format, converter == nil { throw VoiceRecorder.Failure(message: "Live text can't read this microphone format.") }
        node.installTap(onBus: 0, bufferSize: 4096, format: natural) { buffer, _ in
            let audio: AVAudioPCMBuffer
            if let converter {
                guard let converted = convert(buffer, with: converter, to: format) else { return }
                audio = converted
            } else {
                audio = buffer
            }
            // The stream keeps the newest 64 buffers: one pushed out is audio the analyzer never hears.
            if case .dropped = continuation.yield(AnalyzerInput(buffer: audio)) { dropped.set() }
        }
    }

    private nonisolated static func convert(_ buffer: AVAudioPCMBuffer, with converter: AVAudioConverter, to format: AVAudioFormat) -> AVAudioPCMBuffer? {
        let ratio = format.sampleRate / buffer.format.sampleRate
        let capacity = AVAudioFrameCount((Double(buffer.frameLength) * ratio).rounded(.up)) + 32
        guard let output = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: capacity) else { return nil }
        var consumed = false
        var error: NSError?
        let status = converter.convert(to: output, error: &error) { _, inputStatus in
            if consumed {
                inputStatus.pointee = .noDataNow
                return nil
            }
            consumed = true
            inputStatus.pointee = .haveData
            return buffer
        }
        guard status != .error, output.frameLength > 0 else { return nil }
        return output
    }
}

/// Mirrors the recorder onto the Lock Screen and the Dynamic Island (the RecordingActivity widget
/// extension draws it). It is told of state changes only; the timer ticks by itself.
@available(iOS 18.0, *)
@MainActor
enum RecordingActivityHost {
    typealias State = RecordingActivityAttributes.ContentState

    private static var current: Activity<RecordingActivityAttributes>?
    private static var lastPhase: State.Phase?

    static func start() {
        endStale()
        guard ActivityAuthorizationInfo().areActivitiesEnabled else { return }
        do {
            current = try Activity.request(
                attributes: RecordingActivityAttributes(recordingId: UUID().uuidString),
                content: ActivityContent(state: State(phase: .recording, elapsed: 0), staleDate: nil),
                pushType: nil
            )
            lastPhase = .recording
        } catch {
            // Live Activities are optional; recording goes on without one.
            NSLog("[Recorder] Live Activity didn't start: \(error.localizedDescription)")
        }
    }

    static func sync(_ state: VoiceRecorder.State, elapsed: TimeInterval) {
        let phase: State.Phase
        switch state {
        case .recording: phase = .recording
        case .paused: phase = .paused
        case .finishing: phase = .saving
        case .idle: return
        }
        guard let activity = current, phase != lastPhase else { return }
        lastPhase = phase
        let content = ActivityContent(state: State(phase: phase, elapsed: elapsed), staleDate: nil)
        Task { await activity.update(content) }
    }

    /// Shows "Saved" (or the failure) for a moment, then goes away.
    static func end(saved: Bool, elapsed: TimeInterval) {
        guard let activity = current else { return }
        current = nil
        lastPhase = nil
        let content = ActivityContent(state: State(phase: saved ? .saved : .failed, elapsed: elapsed), staleDate: nil)
        let dismissAt = Date().addingTimeInterval(saved ? 4 : 10)
        Task { await activity.end(content, dismissalPolicy: .after(dismissAt)) }
    }

    /// Ends at once with no "Saved" state, for a recording thrown away.
    static func dismiss() {
        guard let activity = current else { return }
        current = nil
        lastPhase = nil
        Task { await activity.end(nil, dismissalPolicy: .immediate) }
    }

    /// Activities outlive the process. One left behind by a crash or a killed app no longer has
    /// a recorder behind it, so it is removed.
    static func endStale() {
        for activity in Activity<RecordingActivityAttributes>.activities where activity.id != current?.id {
            Task { await activity.end(nil, dismissalPolicy: .immediate) }
        }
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
        CAPPluginMethod(name: "card", returnType: CAPPluginReturnPromise),
    ]

    /// The record sheet while one is up (RecordSheet.swift). Its Stop, Discard and Skip go to the
    /// web app as the `card` event, which decides what happens to the recording.
    @MainActor private var sheet: RecordSheetController?

    @MainActor private lazy var recorder: VoiceRecorder = {
        let r = VoiceRecorder()
        r.onUpdate = { [weak self] state, elapsed, level in
            self?.notifyListeners("update", data: ["state": state.rawValue, "elapsed": elapsed, "level": level])
            MainActor.assumeIsolated { self?.show(state, elapsed: elapsed, level: level) }
            if #available(iOS 26.0, *) { MainActor.assumeIsolated { self?.captions.sync(state) } }
            if #available(iOS 18.0, *) { MainActor.assumeIsolated { RecordingActivityHost.sync(state, elapsed: elapsed) } }
        }
        return r
    }()

    /// The Live Activity's buttons drive the same recorder. Its Stop ends the recording with the
    /// web app possibly asleep, so the result waits in the `stopped` event until it is heard.
    override func load() {
        Task { @MainActor in
            RecordingControls.pause = { [weak self] in self?.recorder.pause() }
            RecordingControls.resume = { [weak self] in try self?.recorder.resume() }
            RecordingControls.stop = { [weak self] in
                guard let self, self.recorder.state == .recording || self.recorder.state == .paused else { return }
                self.sheet?.model.phase = .saving
                self.notifyListeners("stopped", data: try await self.end(keep: true), retainUntilConsumed: true)
            }
            if #available(iOS 18.0, *) { RecordingActivityHost.endStale() }
        }
    }

    /// Ends the recording and says so on the Lock Screen: what `stop` resolves to.
    @MainActor private func end(keep: Bool) async throws -> [String: Any] {
        let elapsed = recorder.elapsed
        // The live words first, settled: when they cover the recording, the web app writes them at once.
        var words: (text: String, complete: Bool)?
        if keep, #available(iOS 26.0, *) { words = await captions.finish() }
        do {
            guard let done = try await recorder.stop(keep: keep) else {
                if #available(iOS 18.0, *) { RecordingActivityHost.dismiss() }
                return ["discarded": true]
            }
            if #available(iOS 18.0, *) { RecordingActivityHost.end(saved: true, elapsed: done.duration) }
            return [
                "path": done.url.path,
                "duration": done.duration,
                "words": words?.text ?? "",
                "wordsComplete": words?.complete ?? false,
            ]
        } catch {
            if #available(iOS 18.0, *) { RecordingActivityHost.end(saved: false, elapsed: elapsed) }
            throw error
        }
    }

    private var captionsBox: Any?
    @available(iOS 26.0, *)
    @MainActor private var captions: LiveCaptions {
        if let made = captionsBox as? LiveCaptions { return made }
        let made = LiveCaptions()
        made.onUpdate = { [weak self] settled, draft in
            self?.notifyListeners("captions", data: ["final": settled, "draft": draft])
            MainActor.assumeIsolated {
                self?.sheet?.model.settled = settled
                self?.sheet?.model.draft = draft
            }
        }
        captionsBox = made
        return made
    }
    private var installing = false

    /// Says whether the phone can write the words (the `speech` event: ready, downloading, failed
    /// or unavailable), and fetches the speech model in the background when it isn't there yet, so
    /// it's ready by the time the recording ends.
    @MainActor private func prepareSpeech() {
        guard #available(iOS 26.0, *) else { return say(speech: "unavailable") }
        Task { @MainActor in
            let status = await OnDeviceSpeech.status(language: nil)
            guard status == "needsDownload" || status == "downloading" else {
                return self.say(speech: status == "ready" ? "ready" : "unavailable")
            }
            self.say(speech: "downloading")
            guard !self.installing else { return }
            self.installing = true
            defer { self.installing = false }
            do {
                try await OnDeviceSpeech.install(language: nil)
                self.say(speech: "ready")
            } catch {
                self.say(speech: "failed", message: error.localizedDescription)
            }
        }
    }

    @MainActor private func say(speech status: String, message: String? = nil) {
        sheet?.model.speech = status
        var data: [String: Any] = ["status": status]
        if let message { data["message"] = message }
        notifyListeners("speech", data: data)
    }

    /// Slides the record sheet up over the web view, in the app theme's colors.
    @MainActor private func present(colors: [String: Any]?) {
        closeSheet(animated: false)
        guard let host = bridge?.viewController else { return }
        let model = RecordSheetModel()
        model.colors = RecordSheetColors(colors)
        model.onPause = { [weak self] in self?.recorder.pause() }
        model.onResume = { [weak self] in try? self?.recorder.resume() }
        model.onStop = { [weak self, weak model] in
            model?.phase = .saving
            self?.notifyListeners("card", data: ["action": "stop"])
        }
        model.onDiscard = { [weak self] in
            self?.closeSheet()
            self?.notifyListeners("card", data: ["action": "discard"])
        }
        model.onSkip = { [weak self] in
            self?.closeSheet()
            self?.notifyListeners("card", data: ["action": "skip"])
        }
        let made = RecordSheetController(model: model)
        made.onClosed = { [weak self, weak made] in
            MainActor.assumeIsolated { if self?.sheet === made { self?.sheet = nil } }
        }
        sheet = made
        host.present(made, animated: true)
    }

    @MainActor private func closeSheet(animated: Bool = true) {
        sheet?.dismiss(animated: animated)
        sheet = nil
    }

    @MainActor private func show(_ state: VoiceRecorder.State, elapsed: TimeInterval, level: Float) {
        guard let model = sheet?.model, model.live, state == .recording || state == .paused else { return }
        model.elapsed = elapsed
        model.phase = state == .paused ? .paused : .recording
        if state == .recording { model.add(level: Double(level)) }
    }

    /// `{ state }`: where the web app is with the recording after it ended. saving and
    /// transcribing show on the sheet; idle closes it.
    @objc func card(_ call: CAPPluginCall) {
        let state = call.getString("state")
        Task { @MainActor in
            switch state {
            case "saving": self.sheet?.model.phase = .saving
            case "transcribing": self.sheet?.model.phase = .transcribing
            case "idle": self.closeSheet()
            default: break
            }
            call.resolve()
        }
    }

    /// Asks for the microphone (the first time) and starts. `{ colors }` is the app theme, for the sheet.
    @objc func start(_ call: CAPPluginCall) {
        let colors = call.getObject("colors")
        let begin: (Bool) -> Void = { granted in
            Task { @MainActor in
                guard granted else { return call.reject("Parasol Writer isn't allowed to use the microphone. Turn it on in Settings > Parasol Writer > Microphone.") }
                // The sheet first: starting the microphone holds the main thread for a moment,
                // and the slide up has to be under way before it does.
                self.present(colors: colors)
                try? await Task.sleep(nanoseconds: 80_000_000)
                do {
                    if #available(iOS 26.0, *) { self.captions.reset() }
                    try self.recorder.start()
                    if #available(iOS 18.0, *) { RecordingActivityHost.start() }
                    self.prepareSpeech()
                    call.resolve()
                } catch {
                    self.closeSheet()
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
        Task { @MainActor in
            self.recorder.pause()
            call.resolve()
        }
    }

    @objc func resume(_ call: CAPPluginCall) {
        Task { @MainActor in
            do {
                try self.recorder.resume()
                call.resolve()
            } catch {
                call.reject(error.localizedDescription)
            }
        }
    }

    /// `{ keep }`: false throws the recording away. Resolves to `{ path, duration }`, or
    /// `{ discarded: true }` for one thrown away or too short or silent to keep.
    @objc func stop(_ call: CAPPluginCall) {
        let keep = call.getBool("keep", true)
        Task { @MainActor in
            do {
                call.resolve(try await self.end(keep: keep))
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
        Task { @MainActor in
            // A little more time if the phone is locked or the app left while it works; iOS still suspends a long one.
            let grace = UIApplication.shared.beginBackgroundTask(withName: "Transcribe recording")
            defer { UIApplication.shared.endBackgroundTask(grace) }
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
