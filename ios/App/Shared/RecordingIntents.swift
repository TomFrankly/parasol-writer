import AppIntents
import Foundation

/// What the Live Activity's buttons do. The app sets these when its recorder exists
/// (RecorderPlugin); in the widget extension they stay empty, since iOS runs a
/// LiveActivityIntent's `perform()` in the app's process, not the extension's.
@MainActor
enum RecordingControls {
    static var pause: (@MainActor () -> Void)?
    static var resume: (@MainActor () throws -> Void)?
    static var stop: (@MainActor () async throws -> Void)?
}

@available(iOS 18.0, *)
struct PauseRecordingIntent: LiveActivityIntent {
    static let title: LocalizedStringResource = "Pause Recording"
    static let isDiscoverable = false

    init() {}

    func perform() async throws -> some IntentResult {
        await MainActor.run { RecordingControls.pause?() }
        return .result()
    }
}

/// An AudioRecordingIntent lets the app take the microphone again from the background, after iOS
/// has suspended it while paused.
@available(iOS 18.0, *)
struct ResumeAudioRecordingIntent: AudioRecordingIntent, LiveActivityIntent {
    static let title: LocalizedStringResource = "Resume Recording"
    static let isDiscoverable = false

    init() {}

    func perform() async throws -> some IntentResult {
        try await MainActor.run { try RecordingControls.resume?() }
        return .result()
    }
}

@available(iOS 18.0, *)
struct StopRecordingIntent: LiveActivityIntent {
    static let title: LocalizedStringResource = "Stop Recording"
    static let isDiscoverable = false

    init() {}

    func perform() async throws -> some IntentResult {
        try await MainActor.run { RecordingControls.stop }?()
        return .result()
    }
}
