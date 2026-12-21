import Capacitor
import SwiftUI
import UIKit

// What the web app asks iOS to draw over it on a phone: a card to pick one of a few things (the
// default folder) and the search bar on the keyboard. The web app says what is in them and hears
// what was picked or typed (src/lib/phone/native-cards.ts).

// MARK: - A card to pick from

struct PickCardView: View {
    let title: String
    let message: String
    let rows: [KeyboardTool]
    let colors: RecordSheetColors
    let pick: (String) -> Void

    private static let symbols: [String: String] = ["folder": "folder", "inbox": "tray", "tag": "tag"]

    var body: some View {
        NavigationStack {
            List {
                Section {
                    ForEach(rows, id: \.id) { row in
                        Button { pick(row.id) } label: {
                            HStack(spacing: 14) {
                                Image(systemName: Self.symbols[row.icon] ?? "folder")
                                    .font(.system(size: 17))
                                    .foregroundColor(colors.muted)
                                    .frame(width: 26)
                                Text(row.label).foregroundColor(colors.foreground).lineLimit(1)
                                Spacer()
                                if row.pressed { Image(systemName: "checkmark").font(.system(size: 15, weight: .semibold)).foregroundColor(colors.foreground) }
                            }
                            .contentShape(Rectangle())
                        }
                        .accessibilityAddTraits(row.pressed ? .isSelected : [])
                        .listRowBackground(colors.foreground.opacity(0.06))
                    }
                } header: {
                    if !message.isEmpty { Text(message).font(.subheadline).foregroundColor(colors.muted).textCase(nil) }
                }
            }
            .scrollContentBackground(.hidden)
            .background(colors.background.ignoresSafeArea())
            .navigationTitle(title)
            .navigationBarTitleDisplayMode(.inline)
        }
    }
}

final class PickCardController: UIHostingController<PickCardView>, UISheetPresentationControllerDelegate {
    /// Put away without a pick (a drag down, a tap outside).
    var onClosed: () -> Void = {}

    init(view: PickCardView) {
        super.init(rootView: view)
        modalPresentationStyle = .pageSheet
        if let sheet = sheetPresentationController {
            // As tall as its rows need: the title, the message, the rows and the room under them.
            let needed = 118 + CGFloat(view.rows.count) * 52
            let fit = UISheetPresentationController.Detent.custom(identifier: .init("fit")) { context in min(needed, context.maximumDetentValue * 0.6) }
            sheet.detents = needed > 480 ? [fit, .large()] : [fit]
            sheet.prefersGrabberVisible = true
            sheet.delegate = self
        }
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) { fatalError("init(coder:) is not used") }

    func presentationControllerDidDismiss(_ presentationController: UIPresentationController) { onClosed() }
}

@objc(PhoneCardsPlugin)
final class PhoneCardsPlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "PhoneCardsPlugin"
    let jsName = "PhoneCards"
    let pluginMethods: [CAPPluginMethod] = [CAPPluginMethod(name: "pick", returnType: CAPPluginReturnPromise), CAPPluginMethod(name: "raiseKeyboard", returnType: CAPPluginReturnPromise)]

    /// `{ title, message, rows: [{ id, label, icon, pressed }], colors }`. Resolves to `{ id }`, or `{}` when it was put away.
    @objc func pick(_ call: CAPPluginCall) {
        let rows = (call.getArray("rows") as? [[String: Any]] ?? []).compactMap(KeyboardTool.init)
        let title = call.getString("title") ?? ""
        let message = call.getString("message") ?? ""
        let colors = RecordSheetColors(call.getObject("colors"))
        DispatchQueue.main.async {
            guard let host = self.bridge?.viewController, host.presentedViewController == nil else { return call.resolve() }
            let card = PickCardController(view: PickCardView(title: title, message: message, rows: rows, colors: colors) { [weak host] id in
                host?.dismiss(animated: true)
                call.resolve(["id": id])
            })
            card.onClosed = { call.resolve() }
            host.present(card, animated: true)
        }
    }

    /// `{ on }`: while on, the page can bring the keyboard up without a tap in the text. A new note
    /// puts the caret in its text a moment after the tap that made it. At any other time WebKit asks
    /// for a tap, so a menu that gives focus back to the page doesn't open the keyboard.
    @objc func raiseKeyboard(_ call: CAPPluginCall) {
        let on = call.getBool("on", false)
        DispatchQueue.main.async {
            self.bridge?.webView?.capacitor.setKeyboardShouldRequireUserInteraction(on ? false : nil)
            call.resolve()
        }
    }
}

// MARK: - The search bar

/// A search field and its Cancel, as glass, that sit on the keyboard and drop to the bottom of the
/// screen when it goes away.
final class PhoneSearchBarView: UIView, UITextFieldDelegate {
    let field = UITextField()
    private let changed: (String) -> Void
    private let cancelled: () -> Void

    init(changed: @escaping (String) -> Void, cancelled: @escaping () -> Void) {
        self.changed = changed
        self.cancelled = cancelled
        super.init(frame: .zero)
        translatesAutoresizingMaskIntoConstraints = false

        let pill = Self.glass()
        let icon = UIImageView(image: UIImage(systemName: "magnifyingglass", withConfiguration: UIImage.SymbolConfiguration(pointSize: 17, weight: .medium)))
        icon.tintColor = .secondaryLabel
        icon.setContentHuggingPriority(.required, for: .horizontal)
        icon.setContentCompressionResistancePriority(.required, for: .horizontal)
        field.font = .preferredFont(forTextStyle: .body)
        field.adjustsFontForContentSizeCategory = true
        field.clearButtonMode = .whileEditing
        field.returnKeyType = .search
        field.autocapitalizationType = .none
        field.autocorrectionType = .no
        field.spellCheckingType = .no
        field.delegate = self
        field.accessibilityTraits.insert(.searchField)
        field.addAction(UIAction { [weak self] _ in
            guard let self else { return }
            self.changed(self.field.text ?? "")
        }, for: .editingChanged)
        let inside = UIStackView(arrangedSubviews: [icon, field])
        inside.spacing = 8
        inside.alignment = .center
        inside.translatesAutoresizingMaskIntoConstraints = false
        pill.contentView.addSubview(inside)

        let round = Self.glass()
        let cancel = UIButton(configuration: .plain())
        cancel.configuration?.image = UIImage(systemName: "xmark", withConfiguration: UIImage.SymbolConfiguration(pointSize: 17, weight: .medium))
        cancel.configuration?.baseForegroundColor = .label
        cancel.accessibilityLabel = "Cancel"
        cancel.addAction(UIAction { [weak self] _ in self?.cancelled() }, for: .touchUpInside)
        cancel.translatesAutoresizingMaskIntoConstraints = false
        round.contentView.addSubview(cancel)

        addSubview(pill)
        addSubview(round)
        NSLayoutConstraint.activate([
            heightAnchor.constraint(equalToConstant: 48),
            pill.leadingAnchor.constraint(equalTo: leadingAnchor),
            pill.topAnchor.constraint(equalTo: topAnchor),
            pill.bottomAnchor.constraint(equalTo: bottomAnchor),
            round.leadingAnchor.constraint(equalTo: pill.trailingAnchor, constant: 8),
            round.trailingAnchor.constraint(equalTo: trailingAnchor),
            round.topAnchor.constraint(equalTo: topAnchor),
            round.bottomAnchor.constraint(equalTo: bottomAnchor),
            round.widthAnchor.constraint(equalTo: round.heightAnchor),
            inside.leadingAnchor.constraint(equalTo: pill.contentView.leadingAnchor, constant: 16),
            inside.trailingAnchor.constraint(equalTo: pill.contentView.trailingAnchor, constant: -12),
            inside.topAnchor.constraint(equalTo: pill.contentView.topAnchor),
            inside.bottomAnchor.constraint(equalTo: pill.contentView.bottomAnchor),
            field.heightAnchor.constraint(equalTo: inside.heightAnchor),
            cancel.leadingAnchor.constraint(equalTo: round.contentView.leadingAnchor),
            cancel.trailingAnchor.constraint(equalTo: round.contentView.trailingAnchor),
            cancel.topAnchor.constraint(equalTo: round.contentView.topAnchor),
            cancel.bottomAnchor.constraint(equalTo: round.contentView.bottomAnchor),
        ])
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) { fatalError("not used") }

    private static func glass() -> UIVisualEffectView {
        let view: UIVisualEffectView
        if #available(iOS 26.0, *) {
            let effect = UIGlassEffect()
            effect.isInteractive = true
            view = UIVisualEffectView(effect: effect)
        } else {
            view = UIVisualEffectView(effect: UIBlurEffect(style: .systemThinMaterial))
        }
        view.layer.cornerRadius = 24
        view.layer.cornerCurve = .continuous
        view.clipsToBounds = true
        view.translatesAutoresizingMaskIntoConstraints = false
        return view
    }

    /// Search on the keyboard: the notes found are already shown, so it only puts the keyboard away.
    func textFieldShouldReturn(_ textField: UITextField) -> Bool {
        textField.resignFirstResponder()
        return true
    }
}

@objc(PhoneSearchBarPlugin)
final class PhoneSearchBarPlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "PhoneSearchBarPlugin"
    let jsName = "PhoneSearchBar"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "show", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "hide", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "blur", returnType: CAPPluginReturnPromise),
    ]

    private lazy var bar = PhoneSearchBarView(changed: { [weak self] text in
        self?.notifyListeners("change", data: ["text": text])
    }, cancelled: { [weak self] in
        self?.notifyListeners("cancel", data: [:])
    })

    /// `{ text, placeholder }`: puts the bar over the page with this text, and the keyboard under it.
    @objc func show(_ call: CAPPluginCall) {
        let text = call.getString("text") ?? ""
        let placeholder = call.getString("placeholder") ?? "Search"
        DispatchQueue.main.async {
            guard let host = self.bridge?.viewController?.view else { return call.resolve() }
            self.bar.field.text = text
            self.bar.field.placeholder = placeholder
            if self.bar.superview !== host {
                host.addSubview(self.bar)
                // The guide is the keyboard's top edge, or the bottom safe area's while it is away.
                NSLayoutConstraint.activate([
                    self.bar.leadingAnchor.constraint(equalTo: host.safeAreaLayoutGuide.leadingAnchor, constant: 16),
                    self.bar.trailingAnchor.constraint(equalTo: host.safeAreaLayoutGuide.trailingAnchor, constant: -16),
                    self.bar.bottomAnchor.constraint(equalTo: host.keyboardLayoutGuide.topAnchor, constant: -8),
                ])
                host.layoutIfNeeded()
            }
            self.bar.field.becomeFirstResponder()
            call.resolve()
        }
    }

    @objc func hide(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.bar.field.resignFirstResponder()
            self.bar.removeFromSuperview()
            call.resolve()
        }
    }

    /// Puts the keyboard away and leaves the bar.
    @objc func blur(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.bar.field.resignFirstResponder()
            call.resolve()
        }
    }
}
