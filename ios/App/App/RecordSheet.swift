import Combine
import SwiftUI
import UIKit

/// The record card as a system sheet: it slides up over the web view while a recording is made,
/// kept or turned into text. The recorder plugin (Recorder.swift) keeps `RecordSheetModel` current
/// and hears its buttons; the web app decides what happens to the recording.

/// The app theme's colors, as the web app read them from its own tokens.
struct RecordSheetColors {
    var background = Color(uiColor: .systemBackground)
    var foreground = Color(uiColor: .label)
    var muted = Color(uiColor: .secondaryLabel)
    var border = Color(uiColor: .separator)
    var destructive = Color(uiColor: .systemRed)
    var chart: [Color] = [.blue, .teal, .orange, .purple, .pink, .orange, .cyan, .green]

    init() {}

    /// `{ background, foreground, muted, border, destructive, chart: [...] }`, each `#rrggbb`.
    init(_ sent: [String: Any]?) {
        guard let sent else { return }
        let read: (String) -> Color? = { key in (sent[key] as? String).flatMap(RecordSheetColors.color) }
        background = read("background") ?? background
        foreground = read("foreground") ?? foreground
        muted = read("muted") ?? muted
        border = read("border") ?? border
        destructive = read("destructive") ?? destructive
        let hues = (sent["chart"] as? [String] ?? []).compactMap(RecordSheetColors.color)
        if !hues.isEmpty { chart = hues }
    }

    static func color(_ hex: String) -> Color? {
        let digits = hex.hasPrefix("#") ? String(hex.dropFirst()) : hex
        guard digits.count == 6, let value = UInt32(digits, radix: 16) else { return nil }
        return Color(red: Double((value >> 16) & 0xff) / 255, green: Double((value >> 8) & 0xff) / 255, blue: Double(value & 0xff) / 255)
    }
}

@MainActor
final class RecordSheetModel: ObservableObject {
    enum Phase { case recording, paused, saving, transcribing }

    /// How many of the latest input levels are drawn.
    static let levelCount = 48
    /// X asks first once there's this many seconds to lose.
    static let askAfter: TimeInterval = 5

    @Published var phase: Phase = .recording
    @Published var elapsed: TimeInterval = 0
    /// The latest input levels, 0 to 1, oldest first.
    @Published var levels: [Double] = []
    /// The words heard so far (paragraphs apart by a blank line), and the ones still changing.
    @Published var settled = ""
    @Published var draft = ""
    /// ready, downloading, failed or unavailable; empty until the phone says.
    @Published var speech = ""
    @Published var asking = false
    var colors = RecordSheetColors()

    var onPause: () -> Void = {}
    var onResume: () -> Void = {}
    var onStop: () -> Void = {}
    var onDiscard: () -> Void = {}
    var onSkip: () -> Void = {}

    var live: Bool { phase == .recording || phase == .paused }

    func add(level: Double) {
        levels.append(level)
        if levels.count > Self.levelCount { levels.removeFirst(levels.count - Self.levelCount) }
    }

    /// X, a drag down or a tap outside: throws a short recording away, and asks about a longer one.
    func cancel() {
        guard live else { return }
        if elapsed < Self.askAfter { onDiscard() } else { asking = true }
    }
}

struct RecordSheetView: View {
    @ObservedObject var model: RecordSheetModel

    private var title: String {
        switch model.phase {
        case .recording: return "Recording"
        case .paused: return "Paused"
        case .saving: return "Saving"
        case .transcribing: return "Writing the words"
        }
    }

    private var time: String {
        let s = Int(model.elapsed)
        let rest = String(format: "%02d:%02d", (s / 60) % 60, s % 60)
        return s >= 3600 ? "\(s / 3600):\(rest)" : rest
    }

    var body: some View {
        VStack(spacing: 0) {
            ZStack {
                Text(title).font(.headline)
                HStack {
                    Spacer()
                    if model.live {
                        Button(action: model.cancel) {
                            Image(systemName: "xmark").font(.system(size: 17, weight: .semibold)).frame(width: 44, height: 44)
                        }
                        .accessibilityLabel("Discard recording")
                        // On the X, so the question comes out of the button that was pressed.
                        .confirmationDialog("Discard this recording?", isPresented: $model.asking, titleVisibility: .visible) {
                            Button("Discard", role: .destructive) { model.onDiscard() }
                            Button("Keep Recording", role: .cancel) {}
                        }
                    }
                }
            }
            .frame(height: 44)
            .padding(.top, 20)
            .padding(.horizontal, 12)

            Text(time)
                .font(.system(size: 60, weight: .regular, design: .monospaced))
                .accessibilityLabel("\(time) recorded")
                .padding(.top, 4)

            levels.padding(.top, 20).padding(.horizontal, 28)
            words.padding(.top, 24)
            controls.padding(.top, 12).padding(.bottom, 20)
        }
        .foregroundColor(model.colors.foreground)
        .tint(model.colors.foreground)
        .background(model.colors.background.ignoresSafeArea())
    }

    /// The latest levels, right-aligned: the newest bar is at the end and older ones move left.
    private var levels: some View {
        let count = RecordSheetModel.levelCount
        let bars = Array(repeating: 0.0, count: max(0, count - model.levels.count)) + model.levels
        let hues = model.colors.chart
        return HStack(alignment: .center, spacing: 3) {
            ForEach(0..<count, id: \.self) { i in
                Capsule()
                    .fill(model.phase == .recording ? hues[(i * hues.count) / count] : model.colors.muted)
                    .frame(height: max(3, bars[i] * 48))
                    .frame(maxWidth: .infinity)
            }
        }
        .frame(height: 48)
        .animation(.linear(duration: 0.1), value: model.levels)
        .accessibilityHidden(true)
    }

    private var hint: String? {
        if model.phase == .transcribing {
            return model.speech == "downloading"
                ? "The recording is in your note. iOS is downloading its speech model, then the words are written under it."
                : "The recording is in your note. Its words are being written under it."
        }
        if !model.settled.isEmpty || !model.draft.isEmpty { return nil }
        if model.speech == "downloading" { return "iOS is downloading its speech model. Keep talking: the words are written when you stop." }
        if model.speech == "ready" { return "Your words show here as you talk." }
        return ""
    }

    private var words: some View {
        ScrollViewReader { scroll in
            ScrollView {
                Group {
                    if let hint {
                        Text(hint).foregroundColor(model.colors.muted).multilineTextAlignment(.center).frame(maxWidth: .infinity)
                    } else {
                        (Text(model.settled.isEmpty ? "" : model.settled + (model.draft.hasPrefix("\n") ? "" : " "))
                            + Text(model.settled.isEmpty ? model.draft.trimmingCharacters(in: .whitespacesAndNewlines) : model.draft).foregroundColor(model.colors.muted))
                            .frame(maxWidth: .infinity, alignment: .leading)
                    }
                }
                .font(.body)
                .lineSpacing(4)
                .padding(.horizontal, 28)
                Color.clear.frame(height: 1).id("end")
            }
            // The newest words stay in view.
            .onChange(of: model.settled + model.draft) { _ in scroll.scrollTo("end", anchor: .bottom) }
        }
        .frame(maxHeight: .infinity)
    }

    @ViewBuilder private var controls: some View {
        switch model.phase {
        case .transcribing:
            Button("Skip", action: model.onSkip).buttonStyle(.bordered).frame(height: 76)
        case .saving:
            ProgressView().tint(model.colors.muted).frame(height: 76)
        case .recording, .paused:
            HStack(spacing: 28) {
                Button(action: model.phase == .paused ? model.onResume : model.onPause) {
                    Image(systemName: model.phase == .paused ? "mic.fill" : "pause.fill")
                        .font(.system(size: 18, weight: .semibold))
                        .frame(width: 48, height: 48)
                        .overlay(Circle().strokeBorder(model.colors.border, lineWidth: 1))
                        .contentShape(Circle())
                }
                .accessibilityLabel(model.phase == .paused ? "Resume" : "Pause")
                Button(action: model.onStop) {
                    RoundedRectangle(cornerRadius: 7, style: .continuous)
                        .fill(model.colors.destructive)
                        .frame(width: 28, height: 28)
                        .frame(width: 76, height: 76)
                        .overlay(Circle().strokeBorder(model.colors.border, lineWidth: 3))
                        .contentShape(Circle())
                }
                .accessibilityLabel("Stop and add to the note")
                // Keeps Stop in the middle, with Pause to its left.
                Color.clear.frame(width: 48, height: 48)
            }
        }
    }
}

final class RecordSheetController: UIHostingController<RecordSheetView>, UISheetPresentationControllerDelegate {
    let model: RecordSheetModel
    /// It went away by a drag while nothing could be lost (saving, or writing the words).
    var onClosed: () -> Void = {}
    private var watching: AnyCancellable?

    init(model: RecordSheetModel) {
        self.model = model
        super.init(rootView: RecordSheetView(model: model))
        modalPresentationStyle = .pageSheet
        // While it records it closes only by its own buttons: a drag down or a tap outside asks.
        isModalInPresentation = true
        if let sheet = sheetPresentationController {
            sheet.detents = [.custom { context in context.maximumDetentValue * 0.8 }]
            sheet.prefersGrabberVisible = true
            sheet.delegate = self
        }
        watching = model.$phase.sink { [weak self] phase in
            self?.isModalInPresentation = phase == .recording || phase == .paused
        }
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) { fatalError("init(coder:) is not used") }

    func presentationControllerDidAttemptToDismiss(_ presentationController: UIPresentationController) {
        model.cancel()
    }

    func presentationControllerDidDismiss(_ presentationController: UIPresentationController) {
        onClosed()
    }
}
