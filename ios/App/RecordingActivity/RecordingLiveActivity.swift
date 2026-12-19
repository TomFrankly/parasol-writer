import ActivityKit
import AppIntents
import SwiftUI
import WidgetKit

@main
struct RecordingActivityBundle: WidgetBundle {
    var body: some Widget {
        RecordingLiveActivity()
    }
}

/// The recording on the Lock Screen and in the Dynamic Island. No words and no waveform: the
/// state, the time, and Pause or Resume and Stop.
struct RecordingLiveActivity: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: RecordingActivityAttributes.self) { context in
            LockScreenView(state: context.state)
        } dynamicIsland: { context in
            let state = context.state
            return DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    HStack(spacing: 6) {
                        StatusGlyph(state: state)
                        Text(state.label)
                            .font(.subheadline.weight(.semibold))
                            .lineLimit(1)
                    }
                    .padding(.leading, 4)
                    .frame(maxHeight: .infinity)
                }
                DynamicIslandExpandedRegion(.trailing) {
                    ElapsedText(state: state)
                        .font(.title3.weight(.semibold).monospacedDigit())
                        .foregroundStyle(state.isRecording ? .primary : .secondary)
                        .padding(.trailing, 4)
                        .frame(maxHeight: .infinity)
                }
                DynamicIslandExpandedRegion(.bottom) {
                    if state.isActive {
                        Controls(state: state).padding(.top, 4)
                    }
                }
            } compactLeading: {
                StatusGlyph(state: state)
            } compactTrailing: {
                ElapsedText(state: state)
                    .font(.footnote.weight(.semibold).monospacedDigit())
                    .foregroundStyle(state.isRecording ? Color.red : .secondary)
                    // A timer Text sizes itself for its longest value; cap it so the pill stays small.
                    .frame(maxWidth: 46, alignment: .trailing)
            } minimal: {
                StatusGlyph(state: state)
            }
            .keylineTint(.red)
        }
    }
}

private struct LockScreenView: View {
    let state: RecordingActivityAttributes.ContentState

    var body: some View {
        VStack(spacing: 12) {
            HStack(spacing: 10) {
                Image(systemName: "waveform")
                    .font(.system(size: 16, weight: .semibold))
                    .foregroundStyle(.primary)
                    .frame(width: 32, height: 32)
                    .background(.quaternary, in: RoundedRectangle(cornerRadius: 8, style: .continuous))

                VStack(alignment: .leading, spacing: 2) {
                    Text("Parasol Writer")
                        .font(.subheadline.weight(.semibold))
                        .lineLimit(1)
                    HStack(spacing: 5) {
                        StatusGlyph(state: state, size: 7)
                        Text(state.label)
                            .font(.caption)
                            .foregroundStyle(.secondary)
                    }
                }

                Spacer(minLength: 8)

                ElapsedText(state: state)
                    .font(.title2.weight(.semibold).monospacedDigit())
                    .foregroundStyle(state.isRecording ? .primary : .secondary)
                    .multilineTextAlignment(.trailing)
                    .frame(maxWidth: 110, alignment: .trailing)
            }

            if state.isActive {
                Controls(state: state)
            }
        }
        .padding(16)
    }
}

/// Pause or Resume, and Stop. The intents run in the app without opening it.
private struct Controls: View {
    let state: RecordingActivityAttributes.ContentState

    var body: some View {
        HStack(spacing: 8) {
            if state.phase == .paused {
                Button(intent: ResumeAudioRecordingIntent()) {
                    ControlLabel(title: "Resume", systemImage: "mic.fill", tint: Color.gray.opacity(0.45))
                }
                .buttonStyle(.plain)
            } else {
                Button(intent: PauseRecordingIntent()) {
                    ControlLabel(title: "Pause", systemImage: "pause.fill", tint: Color.gray.opacity(0.45))
                }
                .buttonStyle(.plain)
            }

            Button(intent: StopRecordingIntent()) {
                ControlLabel(title: "Stop", systemImage: "stop.fill", tint: .red)
            }
            .buttonStyle(.plain)
        }
    }
}

private struct ControlLabel: View {
    let title: String
    let systemImage: String
    let tint: Color

    var body: some View {
        Label(title, systemImage: systemImage)
            .font(.subheadline.weight(.semibold))
            .foregroundStyle(.white)
            .frame(maxWidth: .infinity, minHeight: 44)
            .background(tint, in: Capsule())
    }
}

/// A red dot while recording, a pause glyph while paused, a check once saved.
private struct StatusGlyph: View {
    let state: RecordingActivityAttributes.ContentState
    var size: CGFloat = 9

    var body: some View {
        switch state.phase {
        case .recording:
            Circle().fill(.red).frame(width: size, height: size)
        case .paused:
            Image(systemName: "pause.fill")
                .font(.system(size: size + 2, weight: .bold))
                .foregroundStyle(.secondary)
        case .saving:
            Image(systemName: "arrow.down.circle.fill")
                .font(.system(size: size + 3, weight: .semibold))
                .foregroundStyle(.secondary)
        case .saved:
            Image(systemName: "checkmark.circle.fill")
                .font(.system(size: size + 3, weight: .semibold))
                .foregroundStyle(.green)
        case .failed:
            Image(systemName: "exclamationmark.circle.fill")
                .font(.system(size: size + 3, weight: .semibold))
                .foregroundStyle(.red)
        }
    }
}

/// Counts up by itself while recording and freezes when paused, so the app only has to send an
/// update when the state changes.
private struct ElapsedText: View {
    let state: RecordingActivityAttributes.ContentState

    var body: some View {
        Text(timerInterval: state.timerRange, pauseTime: state.pauseTime, countsDown: false, showsHours: true)
    }
}
