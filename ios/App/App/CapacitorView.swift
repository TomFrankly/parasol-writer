import SwiftUI
import Capacitor
import WebKit
import ObjectiveC

public struct CapacitorView: UIViewControllerRepresentable {
    public func makeUIViewController(context: Context) -> CAPBridgeViewController {
        WriterViewController()
    }

    public func updateUIViewController(_ vc: CAPBridgeViewController, context: Context) {}
}

/// The web view's controller, with the app's own plugins added.
final class WriterViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(KeyboardToolbarPlugin())
    }
}

// MARK: - The toolbar on the keyboard

/// One tool, as the editor describes it (src/lib/native.ts).
struct KeyboardTool {
    let id: String
    let label: String
    let pressed: Bool
    let disabled: Bool
    let menu: [KeyboardTool]
    /// A second row of tools that takes the bar's place while it is open.
    let layer: [KeyboardTool]

    init?(_ json: [String: Any]) {
        guard let id = json["id"] as? String else { return nil }
        self.id = id
        label = json["label"] as? String ?? id
        pressed = json["pressed"] as? Bool ?? false
        disabled = json["disabled"] as? Bool ?? false
        menu = (json["menu"] as? [[String: Any]] ?? []).compactMap(KeyboardTool.init)
        layer = (json["layer"] as? [[String: Any]] ?? []).compactMap(KeyboardTool.init)
    }

    init(id: String, label: String) {
        self.id = id
        self.label = label
        pressed = false
        disabled = false
        menu = []
        layer = []
    }
}

/// The editor's tools as a native bar on the keyboard. The web app says which tools there are
/// (`update`) and hears which one was pressed (the `tool` event); the commands stay in the editor.
@objc(KeyboardToolbarPlugin)
final class KeyboardToolbarPlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "KeyboardToolbarPlugin"
    let jsName = "KeyboardToolbar"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "update", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "hide", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setAppearance", returnType: CAPPluginReturnPromise),
    ]

    private lazy var bar = KeyboardToolbarView { [weak self] id in
        self?.notifyListeners("tool", data: ["id": id])
    }
    private var accessory: IMP?
    private var predictionsHidden = false

    override func load() {
        DispatchQueue.main.async {
            self.install()
            // Only when capacitor.config.ts sets plugins.KeyboardToolbar.hidePredictionRow (see hidePredictions).
            if self.getConfig().getBoolean("hidePredictionRow", false) { self.hidePredictions() }
        }
    }

    /// Takes the row of predicted words off the top of the keyboard, to give the page that height.
    /// Autocorrect stays: its suggestion shows beside the word instead. This makes the system's
    /// text input traits answer yes to `hidePrediction`, which is not a public API: on a system
    /// with no such setting, nothing changes and the row stays.
    private func hidePredictions() {
        guard !predictionsHidden, let traits = NSClassFromString(["UI", "TextInput", "Traits"].joined()) else { return }
        guard let method = class_getInstanceMethod(traits, NSSelectorFromString("hidePrediction")) else { return }
        let block: @convention(block) (AnyObject) -> Bool = { _ in true }
        method_setImplementation(method, imp_implementationWithBlock(block))
        predictionsHidden = true
    }

    /// Makes the bar the web view's input accessory view. The web view's text is drawn by a
    /// private view (WKContentView), so its `inputAccessoryView` is replaced on that class only.
    /// Set again on each update: the keyboard plugin replaces it too, to hide iOS's own bar.
    private func install() {
        guard let content = NSClassFromString(["WK", "Content", "View"].joined()) else { return }
        let selector = #selector(getter: UIResponder.inputAccessoryView)
        if accessory == nil {
            let bar = self.bar
            let block: @convention(block) (AnyObject) -> UIView? = { _ in bar }
            accessory = imp_implementationWithBlock(block)
        }
        guard let accessory, let method = class_getInstanceMethod(UIResponder.self, selector) else { return }
        class_replaceMethod(content, selector, accessory, method_getTypeEncoding(method))
    }

    @objc func update(_ call: CAPPluginCall) {
        let tools = (call.getArray("tools") as? [[String: Any]] ?? []).compactMap(KeyboardTool.init)
        DispatchQueue.main.async {
            self.install()
            self.bar.set(tools)
            call.resolve()
        }
    }

    /// Light or dark for the whole window (the keyboard, the bar, native menus), as the app's theme is.
    @objc func setAppearance(_ call: CAPPluginCall) {
        let dark = call.getBool("dark", true)
        DispatchQueue.main.async {
            self.bridge?.viewController?.view.window?.overrideUserInterfaceStyle = dark ? .dark : .light
            self.bar.overrideUserInterfaceStyle = dark ? .dark : .light
            call.resolve()
        }
    }

    @objc func hide(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.bar.set([])
            call.resolve()
        }
    }
}

/// A rounded bar of tools that floats just above the keyboard. The tools scroll sideways; the
/// button that puts the keyboard away is pinned at the end.
final class KeyboardToolbarView: UIView {
    private static let symbols: [String: String] = [
        "add": "plus", "turn": "textformat.size", "format": "textformat.size", "back": "chevron.left",
        "delete": "trash", "more": "ellipsis", "strong": "bold", "em": "italic", "underline": "underline",
        "strikethrough": "strikethrough", "code": "chevron.left.forwardslash.chevron.right", "link": "link",
        "mention": "at", "indent": "increase.indent", "outdent": "decrease.indent", "up": "arrow.up",
        "down": "arrow.down", "undo": "arrow.uturn.backward", "redo": "arrow.uturn.forward",
    ]

    private let press: (String) -> Void
    private let pill: UIVisualEffectView
    private let scroll = UIScrollView()
    private let stack = UIStackView()
    private let done = UIButton(configuration: .plain())
    private var buttons: [(id: String, button: UIButton)] = []
    private var tools: [KeyboardTool] = []
    /// The tool whose second row is showing, if any.
    private var open: String?
    private var wide = NSLayoutConstraint()
    private var narrow = NSLayoutConstraint()

    init(press: @escaping (String) -> Void) {
        self.press = press
        if #available(iOS 26.0, *) {
            pill = UIVisualEffectView(effect: UIGlassEffect())
        } else {
            pill = UIVisualEffectView(effect: UIBlurEffect(style: .systemThinMaterial))
        }
        super.init(frame: CGRect(x: 0, y: 0, width: UIScreen.main.bounds.width, height: 58))
        autoresizingMask = .flexibleWidth
        backgroundColor = .clear

        pill.translatesAutoresizingMaskIntoConstraints = false
        pill.layer.cornerRadius = 23
        pill.layer.cornerCurve = .continuous
        pill.clipsToBounds = true
        addSubview(pill)

        scroll.translatesAutoresizingMaskIntoConstraints = false
        scroll.showsHorizontalScrollIndicator = false
        scroll.alwaysBounceHorizontal = true
        stack.translatesAutoresizingMaskIntoConstraints = false
        stack.axis = .horizontal
        stack.spacing = 2
        scroll.addSubview(stack)
        pill.contentView.addSubview(scroll)

        done.translatesAutoresizingMaskIntoConstraints = false
        done.configuration?.image = UIImage(systemName: "keyboard.chevron.compact.down", withConfiguration: UIImage.SymbolConfiguration(pointSize: 16, weight: .regular))
        done.configuration?.baseForegroundColor = .secondaryLabel
        done.accessibilityLabel = "Hide Keyboard"
        done.addAction(UIAction { _ in
            UIApplication.shared.sendAction(#selector(UIResponder.resignFirstResponder), to: nil, from: nil, for: nil)
        }, for: .touchUpInside)
        pill.contentView.addSubview(done)

        wide = pill.leadingAnchor.constraint(equalTo: leadingAnchor, constant: 12)
        narrow = pill.widthAnchor.constraint(equalToConstant: 52)
        narrow.isActive = true
        NSLayoutConstraint.activate([
            pill.trailingAnchor.constraint(equalTo: trailingAnchor, constant: -12),
            pill.topAnchor.constraint(equalTo: topAnchor, constant: 4),
            pill.bottomAnchor.constraint(equalTo: bottomAnchor, constant: -8),
            done.trailingAnchor.constraint(equalTo: pill.contentView.trailingAnchor, constant: -4),
            done.centerYAnchor.constraint(equalTo: pill.contentView.centerYAnchor),
            done.widthAnchor.constraint(equalToConstant: 44),
            done.heightAnchor.constraint(equalToConstant: 44),
            scroll.leadingAnchor.constraint(equalTo: pill.contentView.leadingAnchor, constant: 6),
            scroll.trailingAnchor.constraint(equalTo: done.leadingAnchor),
            scroll.topAnchor.constraint(equalTo: pill.contentView.topAnchor),
            scroll.bottomAnchor.constraint(equalTo: pill.contentView.bottomAnchor),
            stack.leadingAnchor.constraint(equalTo: scroll.contentLayoutGuide.leadingAnchor),
            stack.trailingAnchor.constraint(equalTo: scroll.contentLayoutGuide.trailingAnchor),
            stack.topAnchor.constraint(equalTo: scroll.contentLayoutGuide.topAnchor),
            stack.bottomAnchor.constraint(equalTo: scroll.contentLayoutGuide.bottomAnchor),
            stack.heightAnchor.constraint(equalTo: scroll.frameLayoutGuide.heightAnchor),
        ])
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) { fatalError("not used") }

    /// Shows these tools. The same tools as before are updated in place, so the row keeps its place.
    func set(_ tools: [KeyboardTool]) {
        self.tools = tools
        var shown = tools.filter { $0.id != "done" }
        if let layer = shown.first(where: { $0.id == open })?.layer, !layer.isEmpty {
            shown = [KeyboardTool(id: "back", label: "Back")] + layer
        } else {
            open = nil
        }
        // With no tools (a search field, a title), only the button that puts the keyboard away shows.
        scroll.isHidden = shown.isEmpty
        wide.isActive = !shown.isEmpty
        narrow.isActive = shown.isEmpty
        if shown.map(\.id) != buttons.map(\.id) {
            stack.arrangedSubviews.forEach { $0.removeFromSuperview() }
            buttons = shown.map { tool in
                let button = UIButton(configuration: .plain())
                button.widthAnchor.constraint(equalToConstant: 42).isActive = true
                let id = tool.id
                if id == "back" || !tool.layer.isEmpty {
                    // Opens or closes a second row: nothing for the editor to do.
                    button.addAction(UIAction { [weak self] _ in
                        guard let self else { return }
                        self.open = id == "back" ? nil : id
                        self.set(self.tools)
                    }, for: .touchUpInside)
                } else if tool.menu.isEmpty {
                    button.addAction(UIAction { [weak self] _ in self?.press(id) }, for: .touchUpInside)
                }
                stack.addArrangedSubview(button)
                return (tool.id, button)
            }
            scroll.contentOffset = .zero
        }
        for (tool, entry) in zip(shown, buttons) {
            let button = entry.button
            var config = button.configuration ?? .plain()
            config.image = UIImage(systemName: Self.symbols[tool.id] ?? "questionmark", withConfiguration: UIImage.SymbolConfiguration(pointSize: 16, weight: .regular))
            config.baseForegroundColor = tool.pressed ? .label : .secondaryLabel
            config.background.backgroundColor = tool.pressed ? UIColor.label.withAlphaComponent(0.14) : .clear
            config.background.cornerRadius = 10
            button.configuration = config
            button.isEnabled = !tool.disabled
            button.accessibilityLabel = tool.label
            if !tool.menu.isEmpty {
                button.showsMenuAsPrimaryAction = true
                button.menu = UIMenu(children: tool.menu.map { item in
                    UIAction(title: item.label, state: item.pressed ? .on : .off) { [weak self] _ in self?.press(item.id) }
                })
            }
        }
    }
}
