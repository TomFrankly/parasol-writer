import SwiftUI
import UIKit

/// A tool's card as a system sheet: the rows the editor sent (More: the block's own actions), with
/// a second page for a row that has rows of its own (Turn into, Color). A row pressed goes back to
/// the editor by its id; nothing is decided here.
struct BlockCardView: View {
    let title: String
    let items: [KeyboardTool]
    let pick: (String) -> Void

    var body: some View {
        NavigationStack {
            BlockCardPage(items: items, titled: false, pick: pick)
                .navigationTitle(title)
                .navigationBarTitleDisplayMode(.inline)
        }
    }
}

private struct BlockCardPage: View {
    let items: [KeyboardTool]
    /// Whether a group's name is a heading (a second page's: Text color) or only sets rows apart.
    let titled: Bool
    let pick: (String) -> Void

    /// Rows in a run with the same group, in order.
    private var groups: [(name: String, rows: [KeyboardTool])] {
        var out: [(name: String, rows: [KeyboardTool])] = []
        for item in items {
            if let last = out.indices.last, out[last].name == item.group { out[last].rows.append(item) } else { out.append((item.group, [item])) }
        }
        return out
    }

    var body: some View {
        List {
            ForEach(groups, id: \.name) { group in
                Section {
                    ForEach(group.rows, id: \.id) { row in
                        if row.items.isEmpty {
                            Button { pick(row.id) } label: { label(row) }
                                .disabled(row.disabled)
                        } else {
                            NavigationLink {
                                BlockCardPage(items: row.items, titled: true, pick: pick)
                                    .navigationTitle(row.label)
                                    .navigationBarTitleDisplayMode(.inline)
                            } label: { label(row) }
                        }
                    }
                } header: {
                    if titled && !group.name.isEmpty { Text(group.name) }
                }
            }
        }
        .modifier(CompactList())
    }

    private func label(_ row: KeyboardTool) -> some View {
        let ink: Color = row.destructive ? .red : .primary
        return HStack(spacing: 14) {
            if !row.color.isEmpty || !row.tint.isEmpty || (titled && row.icon.isEmpty) {
                // A color's swatch: the letter in that color, or on that background.
                Text("A")
                    .font(.system(size: 15, weight: .semibold))
                    .foregroundColor(RecordSheetColors.color(row.color) ?? .primary)
                    .frame(width: 26, height: 26)
                    .background(RoundedRectangle(cornerRadius: 6, style: .continuous).fill(RecordSheetColors.color(row.tint) ?? .clear))
                    .overlay(RoundedRectangle(cornerRadius: 6, style: .continuous).strokeBorder(Color(uiColor: .separator), lineWidth: row.color.isEmpty && row.tint.isEmpty ? 1 : 0))
            } else if !row.icon.isEmpty {
                Image(systemName: Self.symbols[row.icon.replacingOccurrences(of: "lucide:", with: "")] ?? BlockGridView.symbols[row.icon.replacingOccurrences(of: "lucide:", with: "")] ?? "square.dashed")
                    .font(.system(size: 17))
                    .foregroundColor(row.destructive ? .red : .secondary)
                    .frame(width: 26)
            }
            Text(row.label).foregroundColor(ink)
            Spacer()
            if row.pressed { Image(systemName: "checkmark").font(.system(size: 15, weight: .semibold)).foregroundColor(.accentColor) }
        }
        .contentShape(Rectangle())
    }

    /// SF Symbols for the card's own Lucide icons; a block kind's comes from the block grid's list.
    private static let symbols: [String: String] = [
        "repeat-2": "arrow.triangle.2.circlepath", "palette": "paintpalette", "copy-plus": "plus.square.on.square",
        "between-horizontal-end": "arrow.up.to.line", "between-horizontal-start": "arrow.down.to.line", "trash-2": "trash",
        "pilcrow": "paragraphsign", "heading-1": "1.square", "heading-2": "2.square", "heading-3": "3.square",
        "list": "list.bullet", "list-ordered": "list.number", "list-todo": "checklist", "list-collapse": "chevron.right.square",
        "quote": "text.quote", "square-code": "chevron.left.forwardslash.chevron.right",
    ]
}

/// Less air between the groups and above the first, so a short card shows whole at half height.
private struct CompactList: ViewModifier {
    func body(content: Content) -> some View {
        if #available(iOS 17.0, *) {
            content.listSectionSpacing(.compact).contentMargins(.top, 8, for: .scrollContent)
        } else {
            content
        }
    }
}

final class BlockCardController: UIHostingController<BlockCardView> {
    init(title: String, items: [KeyboardTool], pick: @escaping (String) -> Void) {
        super.init(rootView: BlockCardView(title: title, items: items, pick: pick))
        modalPresentationStyle = .pageSheet
        if let sheet = sheetPresentationController {
            sheet.detents = [.medium(), .large()]
            sheet.prefersGrabberVisible = true
        }
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) { fatalError("init(coder:) is not used") }
}
