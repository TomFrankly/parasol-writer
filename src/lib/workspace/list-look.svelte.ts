/**
 * How the notes list draws its notes (View Options), for every folder: its Layout (List, Gallery
 * or Table, as Notion's), then each layout's own options. List: the date beside the title or
 * above it, titles on one line or two, and how many lines of the note's opening words show. With a
 * preview the rows are cards, as Evernote's: one height, the title takes what it wraps to, tags take
 * a line when the note has some, and the preview the rest. Placeholders for empty tags can't be in
 * a card (one would always take the preview's line), so Empty Properties needs Preview at None.
 */
import { APP_KEY } from '../../theme-options'

export type Layout = 'list' | 'gallery' | 'table'
export type CardSize = 'small' | 'medium' | 'large'
/** The Table's columns a person can hide (Title always shows). */
export type TableColumnId = 'modified' | 'created' | 'tags' | 'folder'
/** Gallery: Notion's Card Size and Card Preview (the note's opening words over its title). */
export type GalleryLook = { size: CardSize; preview: boolean }
/** Table: the columns hidden (Created starts hidden, as Finder's Date Created). */
export type TableLook = { hidden: TableColumnId[] }
/**
 * One look for the whole app. Each layout keeps its options in its own part, so a folder could
 * later keep a ListLook of its own (by scope, as NoteSort keeps sorts) without changing the shape.
 */
export type ListLook = { layout: Layout; dateAbove: boolean; wrapTitles: boolean; preview: 0 | 1 | 2 | 3; empty: boolean; gallery: GalleryLook; table: TableLook }
const KEY = `${APP_KEY}:list-look`
export const LIST_LOOK: ListLook = { layout: 'list', dateAbove: true, wrapTitles: true, preview: 2, empty: false, gallery: { size: 'medium', preview: true }, table: { hidden: ['created'] } }

function load(): ListLook {
	try {
		const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<ListLook>
		return { ...LIST_LOOK, ...saved, gallery: { ...LIST_LOOK.gallery, ...saved.gallery }, table: { ...LIST_LOOK.table, ...saved.table } }
	} catch {
		return { ...LIST_LOOK }
	}
}

export const listLook = $state({ current: load() })

export function setListLook(change: Partial<ListLook>) {
	listLook.current = { ...listLook.current, ...change }
	try {
		localStorage.setItem(KEY, JSON.stringify(listLook.current))
	} catch {
		// Private mode: it lasts the session.
	}
}

/** Shows or hides one of the Table's columns. */
export function showColumn(id: TableColumnId, shown: boolean) {
	const hidden = listLook.current.table.hidden.filter((c) => c !== id)
	setListLook({ table: { ...listLook.current.table, hidden: shown ? hidden : [...hidden, id] } })
}

/** Placeholders show only with no preview (see the top). */
export const showsEmpty = (look: ListLook) => look.empty && look.preview === 0

/** The lines a card's title, preview and tags share: the title's line and the preview's, and room for a second title line and tags. */
export function cardLines(look: ListLook): number {
	return Math.max(1 + look.preview, (look.wrapTitles ? 2 : 1) + 1)
}

/** A row's height (ListPane's rowHeight, one for every row): its padding, the date above, then its lines. */
export function rowHeightOf(look: ListLook, searching = false): string {
	// Searching, a row shows where it matched, on a line of its own even with Preview at None.
	const lines = cardLines(look) + (searching && look.preview === 0 ? 1 : 0)
	const date = look.dateAbove ? ' + var(--parasol-leading-caption) + var(--parasol-space-1)' : ''
	return `calc(var(--parasol-space-5)${date} + ${lines} * var(--parasol-leading-body) + ${lines - 1} * var(--parasol-space-1))`
}

/** What View Options (ViewOptions.svelte) reads and sets. `layout` is null for one it doesn't offer (a board). */
export type LookControl = {
	look: Omit<ListLook, 'layout' | 'table'> & { layout: Layout | null; table: { hidden: string[] } }
	set: (change: Partial<Omit<ListLook, 'table'>>) => void
	/** The Table's columns a person can hide. */
	columns: { id: string; label: string; description?: string }[]
	showColumn: (id: string, shown: boolean) => void
	/** Opens the rest of the list's settings, where it has more. */
	more?: () => void
}
/** A Markdown workspace's: one look for every folder. */
export const appLook: LookControl = {
	get look() {
		return listLook.current
	},
	set: setListLook,
	columns: [
		{ id: 'modified', label: 'Modified' },
		{ id: 'created', label: 'Created' },
		{ id: 'tags', label: 'Tags' },
		{ id: 'folder', label: 'Folder', description: 'In All Notes, Bookmarks and tags' },
	],
	showColumn: (id, shown) => showColumn(id as TableColumnId, shown),
}
