/**
 * What the toolbar's ⋯ menu lists: only what the app turned on (`ViewMore`), in groups that a separator divides. With no groups the toolbar draws no ⋯ button.
 */
import type { IconName } from '@parasolui/ui/icon'
import type { ViewConfig } from '../core/view'

/** One of the app's own items in the ⋯ menu. `keys` is its shortcut, shown at the row's end. */
export type ViewMenuItem = { id: string; label: string; icon?: IconName; keys?: string; disabled?: boolean; run: () => void }

/** What the app puts in the toolbar's ⋯ menu (ViewHost's `exportCSV`, `importCSV` and `menu`). */
export type ViewMore = {
	/** Export as CSV, with its Safe for spreadsheets switch. Never offered on a paged source, which holds only some of its rows. */
	exportCSV?: boolean
	/** Import CSV…, offered only while the source can add and edit rows. */
	importCSV?: boolean
	/** Trash, to restore deleted rows, offered only when the source keeps them (DataSource.trashed). */
	trash?: boolean
	/** The app's own items, under the kit's. */
	menu?: ((view: ViewConfig) => ViewMenuItem[]) | null
}

export type MoreItem = { kind: 'undo' } | { kind: 'redo' } | { kind: 'trash' } | { kind: 'export-csv' } | { kind: 'import-csv' } | { kind: 'app'; item: ViewMenuItem }

export function moreGroups(o: {
	more: ViewMore
	view: ViewConfig
	/** The source pages in from a server. */
	paged: boolean
	/** The source can add rows and edit them. */
	canImport: boolean
	/** The source can be edited, so Undo and Redo mean something. */
	canEdit: boolean
	/** A phone, with no keyboard for ⌘Z: Undo and Redo lead the menu. */
	phone: boolean
	/** The source keeps deleted rows (DataSource.trashed): Trash, to restore them. */
	trash?: boolean
}): MoreItem[][] {
	const undo: MoreItem[] = o.phone && o.canEdit ? [{ kind: 'undo' }, { kind: 'redo' }] : []
	const csv: MoreItem[] = []
	if (o.more.exportCSV && !o.paged) csv.push({ kind: 'export-csv' })
	if (o.more.importCSV && o.canImport) csv.push({ kind: 'import-csv' })
	const own: MoreItem[] = (o.more.menu?.(o.view) ?? []).map((item) => ({ kind: 'app', item }))
	const trash: MoreItem[] = o.more.trash && o.trash && o.canEdit ? [{ kind: 'trash' }] : []
	return [undo, csv, trash, own].filter((g) => g.length > 0)
}
