/**
 * How the notes list draws a note (View Options), for every folder: the date beside the title or
 * above it, titles on one line or two, and how many lines of the note's opening words show. With a
 * preview the rows are cards, as Evernote's: one height, the title takes what it wraps to, tags take
 * a line when the note has some, and the preview the rest. Placeholders for empty tags can't be in
 * a card (one would always take the preview's line), so Empty Properties needs Preview at None.
 */
import { APP_KEY } from '../../theme-options'

export type ListLook = { dateAbove: boolean; wrapTitles: boolean; preview: 0 | 1 | 2 | 3; empty: boolean }
const KEY = `${APP_KEY}:list-look`
export const LIST_LOOK: ListLook = { dateAbove: true, wrapTitles: true, preview: 2, empty: false }

function load(): ListLook {
	try {
		return { ...LIST_LOOK, ...(JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<ListLook>) }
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
