import SwiftUI
import Capacitor
import WebKit
import ObjectiveC

public struct CapacitorView: UIViewControllerRepresentable {
    public func makeUIViewController(context: Context) -> CAPBridgeViewController {
        LaunchClock.mark("makeController")
        return WriterViewController.early ?? WriterViewController()
    }

    public func updateUIViewController(_ vc: CAPBridgeViewController, context: Context) {}
}

/// The web view's controller, with the app's own plugins added.
final class WriterViewController: CAPBridgeViewController {
    /// The controller made as the app finishes launching (AppDelegate), with its page already loading.
    private(set) static var early: WriterViewController?

    /// Makes the web view and starts loading the page now, without waiting for SwiftUI to ask for
    /// it: WebKit takes about half a second to start its processes, and this way it starts on that
    /// about 80 ms sooner, while the window is still being set up.
    static func startEarly() {
        guard early == nil else { return }
        let controller = WriterViewController()
        controller.loadViewIfNeeded()
        // The size it will have in the window, so the page is laid out once.
        controller.view.frame = UIScreen.main.bounds
        early = controller
    }

    private var themeColor: NSKeyValueObservation?
    private var leaving: NSObjectProtocol?
    private var pictures: NSObjectProtocol?
    private var savePageColor: DispatchWorkItem?
    private var cover: LaunchCover?
    /// Whether the page has drawn its first screen: before that, a picture of it would be of a half-open app.
    private var drawn = false

    override func capacitorDidLoad() {
        LaunchClock.mark("bridgeReady")
        bridge?.registerPluginInstance(KeyboardToolbarPlugin())
        bridge?.registerPluginInstance(RecorderPlugin())
        startOnSystemTheme()
        paintBehindPage()
        followLaunch()
        LaunchClock.mark("pluginsReady")
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        LaunchClock.mark("loadStarted")
    }

    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        LaunchClock.mark("appeared")
    }

    /// The page's side of a start: it says when its first screen is drawn, which takes the picture of
    /// the last visit off it (LaunchCover), and as the app is left it says whether the next start will
    /// draw this screen again, which decides whether a new picture is kept.
    private func followLaunch() {
        guard let webView else { return }
        cover = LaunchCover(over: webView)
        webView.configuration.userContentController.add(LaunchMessages { [weak self] in
            self?.drawn = true
            self?.cover?.lift()
            self?.cover = nil
        }, name: "pwLaunch")
        pictures = NotificationCenter.default.addObserver(forName: UIApplication.willResignActiveNotification, object: nil, queue: .main) { [weak self] _ in
            self?.keepPicture()
        }
        if LaunchClock.on {
            webView.configuration.userContentController.addUserScript(WKUserScript(source: "webkit.messageHandlers.pwLaunch.postMessage({ mark: 'documentStart' })", injectionTime: .atDocumentStart, forMainFrameOnly: true))
        }
    }

    /// Until the page has drawn, a web view is a white rectangle: about a second at every start, in a
    /// dark theme too. This makes it see-through over the color the page had last time, which is
    /// kept each time the theme changes it. A first start has none yet and uses the launch screen's.
    private func paintBehindPage() {
        guard let webView else { return }
        let color = PageColor.saved ?? UIColor(named: "LaunchBackground") ?? .systemBackground
        webView.isOpaque = false
        webView.backgroundColor = color
        webView.scrollView.backgroundColor = color
        // The page's color is WebKit's `underPageBackgroundColor`, worked out from <html>'s background
        // (the theme's). WebKit doesn't say when it changes, so it is read a moment after the page's
        // `theme-color` does (the app sets that from the theme too, src/lib/title-bar.ts), once the
        // new theme has drawn, and again as the app is left.
        themeColor = webView.observe(\.themeColor, options: [.new]) { [weak self] _, _ in
            guard let self else { return }
            self.savePageColor?.cancel()
            let save = DispatchWorkItem { [weak self] in self?.keepPageColor() }
            self.savePageColor = save
            DispatchQueue.main.asyncAfter(deadline: .now() + 1, execute: save)
        }
        leaving = NotificationCenter.default.addObserver(forName: UIApplication.willResignActiveNotification, object: nil, queue: .main) { [weak self] _ in
            self?.keepPageColor()
        }
    }

    /// As the app is left: a picture of it for the next start, if the page says that start will look the same.
    private func keepPicture() {
        // A sheet of the shell's own (the block card, the record card) isn't in the web view's picture.
        guard let webView, drawn, presentedViewController == nil else { return LaunchCover.drop() }
        webView.evaluateJavaScript("window.__pwLaunchState ? window.__pwLaunchState() : null") { result, _ in
            if result is String { LaunchCover.keep(webView) } else { LaunchCover.drop() }
        }
    }

    /// Keeps the page's color for the next start, and puts it behind the page now.
    private func keepPageColor() {
        // A page that hasn't loaded has no color of its own yet.
        guard let webView, webView.url != nil, !webView.isLoading else { return }
        webView.evaluateJavaScript("localStorage.getItem('\(Self.themeKey)')") { [weak self] saved, _ in
            guard let webView = self?.webView else { return }
            // On System the page is in the launch screen's two colors, and that color follows the
            // phone's setting by itself: a kept color would be the wrong one after the setting changes.
            let system = (saved as? String)?.contains("\"system\"") ?? true
            PageColor.followsSystem = system
            guard let now = system ? UIColor(named: "LaunchBackground") : webView.underPageBackgroundColor, system || PageColor.keep(now) else { return }
            webView.backgroundColor = now
            webView.scrollView.backgroundColor = now
        }
    }

    /// Where the page keeps the chosen theme (src/theme-options.ts, THEME.key).
    private static let themeKey = "parasol-writer:theme"

    /// The app's theme is System until one is picked: Warm Studio, light or dark with the phone, the
    /// launch screen's two colors, so a start never changes color. A browser starts on Warm Studio
    /// Dark; here the choice is saved as System before the page's first script reads it.
    private func startOnSystemTheme() {
        let script = "try { if (!localStorage.getItem('\(Self.themeKey)')) localStorage.setItem('\(Self.themeKey)', '{\"choice\":\"system\"}') } catch (e) {}"
        webView?.configuration.userContentController.addUserScript(WKUserScript(source: script, injectionTime: .atDocumentStart, forMainFrameOnly: true))
    }
}

/// What the page says about its start (`webkit.messageHandlers.pwLaunch`, src/lib/launch.ts).
final class LaunchMessages: NSObject, WKScriptMessageHandler {
    private let drawn: () -> Void

    /// `drawn` runs when the page says its first screen is on it.
    init(drawn: @escaping () -> Void) {
        self.drawn = drawn
    }

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard let body = message.body as? [String: Any] else { return }
        if body["drawn"] != nil { drawn() }
        if let mark = body["mark"] as? String { LaunchClock.mark("page:" + mark, at: (body["at"] as? Double).map { Date(timeIntervalSince1970: $0 / 1000) }) }
    }
}

/// The page's background as it was last drawn, kept for the next start (WriterViewController).
enum PageColor {
    private static let key = "pageBackground"

    /// Whether the theme is System, as of the last visit. The launch screen's color is the page's then.
    static var followsSystem: Bool {
        get { UserDefaults.standard.bool(forKey: "themeFollowsSystem") }
        set { UserDefaults.standard.set(newValue, forKey: "themeFollowsSystem") }
    }

    static var saved: UIColor? {
        guard !followsSystem, let parts = UserDefaults.standard.array(forKey: key) as? [Double], parts.count == 3 else { return nil }
        return UIColor(red: parts[0], green: parts[1], blue: parts[2], alpha: 1)
    }

    /// Keeps a solid color, and says whether it did: a see-through one is not a page's background.
    @discardableResult
    static func keep(_ color: UIColor) -> Bool {
        var (r, g, b, a): (CGFloat, CGFloat, CGFloat, CGFloat) = (0, 0, 0, 0)
        guard color.getRed(&r, green: &g, blue: &b, alpha: &a), a > 0.99 else { return false }
        UserDefaults.standard.set([Double(r), Double(g), Double(b)], forKey: key)
        return true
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
    /// Choices shown in the keyboard's place (Add block), each with a group and a Lucide icon name.
    let grid: [KeyboardTool]
    let group: String
    let icon: String
    /// The rows of a card the tool opens (More: the block's actions), and a row's second page.
    let card: [KeyboardTool]
    let items: [KeyboardTool]
    let destructive: Bool
    /// A row's swatch: its text color or its background, `#rrggbb`.
    let color: String
    let tint: String

    init?(_ json: [String: Any]) {
        guard let id = json["id"] as? String else { return nil }
        self.id = id
        label = json["label"] as? String ?? id
        pressed = json["pressed"] as? Bool ?? false
        disabled = json["disabled"] as? Bool ?? false
        menu = (json["menu"] as? [[String: Any]] ?? []).compactMap(KeyboardTool.init)
        layer = (json["layer"] as? [[String: Any]] ?? []).compactMap(KeyboardTool.init)
        grid = (json["grid"] as? [[String: Any]] ?? []).compactMap(KeyboardTool.init)
        group = json["group"] as? String ?? ""
        icon = json["icon"] as? String ?? ""
        card = (json["card"] as? [[String: Any]] ?? []).compactMap(KeyboardTool.init)
        items = (json["items"] as? [[String: Any]] ?? []).compactMap(KeyboardTool.init)
        destructive = json["destructive"] as? Bool ?? false
        color = json["color"] as? String ?? ""
        tint = json["tint"] as? String ?? ""
    }

    init(id: String, label: String) {
        self.id = id
        self.label = label
        pressed = false
        disabled = false
        menu = []
        layer = []
        grid = []
        group = ""
        icon = ""
        card = []
        items = []
        destructive = false
        color = ""
        tint = ""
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

    private lazy var bar = KeyboardToolbarView(press: { [weak self] id in
        self?.notifyListeners("tool", data: ["id": id])
    }, grid: { [weak self] tool in
        self?.showGrid(tool)
    }, card: { [weak self] tool in
        self?.showCard(tool)
    })
    private lazy var panel = BlockGridView { [weak self] id in
        self?.showGrid(nil)
        self?.notifyListeners("tool", data: ["id": id])
    }
    private var accessory: IMP?
    private var input: IMP?
    /// Whether the panel of blocks is in the keyboard's place.
    private var gridOpen = false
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

        // The same view's `inputView`: the panel of blocks while it is open, else whatever it was (the keyboard).
        if input == nil {
            let inputSelector = #selector(getter: UIResponder.inputView)
            guard let was = class_getInstanceMethod(content, inputSelector) else { return }
            typealias Getter = @convention(c) (AnyObject, Selector) -> UIView?
            let original = unsafeBitCast(method_getImplementation(was), to: Getter.self)
            let block: @convention(block) (AnyObject) -> UIView? = { [weak self] view in
                if let self, self.gridOpen { return self.panel }
                return original(view, inputSelector)
            }
            let imp = imp_implementationWithBlock(block)
            class_replaceMethod(content, inputSelector, imp, method_getTypeEncoding(was))
            input = imp
        }
    }

    /// Puts the panel of a tool's choices in the keyboard's place, or (nil, or the same tool again) the keyboard back.
    private func showGrid(_ tool: KeyboardTool?) {
        let open = tool != nil && !gridOpen
        gridOpen = open
        if let tool, open { panel.set(tool.grid) }
        bar.gridOpen = open ? tool?.id : nil
        let content = bridge?.webView?.scrollView.subviews.first { NSStringFromClass(type(of: $0)).hasPrefix(["WK", "Content", "View"].joined()) }
        content?.reloadInputViews()
    }

    /// Slides a tool's card up as a sheet (BlockCard.swift). A row pressed closes it and goes to the editor.
    private func showCard(_ tool: KeyboardTool) {
        guard let host = bridge?.viewController, host.presentedViewController == nil else { return }
        let sheet = BlockCardController(title: "Block", items: tool.card) { [weak self, weak host] id in
            host?.dismiss(animated: true)
            self?.notifyListeners("tool", data: ["id": id])
        }
        host.present(sheet, animated: true)
    }

    @objc func update(_ call: CAPPluginCall) {
        let tools = (call.getArray("tools") as? [[String: Any]] ?? []).compactMap(KeyboardTool.init)
        DispatchQueue.main.async {
            self.install()
            self.bar.set(tools)
            call.resolve()
        }
    }

    /// Light or dark for the whole window (the keyboard, the bar, native menus), as the app's theme is, or as the phone is (`system`).
    @objc func setAppearance(_ call: CAPPluginCall) {
        let dark = call.getBool("dark", true)
        // The System theme: nothing is held, so the window, and the page in it, follow the phone's setting.
        let style: UIUserInterfaceStyle = call.getBool("system", false) ? .unspecified : dark ? .dark : .light
        DispatchQueue.main.async {
            self.bridge?.viewController?.view.window?.overrideUserInterfaceStyle = style
            self.bar.overrideUserInterfaceStyle = style
            self.panel.overrideUserInterfaceStyle = style
            call.resolve()
        }
    }

    @objc func hide(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            if self.gridOpen { self.showGrid(nil) }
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
        "delete": "trash", "more": "ellipsis", "image": "photo", "record": "mic", "strong": "bold", "em": "italic", "underline": "underline",
        "strikethrough": "strikethrough", "code": "chevron.left.forwardslash.chevron.right", "link": "link",
        "mention": "at", "indent": "increase.indent", "outdent": "decrease.indent", "up": "arrow.up",
        "down": "arrow.down", "undo": "arrow.uturn.backward", "redo": "arrow.uturn.forward",
    ]

    private let press: (String) -> Void
    private let grid: (KeyboardTool) -> Void
    private let card: (KeyboardTool) -> Void
    /// The tool whose panel is in the keyboard's place: its button shows a keyboard, to go back.
    var gridOpen: String? { didSet { set(tools) } }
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

    init(press: @escaping (String) -> Void, grid: @escaping (KeyboardTool) -> Void, card: @escaping (KeyboardTool) -> Void) {
        self.press = press
        self.grid = grid
        self.card = card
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
                } else if !tool.grid.isEmpty {
                    button.addAction(UIAction { [weak self] _ in
                        guard let self, let now = self.tools.first(where: { $0.id == id }) else { return }
                        self.grid(now)
                    }, for: .touchUpInside)
                } else if !tool.card.isEmpty {
                    button.addAction(UIAction { [weak self] _ in
                        guard let self, let now = self.tools.first(where: { $0.id == id }) else { return }
                        self.card(now)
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
            let symbol = tool.id == gridOpen ? "keyboard" : Self.symbols[tool.id] ?? "questionmark"
            config.image = UIImage(systemName: symbol, withConfiguration: UIImage.SymbolConfiguration(pointSize: 16, weight: .regular))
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

// MARK: - The panel of blocks in the keyboard's place

/// Every block the editor can add, as two columns of chips under their group's name. It takes the
/// keyboard's place (the web view's `inputView`) while Add block is open.
final class BlockGridView: UIInputView, UICollectionViewDataSource, UICollectionViewDelegate {
    /// Lucide icon names (what the editor's blocks carry) as SF Symbols.
    static let symbols: [String: String] = [
        "pilcrow": "paragraphsign", "heading-1": "1.square", "heading-2": "2.square", "heading-3": "3.square",
        "list": "list.bullet", "list-ordered": "list.number", "list-todo": "checklist", "square-check": "checkmark.square",
        "list-collapse": "chevron.right.square", "quote": "text.quote", "square-code": "curlybraces.square",
        "code": "chevron.left.forwardslash.chevron.right", "minus": "minus", "table": "tablecells", "image": "photo",
        "film": "film", "mic": "mic", "square-play": "play.square", "clapperboard": "play.rectangle", "youtube": "play.rectangle",
        "columns-2": "rectangle.split.2x1", "columns-3": "rectangle.split.3x1", "lightbulb": "lightbulb", "info": "info.circle",
        "triangle-alert": "exclamationmark.triangle", "superscript": "textformat.superscript", "at-sign": "at",
        "file-text": "doc.text", "calendar": "calendar", "clock": "clock", "link": "link", "hash": "number",
        "globe": "globe", "mail": "envelope", "lock": "lock", "zap": "bolt", "rocket": "paperplane",
        "rectangle-horizontal": "rectangle", "scissors-line-dashed": "scissors", "circle-help": "questionmark.circle",
        "sigma": "sum", "tag": "tag", "folder": "folder", "search": "magnifyingglass", "files": "doc.on.doc",
    ]

    private let press: (String) -> Void
    private var sections: [(name: String, items: [KeyboardTool])] = []
    private lazy var list: UICollectionView = {
        let item = NSCollectionLayoutItem(layoutSize: .init(widthDimension: .fractionalWidth(0.5), heightDimension: .fractionalHeight(1)))
        let row = NSCollectionLayoutGroup.horizontal(layoutSize: .init(widthDimension: .fractionalWidth(1), heightDimension: .absolute(48)), subitems: [item])
        row.interItemSpacing = .fixed(8)
        let section = NSCollectionLayoutSection(group: row)
        section.interGroupSpacing = 8
        section.contentInsets = .init(top: 4, leading: 12, bottom: 12, trailing: 12)
        section.boundarySupplementaryItems = [.init(layoutSize: .init(widthDimension: .fractionalWidth(1), heightDimension: .absolute(32)), elementKind: UICollectionView.elementKindSectionHeader, alignment: .top)]
        let view = UICollectionView(frame: .zero, collectionViewLayout: UICollectionViewCompositionalLayout(section: section))
        view.backgroundColor = .clear
        view.dataSource = self
        view.delegate = self
        view.register(Chip.self, forCellWithReuseIdentifier: "chip")
        view.register(Heading.self, forSupplementaryViewOfKind: UICollectionView.elementKindSectionHeader, withReuseIdentifier: "heading")
        return view
    }()

    init(press: @escaping (String) -> Void) {
        self.press = press
        super.init(frame: CGRect(x: 0, y: 0, width: 0, height: 320), inputViewStyle: .keyboard)
        allowsSelfSizing = true
        translatesAutoresizingMaskIntoConstraints = false
        heightAnchor.constraint(equalToConstant: 320).isActive = true
        list.translatesAutoresizingMaskIntoConstraints = false
        addSubview(list)
        NSLayoutConstraint.activate([
            list.leadingAnchor.constraint(equalTo: leadingAnchor),
            list.trailingAnchor.constraint(equalTo: trailingAnchor),
            list.topAnchor.constraint(equalTo: topAnchor),
            list.bottomAnchor.constraint(equalTo: safeAreaLayoutGuide.bottomAnchor),
        ])
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) { fatalError("not used") }

    /// Shows these blocks, grouped in the order their groups first appear.
    func set(_ items: [KeyboardTool]) {
        sections = []
        for item in items {
            let name = item.group.isEmpty ? "Blocks" : item.group.prefix(1).uppercased() + item.group.dropFirst()
            if let at = sections.firstIndex(where: { $0.name == name }) { sections[at].items.append(item) } else { sections.append((name, [item])) }
        }
        list.reloadData()
        list.setContentOffset(.zero, animated: false)
    }

    func numberOfSections(in collectionView: UICollectionView) -> Int { sections.count }
    func collectionView(_ collectionView: UICollectionView, numberOfItemsInSection section: Int) -> Int { sections[section].items.count }

    func collectionView(_ collectionView: UICollectionView, cellForItemAt indexPath: IndexPath) -> UICollectionViewCell {
        let cell = collectionView.dequeueReusableCell(withReuseIdentifier: "chip", for: indexPath)
        let item = sections[indexPath.section].items[indexPath.item]
        var content = UIListContentConfiguration.cell()
        content.text = item.label
        content.textProperties.font = .preferredFont(forTextStyle: .callout)
        content.image = UIImage(systemName: Self.symbols[item.icon.replacingOccurrences(of: "lucide:", with: "")] ?? "square.dashed")
        content.imageProperties.tintColor = .secondaryLabel
        content.imageToTextPadding = 10
        cell.contentConfiguration = content
        var background = UIBackgroundConfiguration.clear()
        background.backgroundColor = UIColor.label.withAlphaComponent(0.08)
        background.cornerRadius = 12
        cell.backgroundConfiguration = background
        cell.accessibilityLabel = item.label
        cell.accessibilityTraits = .button
        return cell
    }

    func collectionView(_ collectionView: UICollectionView, viewForSupplementaryElementOfKind kind: String, at indexPath: IndexPath) -> UICollectionReusableView {
        let view = collectionView.dequeueReusableSupplementaryView(ofKind: kind, withReuseIdentifier: "heading", for: indexPath)
        (view as? Heading)?.label.text = sections[indexPath.section].name
        return view
    }

    func collectionView(_ collectionView: UICollectionView, didSelectItemAt indexPath: IndexPath) {
        press(sections[indexPath.section].items[indexPath.item].id)
    }

    private final class Chip: UICollectionViewCell {}

    private final class Heading: UICollectionReusableView {
        let label = UILabel()
        override init(frame: CGRect) {
            super.init(frame: frame)
            label.font = .preferredFont(forTextStyle: .footnote)
            label.textColor = .secondaryLabel
            label.translatesAutoresizingMaskIntoConstraints = false
            addSubview(label)
            NSLayoutConstraint.activate([
                label.leadingAnchor.constraint(equalTo: leadingAnchor, constant: 4),
                label.bottomAnchor.constraint(equalTo: bottomAnchor, constant: -4),
            ])
        }

        @available(*, unavailable)
        required init?(coder: NSCoder) { fatalError("not used") }
    }
}
