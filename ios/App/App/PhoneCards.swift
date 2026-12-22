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
    /// Only read: a fact about the note.
    let fact: Bool
    /// How deep it sits in a tree (a folder's path, a note's headings).
    let level: Int
    /// A second thing to do with it: a button at its end.
    let more: MenuRowAction?
    /// Taken away with a swipe.
    let remove: MenuRowAction?
    /// Asks for a line of text first.
    let ask: MenuRowQuestion?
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
        fact = json["fact"] as? Bool ?? false
        level = json["level"] as? Int ?? 0
        more = (json["more"] as? [String: Any]).map { MenuRowAction(label: $0["label"] as? String ?? "", icon: $0["icon"] as? String ?? "") }
        remove = (json["remove"] as? [String: Any]).map { MenuRowAction(label: $0["label"] as? String ?? "", icon: "trash-2") }
        ask = (json["ask"] as? [String: Any]).map { MenuRowQuestion(title: $0["title"] as? String ?? "", placeholder: $0["placeholder"] as? String ?? "", text: $0["text"] as? String ?? "", button: $0["button"] as? String ?? "OK") }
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

struct MenuRowAction {
    let label: String
    let icon: String
}

struct MenuRowQuestion {
    let title: String
    let placeholder: String
    let text: String
    let button: String
}

/// One of a card's tabs (the side pane's: Headings, Info, History), with its own rows.
struct MenuTab: Identifiable {
    let id: String
    let label: String
    let icon: String
    /// Said when it has no rows.
    let empty: String
    var rows: [MenuRow]

    init?(_ json: [String: Any]) {
        guard let id = json["id"] as? String else { return nil }
        self.id = id
        label = json["label"] as? String ?? id
        icon = json["icon"] as? String ?? ""
        empty = json["empty"] as? String ?? ""
        rows = (json["rows"] as? [[String: Any]] ?? []).compactMap(MenuRow.init)
    }
}

final class MenuCardModel: ObservableObject {
    /// Without tabs, the card's rows; with them, `rows` are the open tab's.
    @Published private var own: [MenuRow]
    @Published var tabs: [MenuTab]
    @Published var tab: String
    init(rows: [MenuRow], tabs: [MenuTab] = [], tab: String = "") {
        own = rows
        self.tabs = tabs
        self.tab = tabs.contains { $0.id == tab } ? tab : tabs.first?.id ?? ""
    }

    var open: MenuTab? { tabs.first { $0.id == tab } }
    var rows: [MenuRow] {
        get { tabs.isEmpty ? own : open?.rows ?? [] }
        set {
            if tabs.isEmpty { own = newValue } else if let at = tabs.firstIndex(where: { $0.id == tab }) { tabs[at].rows = newValue }
        }
    }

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
    let press: (MenuPress) -> Void
    let pick: (MenuPress) -> Void

    var body: some View {
        NavigationStack {
            MenuCardPage(path: [], title: title, model: model, colors: colors, press: press, pick: pick)
        }
        .tint(colors.foreground)
    }
}

/// What was pressed: a row, the second thing it does (`more`), taking it away (`remove`), or the text it asked for.
struct MenuPress {
    let id: String
    var act: String?
    var text: String?
    var sent: [String: Any] {
        var out: [String: Any] = ["id": id]
        if let act { out["act"] = act }
        if let text { out["text"] = text }
        return out
    }
}

private struct MenuCardPage: View {
    let path: [String]
    let title: String
    @ObservedObject var model: MenuCardModel
    let colors: RecordSheetColors
    let press: (MenuPress) -> Void
    let pick: (MenuPress) -> Void
    /// The row that is asking for text, and what is typed so far.
    @State private var asking: MenuRow?
    @State private var typed = ""
    private var tabbed: Bool { path.isEmpty && !model.tabs.isEmpty }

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
        // Each tab's list starts at its top.
        .id(tabbed ? model.tab : "")
        .overlay {
            if tabbed, let open = model.open, open.rows.isEmpty {
                Text(open.empty).foregroundColor(colors.muted).multilineTextAlignment(.center).padding(.horizontal, 32)
            }
        }
        .background(colors.background.ignoresSafeArea())
        .navigationTitle(title)
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            if tabbed { ToolbarItem(placement: .principal) { picker } }
        }
        .alert(asking?.ask?.title ?? "", isPresented: Binding(get: { asking != nil }, set: { if !$0 { asking = nil } }), presenting: asking) { row in
            TextField(row.ask?.placeholder ?? "", text: $typed)
            Button("Cancel", role: .cancel) {}
            Button(row.ask?.button ?? "OK") { press(MenuPress(id: row.id, text: typed)) }
        }
    }

    /// The tabs: their names while there is room for them, else their symbols.
    private var picker: some View {
        Picker("Side pane", selection: $model.tab) {
            ForEach(model.tabs) { tab in
                if model.tabs.count > 4 {
                    Image(systemName: Self.symbols[tab.icon] ?? "puzzlepiece.extension").accessibilityLabel(tab.label).tag(tab.id)
                } else {
                    Text(tab.label).tag(tab.id)
                }
            }
        }
        .pickerStyle(.segmented)
        .frame(width: 300)
        // Clear of the grabber.
        .offset(y: 4)
        .onChange(of: model.tab) { now in press(MenuPress(id: now, act: "tab")) }
    }

    @ViewBuilder private func line(_ row: MenuRow) -> some View {
        if let on = row.on {
            Toggle(isOn: Binding(get: { on }, set: { _ in
                model.flip(row.id)
                press(MenuPress(id: row.id))
            })) { label(row) }
                .tint(.green)
        } else if row.fact {
            label(row).accessibilityElement(children: .combine)
        } else if row.ask != nil {
            Button {
                typed = row.ask?.text ?? ""
                asking = row
            } label: { label(row).contentShape(Rectangle()) }
        } else if !row.items.isEmpty {
            NavigationLink {
                MenuCardPage(path: path + [row.id], title: row.label, model: model, colors: colors, press: press, pick: pick)
            } label: { label(row) }
        } else {
            Group {
                if let more = row.more {
                    // Two buttons in a row each take their own tap only in this style, and only on what they draw: they fill the row.
                    HStack(spacing: 0) {
                        main(row, minHeight: 45)
                        Button { pick(MenuPress(id: row.id, act: "more")) } label: {
                            Image(systemName: Self.symbols[more.icon] ?? "ellipsis").font(.system(size: 15)).foregroundColor(colors.muted).frame(width: 44, height: 45).contentShape(Rectangle())
                        }
                        .accessibilityLabel(more.label)
                    }
                    .buttonStyle(.borderless)
                    .listRowInsets(EdgeInsets(top: 0, leading: 16, bottom: 0, trailing: 4))
                } else {
                    main(row)
                }
            }
            .swipeActions(edge: .trailing) {
                if let remove = row.remove {
                    Button(role: .destructive) { press(MenuPress(id: row.id, act: "remove")) } label: { Label(remove.label, systemImage: "trash") }
                        .tint(.red)
                }
            }
        }
    }

    private func main(_ row: MenuRow, minHeight: CGFloat = 0) -> some View {
        Button { row.stays ? press(MenuPress(id: row.id)) : pick(MenuPress(id: row.id)) } label: { label(row).frame(minHeight: minHeight).contentShape(Rectangle()) }
            .accessibilityAddTraits(row.pressed ? .isSelected : [])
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
        .padding(.leading, CGFloat(row.level) * 20)
        .opacity(row.disabled ? 0.4 : 1)
    }

    /// SF Symbols for the menu's Lucide icons.
    private static let symbols: [String: String] = [
        "text-size": "textformat.size", "text-font": "textformat", "move-horizontal": "arrow.left.and.right",
        "focus": "viewfinder", "feather": "pencil.line", "file-text": "doc.text", "code": "chevron.left.forwardslash.chevron.right",
        "sliders-horizontal": "slider.horizontal.3", "palette": "paintpalette", "image": "photo",
        "timer": "timer", "pause": "pause", "square": "stop", "presentation": "play.rectangle",
        "folder-input": "folder", "folder": "folder", "trash": "trash", "settings": "gearshape", "cloud": "cloud", "corner-up-right": "arrow.turn.up.right", "copy": "doc.on.doc",
        "download": "square.and.arrow.up", "printer": "printer", "database": "tablecells", "list": "list.bullet", "trash-2": "trash",
        "maximize-2": "arrow.up.left.and.arrow.down.right", "captions": "captions.bubble", "text-quote": "text.quote", "link": "link",
        "external-link": "arrow.up.forward.square", "share": "square.and.arrow.up", "copy-plus": "plus.square.on.square", "square-pen": "square.and.pencil", "mic": "mic",
        "bookmark": "bookmark", "bookmark-x": "bookmark.slash", "house": "house", "tag": "tag", "tags": "tag", "circle-chevron-down": "chevron.down.circle", "square-check-big": "checkmark.square", "mail": "envelope", "phone": "phone", "at-sign": "at", "sigma": "sum", "info": "info.circle", "history": "clock.arrow.circlepath",
        "calendar": "calendar", "clock": "clock", "hash": "number", "type": "character", "book-open": "book", "camera": "camera", "plus": "plus",
        "zoom-in": "plus.magnifyingglass", "zoom-out": "minus.magnifyingglass", "pencil": "pencil",
        "between-horizontal-end": "arrow.up.to.line", "between-horizontal-start": "arrow.down.to.line", "repeat-2": "arrow.triangle.2.circlepath",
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
            // Tabs share one height, so the card doesn't jump from one to the next.
            sheet.detents = view.model.tabs.isEmpty ? [fit, .large()] : [.medium(), .large()]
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
    let pluginMethods: [CAPPluginMethod] = [CAPPluginMethod(name: "pick", returnType: CAPPluginReturnPromise), CAPPluginMethod(name: "menu", returnType: CAPPluginReturnPromise), CAPPluginMethod(name: "updateMenu", returnType: CAPPluginReturnPromise), CAPPluginMethod(name: "raiseKeyboard", returnType: CAPPluginReturnPromise), CAPPluginMethod(name: "prepare", returnType: CAPPluginReturnPromise), CAPPluginMethod(name: "tick", returnType: CAPPluginReturnPromise), CAPPluginMethod(name: "copyImage", returnType: CAPPluginReturnPromise), CAPPluginMethod(name: "shareFile", returnType: CAPPluginReturnPromise), CAPPluginMethod(name: "photo", returnType: CAPPluginReturnPromise)]

    /// `{ title, message, rows: [{ id, label, icon, pressed }], colors }`. Resolves to `{ id }`, or `{}` when it was put away.
    @objc func pick(_ call: CAPPluginCall) {
        let rows = (call.getArray("rows") as? [[String: Any]] ?? []).compactMap(KeyboardTool.init)
        let title = call.getString("title") ?? ""
        let message = call.getString("message") ?? ""
        let colors = RecordSheetColors(call.getObject("colors"))
        DispatchQueue.main.async {
            guard let host = self.bridge?.viewController, host.presentedViewController == nil else { return call.resolve([:]) }
            let card = PickCardController(view: PickCardView(title: title, message: message, rows: rows, colors: colors) { [weak host] id in
                host?.dismiss(animated: true)
                call.resolve(["id": id])
            })
            card.onClosed = { call.resolve([:]) }
            host.present(card, animated: true)
        }
    }

    /// `{ colors }`: draws a menu card once behind the page. The first SwiftUI list of a visit takes
    /// iOS a good part of a second to make; after this one, a card comes up at once.
    @objc func prepare(_ call: CAPPluginCall) {
        let colors = RecordSheetColors(call.getObject("colors"))
        DispatchQueue.main.async {
            call.resolve()
            guard let window = self.bridge?.viewController?.view.window else { return }
            let sample: [[String: Any]] = [["id": "a", "label": "A", "icon": "trash", "on": true], ["id": "b", "label": "B", "icon": "list", "value": "B", "group": "b", "items": [["id": "c", "label": "C"]]], ["id": "d", "label": "D", "icon": "trash", "group": "d"]]
            let card = UIHostingController(rootView: MenuCardView(title: "", model: MenuCardModel(rows: sample.compactMap(MenuRow.init)), colors: colors, press: { _ in }, pick: { _ in }))
            card.view.frame = window.bounds
            card.view.isUserInteractionEnabled = false
            card.view.accessibilityElementsHidden = true
            window.insertSubview(card.view, at: 0)
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) { card.view.removeFromSuperview() }
        }
    }

    /// A light tap: a block lifted under a finger.
    @objc func tick(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            UIImpactFeedbackGenerator(style: .medium).impactOccurred()
            call.resolve()
        }
    }

    /// `{ data, x, y, width, height, label }`: a photo on the whole screen, from where it sits in the
    /// page. Its Share is told to the page (`share`), which has the file as it was taken.
    @objc func photo(_ call: CAPPluginCall) {
        guard let data = Data(base64Encoded: call.getString("data") ?? ""), let image = UIImage(data: data) else { return call.reject("Not a picture") }
        let source = CGRect(x: call.getDouble("x") ?? 0, y: call.getDouble("y") ?? 0, width: call.getDouble("width") ?? 0, height: call.getDouble("height") ?? 0)
        let label = call.getString("label") ?? ""
        DispatchQueue.main.async { self.show(image, from: source, label: label, call, tries: 10) }
    }

    private func show(_ image: UIImage, from source: CGRect, label: String, _ call: CAPPluginCall, tries: Int) {
        guard let host = bridge?.viewController else { return call.reject("No window") }
        // Picked on a card (View): that is still on its way down.
        if host.presentedViewController != nil {
            guard tries > 0 else { return call.reject("Something else is open") }
            return DispatchQueue.main.asyncAfter(deadline: .now() + 0.1) { self.show(image, from: source, label: label, call, tries: tries - 1) }
        }
        let viewer = PhotoViewer(image: image, source: host.view.convert(source, from: bridge?.webView), label: label)
        viewer.onShare = { [weak self] in self?.notifyListeners("share", data: [:]) }
        viewer.onClosed = { call.resolve() }
        host.present(viewer, animated: false)
    }

    /// `{ data }`, a picture in base64: on the clipboard.
    @objc func copyImage(_ call: CAPPluginCall) {
        guard let data = Data(base64Encoded: call.getString("data") ?? ""), let image = UIImage(data: data) else { return call.reject("Not a picture") }
        UIPasteboard.general.image = image
        call.resolve()
    }

    /// `{ data, name }`, a file in base64: the system's share sheet.
    @objc func shareFile(_ call: CAPPluginCall) {
        let folder = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString, isDirectory: true)
        let file = folder.appendingPathComponent(URL(fileURLWithPath: call.getString("name") ?? "File").lastPathComponent)
        do {
            guard let data = Data(base64Encoded: call.getString("data") ?? "") else { return call.reject("Not a file") }
            try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
            try data.write(to: file)
        } catch { return call.reject("The file could not be kept", nil, error) }
        DispatchQueue.main.async { self.share(file, in: folder, call, tries: 10) }
    }

    /// The card it was picked on may still be on its way down.
    private func share(_ file: URL, in folder: URL, _ call: CAPPluginCall, tries: Int) {
        guard let page = bridge?.viewController else { return call.reject("No window") }
        // From the photo's viewer, when that is what is open.
        let host = (page.presentedViewController as? PhotoViewer) ?? page
        if host.presentedViewController != nil {
            guard tries > 0 else { return call.reject("Something else is open") }
            return DispatchQueue.main.asyncAfter(deadline: .now() + 0.1) { self.share(file, in: folder, call, tries: tries - 1) }
        }
        let sheet = UIActivityViewController(activityItems: [file], applicationActivities: nil)
        sheet.completionWithItemsHandler = { _, _, _, _ in try? FileManager.default.removeItem(at: folder) }
        // An iPad shows it as a popover, from the middle of the page.
        sheet.popoverPresentationController?.sourceView = host.view
        sheet.popoverPresentationController?.sourceRect = CGRect(x: host.view.bounds.midX, y: host.view.bounds.midY, width: 1, height: 1)
        host.present(sheet, animated: true) { call.resolve() }
    }

    private weak var openMenu: MenuCardModel?

    /// `{ title, rows, colors }`, or `{ title, tabs, tab, colors }` for a card with tabs: a page's
    /// menu. A switch, a row that stays, a tab, or a row's text says so as it is pressed (`press`,
    /// MenuPress). Resolves to the same for a row that puts the card away, or `{}`.
    @objc func menu(_ call: CAPPluginCall) {
        let model = MenuCardModel(rows: Self.rows(call), tabs: Self.tabs(call), tab: call.getString("tab") ?? "")
        let title = call.getString("title") ?? ""
        let colors = RecordSheetColors(call.getObject("colors"))
        DispatchQueue.main.async {
            guard let host = self.bridge?.viewController, host.presentedViewController == nil else { return call.resolve([:]) }
            self.openMenu = model
            let card = MenuCardController(view: MenuCardView(title: title, model: model, colors: colors, press: { [weak self] pressed in
                self?.notifyListeners("press", data: pressed.sent)
            }, pick: { [weak host] pressed in
                host?.dismiss(animated: true)
                call.resolve(pressed.sent)
            }))
            card.onClosed = { call.resolve([:]) }
            host.present(card, animated: true)
        }
    }

    private static func rows(_ call: CAPPluginCall) -> [MenuRow] { (call.getArray("rows") as? [[String: Any]] ?? []).compactMap(MenuRow.init) }
    private static func tabs(_ call: CAPPluginCall) -> [MenuTab] { (call.getArray("tabs") as? [[String: Any]] ?? []).compactMap(MenuTab.init) }

    /// `{ rows }` or `{ tabs }`: the open menu's, after something they show changed.
    @objc func updateMenu(_ call: CAPPluginCall) {
        let (rows, tabs) = (Self.rows(call), Self.tabs(call))
        DispatchQueue.main.async {
            if let menu = self.openMenu {
                if tabs.isEmpty { menu.rows = rows } else { menu.tabs = tabs }
            }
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

    static func glass() -> UIVisualEffectView {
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

// MARK: - The lists' bar

/// Home, Search and New under the lists of notes, as the same glass the search field is, in the same
/// place. Search only looks like a field: it opens the search.
final class PhoneListBarView: UIView {
    init(pressed: @escaping (String) -> Void) {
        super.init(frame: .zero)
        translatesAutoresizingMaskIntoConstraints = false
        let home = Self.button(symbol: "house", label: "Home") { pressed("home") }
        let search = Self.button(symbol: "magnifyingglass", label: "Search", title: "Search") { pressed("search") }
        let new = Self.button(symbol: "square.and.pencil", label: "New") { pressed("new") }
        let row = UIStackView(arrangedSubviews: [home, search, new])
        row.spacing = 8
        row.translatesAutoresizingMaskIntoConstraints = false
        addSubview(row)
        NSLayoutConstraint.activate([
            heightAnchor.constraint(equalToConstant: 48),
            row.leadingAnchor.constraint(equalTo: leadingAnchor),
            row.trailingAnchor.constraint(equalTo: trailingAnchor),
            row.topAnchor.constraint(equalTo: topAnchor),
            row.bottomAnchor.constraint(equalTo: bottomAnchor),
            home.widthAnchor.constraint(equalToConstant: 48),
            new.widthAnchor.constraint(equalToConstant: 48),
        ])
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) { fatalError("not used") }

    private static func button(symbol: String, label: String, title: String? = nil, press: @escaping () -> Void) -> UIView {
        let glass = PhoneSearchBarView.glass()
        var look = UIButton.Configuration.plain()
        look.image = UIImage(systemName: symbol, withConfiguration: UIImage.SymbolConfiguration(pointSize: 17, weight: .medium))
        look.baseForegroundColor = title == nil ? .label : .secondaryLabel
        if let title {
            look.attributedTitle = AttributedString(title, attributes: AttributeContainer([.font: UIFont.preferredFont(forTextStyle: .body)]))
            look.imagePadding = 8
            look.contentInsets = NSDirectionalEdgeInsets(top: 0, leading: 16, bottom: 0, trailing: 12)
        }
        let button = UIButton(configuration: look, primaryAction: UIAction { _ in press() })
        button.contentHorizontalAlignment = title == nil ? .center : .leading
        button.accessibilityLabel = label
        button.translatesAutoresizingMaskIntoConstraints = false
        glass.contentView.addSubview(button)
        NSLayoutConstraint.activate([
            button.leadingAnchor.constraint(equalTo: glass.contentView.leadingAnchor),
            button.trailingAnchor.constraint(equalTo: glass.contentView.trailingAnchor),
            button.topAnchor.constraint(equalTo: glass.contentView.topAnchor),
            button.bottomAnchor.constraint(equalTo: glass.contentView.bottomAnchor),
        ])
        return glass
    }

    /// A touch between the buttons goes to the list under them.
    override func hitTest(_ point: CGPoint, with event: UIEvent?) -> UIView? {
        let hit = super.hitTest(point, with: event)
        return hit === self || hit is UIStackView ? nil : hit
    }
}

@objc(PhoneListBarPlugin)
final class PhoneListBarPlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "PhoneListBarPlugin"
    let jsName = "PhoneListBar"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "show", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "hide", returnType: CAPPluginReturnPromise),
    ]

    private lazy var bar = PhoneListBarView { [weak self] id in
        self?.notifyListeners("press", data: ["id": id])
    }
    private var shown = false

    @objc func show(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            defer { call.resolve() }
            guard !self.shown, let host = self.bridge?.viewController?.view else { return }
            self.shown = true
            if self.bar.superview !== host {
                self.bar.alpha = 0
                host.addSubview(self.bar)
                NSLayoutConstraint.activate([
                    self.bar.leadingAnchor.constraint(equalTo: host.safeAreaLayoutGuide.leadingAnchor, constant: 16),
                    self.bar.trailingAnchor.constraint(equalTo: host.safeAreaLayoutGuide.trailingAnchor, constant: -16),
                    self.bar.bottomAnchor.constraint(equalTo: host.safeAreaLayoutGuide.bottomAnchor, constant: -8),
                ])
                host.layoutIfNeeded()
            }
            self.bar.isUserInteractionEnabled = true
            UIView.animate(withDuration: 0.2, delay: 0, options: [.beginFromCurrentState]) { self.bar.alpha = 1 }
        }
    }

    /// It takes no more taps from here on, and is out of the page once it has faded.
    @objc func hide(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            defer { call.resolve() }
            guard self.shown else { return }
            self.shown = false
            self.bar.isUserInteractionEnabled = false
            UIView.animate(withDuration: 0.12, delay: 0, options: [.beginFromCurrentState]) { self.bar.alpha = 0 } completion: { _ in
                if !self.shown { self.bar.removeFromSuperview() }
            }
        }
    }
}
