import Capacitor
import SwiftUI
import UIKit

// What the web app asks iOS to draw over it on a phone: a card to pick one of a few things (the
// default folder), a page's menu, and the search bar on the keyboard. The web app says what is in them and hears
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

// MARK: - A page's menu

/// A row of the menu, as the web app sends it (MenuRow in native-cards.ts): a switch, a row that
/// opens onto others, or one that runs.
struct MenuRow: Identifiable {
    let id: String
    let label: String
    let icon: String
    let group: String
    let value: String
    var on: Bool?
    let pressed: Bool
    let disabled: Bool
    let destructive: Bool
    /// A CSS font stack to draw the name in.
    let font: String
    /// The card stays up when it is pressed.
    let stays: Bool
    var items: [MenuRow]

    init?(_ json: [String: Any]) {
        guard let id = json["id"] as? String else { return nil }
        self.id = id
        label = json["label"] as? String ?? id
        icon = json["icon"] as? String ?? ""
        group = json["group"] as? String ?? ""
        value = json["value"] as? String ?? ""
        on = json["on"] as? Bool
        pressed = json["pressed"] as? Bool ?? false
        disabled = json["disabled"] as? Bool ?? false
        destructive = json["destructive"] as? Bool ?? false
        font = json["font"] as? String ?? ""
        stays = json["stays"] as? Bool ?? false
        items = (json["items"] as? [[String: Any]] ?? []).compactMap(MenuRow.init)
    }

    /// The first family of the stack this phone has; the system's own names give its designs.
    var face: Font? {
        for name in font.split(separator: ",").map({ $0.trimmingCharacters(in: CharacterSet(charactersIn: " '\"")) }) {
            switch name {
            case "ui-serif": return .system(.body, design: .serif)
            case "ui-monospace": return .system(.body, design: .monospaced)
            case "ui-rounded": return .system(.body, design: .rounded)
            case "system-ui", "-apple-system": return .body
            default:
                if let known = UIFont.fontNames(forFamilyName: name).first { return .custom(known, size: 17, relativeTo: .body) }
            }
        }
        return nil
    }
}

final class MenuCardModel: ObservableObject {
    @Published var rows: [MenuRow]
    init(rows: [MenuRow]) { self.rows = rows }

    /// The rows of the page at `path` (the ids of the rows opened to get there).
    func rows(at path: [String]) -> [MenuRow] {
        path.reduce(rows) { rows, id in rows.first { $0.id == id }?.items ?? [] }
    }

    /// A switch moves under the finger; the web app then says how things are.
    func flip(_ id: String) {
        guard let at = rows.firstIndex(where: { $0.id == id }), let on = rows[at].on else { return }
        rows[at].on = !on
    }
}

struct MenuCardView: View {
    let title: String
    @ObservedObject var model: MenuCardModel
    let colors: RecordSheetColors
    /// A row that leaves the card up, and one that puts it away.
    let press: (String) -> Void
    let pick: (String) -> Void

    var body: some View {
        NavigationStack {
            MenuCardPage(path: [], title: title, model: model, colors: colors, press: press, pick: pick)
        }
        .tint(colors.foreground)
    }
}

private struct MenuCardPage: View {
    let path: [String]
    let title: String
    @ObservedObject var model: MenuCardModel
    let colors: RecordSheetColors
    let press: (String) -> Void
    let pick: (String) -> Void

    /// Rows in a run with the same group, in order.
    private var groups: [(name: String, rows: [MenuRow])] {
        var out: [(name: String, rows: [MenuRow])] = []
        for row in model.rows(at: path) {
            if let last = out.indices.last, out[last].name == row.group { out[last].rows.append(row) } else { out.append((row.group, [row])) }
        }
        return out
    }

    var body: some View {
        List {
            ForEach(groups, id: \.name) { group in
                Section {
                    ForEach(group.rows) { row in
                        line(row)
                            .disabled(row.disabled)
                            .listRowBackground(colors.foreground.opacity(0.06))
                    }
                }
            }
        }
        .modifier(CompactList())
        .scrollContentBackground(.hidden)
        .background(colors.background.ignoresSafeArea())
        .navigationTitle(title)
        .navigationBarTitleDisplayMode(.inline)
    }

    @ViewBuilder private func line(_ row: MenuRow) -> some View {
        if let on = row.on {
            Toggle(isOn: Binding(get: { on }, set: { _ in
                model.flip(row.id)
                press(row.id)
            })) { label(row) }
                .tint(.green)
        } else if !row.items.isEmpty {
            NavigationLink {
                MenuCardPage(path: path + [row.id], title: row.label, model: model, colors: colors, press: press, pick: pick)
            } label: { label(row) }
        } else {
            Button { row.stays ? press(row.id) : pick(row.id) } label: { label(row).contentShape(Rectangle()) }
                .accessibilityAddTraits(row.pressed ? .isSelected : [])
        }
    }

    private func label(_ row: MenuRow) -> some View {
        HStack(spacing: 14) {
            if !row.icon.isEmpty {
                Image(systemName: Self.symbols[row.icon] ?? "circle")
                    .font(.system(size: 17))
                    .foregroundColor(row.destructive ? colors.destructive : colors.muted)
                    .frame(width: 26)
            }
            Text(row.label).font(row.face ?? .body).foregroundColor(row.destructive ? colors.destructive : colors.foreground).lineLimit(1)
            Spacer(minLength: 8)
            if !row.value.isEmpty { Text(row.value).foregroundColor(colors.muted).monospacedDigit().lineLimit(1) }
            if row.pressed { Image(systemName: "checkmark").font(.system(size: 15, weight: .semibold)).foregroundColor(colors.foreground) }
        }
        .opacity(row.disabled ? 0.4 : 1)
    }

    /// SF Symbols for the menu's Lucide icons.
    private static let symbols: [String: String] = [
        "text-size": "textformat.size", "text-font": "textformat", "move-horizontal": "arrow.left.and.right",
        "focus": "viewfinder", "feather": "pencil.line", "file-text": "doc.text", "code": "chevron.left.forwardslash.chevron.right",
        "sliders-horizontal": "slider.horizontal.3", "palette": "paintpalette", "image": "photo",
        "timer": "timer", "pause": "pause", "square": "stop", "presentation": "play.rectangle",
        "folder-input": "folder", "folder": "folder", "corner-up-right": "arrow.turn.up.right", "copy": "plus.square.on.square",
        "download": "square.and.arrow.up", "printer": "printer", "database": "tablecells", "list": "list.bullet", "trash-2": "trash",
    ]
}

final class MenuCardController: UIHostingController<MenuCardView>, UISheetPresentationControllerDelegate {
    /// Put away without a pick (a drag down, a tap outside).
    var onClosed: () -> Void = {}

    init(view: MenuCardView) {
        super.init(rootView: view)
        modalPresentationStyle = .pageSheet
        if let sheet = sheetPresentationController {
            // As tall as its rows need, up to most of the screen; a drag up gives the rest.
            let rows = view.model.rows
            let groups = Set(rows.map(\.group)).count
            let needed = 96 + CGFloat(rows.count) * 52 + CGFloat(groups) * 14
            let fit = UISheetPresentationController.Detent.custom(identifier: .init("fit")) { context in min(needed, context.maximumDetentValue * 0.85) }
            sheet.detents = [fit, .large()]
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
    let pluginMethods: [CAPPluginMethod] = [CAPPluginMethod(name: "pick", returnType: CAPPluginReturnPromise), CAPPluginMethod(name: "menu", returnType: CAPPluginReturnPromise), CAPPluginMethod(name: "updateMenu", returnType: CAPPluginReturnPromise), CAPPluginMethod(name: "raiseKeyboard", returnType: CAPPluginReturnPromise)]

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

    private weak var openMenu: MenuCardModel?

    /// `{ title, rows, colors }`: a page's menu. A switch, or a row that stays, says so as it is
    /// pressed (`press`, `{ id }`). Resolves to `{ id }` for a row that puts the card away, or `{}`.
    @objc func menu(_ call: CAPPluginCall) {
        let model = MenuCardModel(rows: (call.getArray("rows") as? [[String: Any]] ?? []).compactMap(MenuRow.init))
        let title = call.getString("title") ?? ""
        let colors = RecordSheetColors(call.getObject("colors"))
        DispatchQueue.main.async {
            guard let host = self.bridge?.viewController, host.presentedViewController == nil else { return call.resolve() }
            self.openMenu = model
            let card = MenuCardController(view: MenuCardView(title: title, model: model, colors: colors, press: { [weak self] id in
                self?.notifyListeners("press", data: ["id": id])
            }, pick: { [weak host] id in
                host?.dismiss(animated: true)
                call.resolve(["id": id])
            }))
            card.onClosed = { call.resolve() }
            host.present(card, animated: true)
        }
    }

    /// `{ rows }`: the open menu's rows, after something they show changed.
    @objc func updateMenu(_ call: CAPPluginCall) {
        let rows = (call.getArray("rows") as? [[String: Any]] ?? []).compactMap(MenuRow.init)
        DispatchQueue.main.async {
            self.openMenu?.rows = rows
            call.resolve()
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
