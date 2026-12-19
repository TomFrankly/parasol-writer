import ActivityKit
import Foundation

/// What the recording Live Activity shows. One source file, compiled into the app (which starts,
/// updates and ends the activity) and into the RecordingActivity widget extension (which draws
/// it). ActivityKit matches the two copies by type name and Codable shape.
struct RecordingActivityAttributes: ActivityAttributes {
    struct ContentState: Codable, Hashable {
        enum Phase: String, Codable, Hashable {
            case recording, paused, saving, saved, failed
        }

        var phase: Phase
        /// Elapsed recording time, in seconds, when this state was sent.
        var elapsed: TimeInterval
        /// The moment the timer would have read 0:00 had the recording never paused.
        /// While recording, the timer counts up from here by itself, with no updates.
        var timerStart: Date

        init(phase: Phase, elapsed: TimeInterval, now: Date = Date()) {
            self.phase = phase
            self.elapsed = elapsed
            timerStart = now.addingTimeInterval(-elapsed)
        }

        var isRecording: Bool { phase == .recording }
        var isActive: Bool { phase == .recording || phase == .paused }

        /// For `Text(timerInterval:pauseTime:)`: nil keeps it ticking, a date freezes it.
        var pauseTime: Date? { isRecording ? nil : timerStart.addingTimeInterval(elapsed) }

        /// Live Activities end after at most 12 hours, so the range never runs out.
        var timerRange: ClosedRange<Date> { timerStart...timerStart.addingTimeInterval(12 * 60 * 60) }

        var label: String {
            switch phase {
            case .recording: return "Recording"
            case .paused: return "Paused"
            case .saving: return "Saving"
            case .saved: return "Saved"
            case .failed: return "Couldn't save"
            }
        }
    }

    /// One recording at a time: tells a stale activity from the current one.
    var recordingId: String
}
