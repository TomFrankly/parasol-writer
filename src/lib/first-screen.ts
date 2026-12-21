/**
 * The first screen's data, kept where a start can read it at once (localStorage), so the app draws
 * its first screen before the workspace's database has opened.
 *
 * A phone's visit starts on the note that was open last. Opening the database and reading the note
 * takes a few hundred milliseconds after the app's code has run; with a copy of the note here, the
 * note's page is drawn from it straight away, read-only (panes/blocks/StartNote.svelte), and the
 * real page takes its place once the database has it (App.svelte).
 *
 * The copy is one way only: it is written from the database's note and read to draw. Nothing here,
 * or drawn from it, writes to the database. A copy that is missing, broken, from another version or
 * too big to keep whole is not an error: the start draws what it can, or waits for the database as
 * it did before.
 *
 * It is kept by screen (`screen`), so another first screen (a home screen's recent notes and
 * counts) gets a shape of its own beside the note's, read and written the same way.
 */

/** A property the page draws, as the kit's data views describe it. */
type Field = { id: string; [more: string]: unknown }

/** The open note: what its page draws, and what tells it from the database's own. */
export type FirstNote = {
	/** The note's tab key (the database's id, a slash, the row's). */
	key: string
	/** The row's id. */
	row: string
	/** The properties the page draws: the title, the icon, the cover. */
	fields: Field[]
	/** Their values. */
	values: Record<string, unknown>
	/** The note's text, as the editor keeps it (its document), or the start of it when `cut`. */
	body: unknown
	/** The whole text didn't fit: `body` is its first blocks. */
	cut?: boolean
	/** A fingerprint of the values and the whole text, to tell whether the database's note is still this one. */
	hash: string
	/** How far down the note was scrolled. */
	top: number
	/** The size in pixels of each picture in the text, in order, where it was known (null where not): their room is kept while they aren't in. */
	pictures?: ([number, number] | null)[]
	/** The list Back goes to, by name. */
	back: string
	bookmarked: boolean
}

/** A phone's Home: its recent notes, the counts on its tiles and the folder captures go to, as they were when the app was left. */
export type FirstHome = {
	recent: { key: string; title: string; line: string; when: string | null; audio: boolean }[]
	counts: { all: number; bookmarks: number; folders: number; tags: number }
	/** The capture folder's name ("To Inbox"). */
	folder: string
}

/** Each first screen's data. */
export type FirstScreen = { screen: 'note'; note: FirstNote } | { screen: 'home'; home: FirstHome }

type Kept = FirstScreen & { v: number; at: number }
const VERSION = 1

/** The most a copy may take in storage, in characters: past it the note's text is cut to its first blocks. */
export const FIRST_SCREEN_CAP = 300_000

/** A short fingerprint of a note's values and text (FNV-1a over their JSON; not for security). */
export function noteHash(values: Record<string, unknown>, body: unknown): string {
	const text = JSON.stringify([values, body ?? null])
	let h = 0x811c9dc5
	for (let i = 0; i < text.length; i++) {
		h ^= text.charCodeAt(i)
		h = Math.imul(h, 0x01000193)
	}
	return `${text.length.toString(36)}-${(h >>> 0).toString(36)}`
}

/** The same thing without pictures kept inline (`data:` addresses, megabytes each): the block stays, with its size, and draws empty. */
function withoutInlineData<T>(value: T): T {
	if (typeof value === 'string') return (value.startsWith('data:') ? '' : value) as T
	if (Array.isArray(value)) return value.map(withoutInlineData) as T
	if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, withoutInlineData(v)])) as T
	return value
}

/**
 * A note as it is kept: a copy (never the database's own objects), without inline pictures, and
 * with its text cut to its first blocks when the whole is over `cap`. The fingerprint is of the
 * note as given, whole.
 */
export function packNote(note: Omit<FirstNote, 'hash' | 'cut'>, cap = FIRST_SCREEN_CAP): FirstNote {
	const hash = noteHash(note.values, note.body)
	const packed: FirstNote = { ...(withoutInlineData(JSON.parse(JSON.stringify({ ...note, body: note.body ?? null }))) as Omit<FirstNote, 'hash' | 'cut'>), hash }
	const size = () => JSON.stringify(packed).length
	if (size() <= cap) return packed
	packed.cut = true
	const doc = packed.body as { content?: unknown[] } | null
	if (!doc || !Array.isArray(doc.content)) return { ...packed, body: null }
	// The first blocks that fit: a screen or two of them is all a start shows.
	const blocks = doc.content
	let room = cap - JSON.stringify({ ...packed, body: { ...doc, content: [] } }).length
	const kept: unknown[] = []
	for (const block of blocks) {
		room -= JSON.stringify(block).length + 1
		if (room < 0) break
		kept.push(block)
	}
	packed.body = { ...doc, content: kept }
	return packed
}

/** Whether the database's note is the one the copy was made from. */
export const sameNote = (copy: FirstNote, values: Record<string, unknown>, body: unknown): boolean => copy.hash === noteHash(values, body)

type Storage = Pick<globalThis.Storage, 'getItem' | 'setItem' | 'removeItem'>
const isNote = (n: unknown): n is FirstNote => {
	const note = n as FirstNote | null
	return !!note && typeof note.key === 'string' && typeof note.row === 'string' && Array.isArray(note.fields) && !!note.values && typeof note.values === 'object' && typeof note.hash === 'string'
}

const isHome = (h: unknown): h is FirstHome => {
	const home = h as FirstHome | null
	return !!home && Array.isArray(home.recent) && home.recent.every((r) => !!r && typeof r.key === 'string' && typeof r.title === 'string' && typeof r.line === 'string') && !!home.counts && ['all', 'bookmarks', 'folders', 'tags'].every((k) => typeof (home.counts as Record<string, unknown>)[k] === 'number') && typeof home.folder === 'string'
}

/** The first screen kept under `key`, or null when there is none that this version can draw. Never throws. */
export function readFirstScreen(storage: Storage | null | undefined, key: string): FirstScreen | null {
	try {
		const kept = JSON.parse(storage?.getItem(key) ?? 'null') as Kept | null
		if (!kept || kept.v !== VERSION) return null
		if (kept.screen === 'note' && isNote(kept.note)) return { screen: 'note', note: { ...kept.note, top: Number(kept.note.top) || 0, pictures: Array.isArray(kept.note.pictures) ? kept.note.pictures.map((p) => (Array.isArray(p) && p[0] > 0 && p[1] > 0 ? [Number(p[0]), Number(p[1])] : null)) : undefined, back: String(kept.note.back ?? ''), bookmarked: !!kept.note.bookmarked } }
		if (kept.screen === 'home' && isHome(kept.home)) return { screen: 'home', home: kept.home }
		return null
	} catch {
		return null
	}
}

/** Keeps the first screen under `key`, or forgets it (null). Says whether it did: storage may be full or off. */
export function writeFirstScreen(storage: Storage | null | undefined, key: string, screen: FirstScreen | null): boolean {
	try {
		if (!storage) return false
		if (screen) storage.setItem(key, JSON.stringify({ v: VERSION, at: Date.now(), ...screen } satisfies Kept))
		else storage.removeItem(key)
		return true
	} catch {
		// Full: nothing kept is better than an old note's copy.
		try {
			storage?.removeItem(key)
		} catch {
			// Storage is off.
		}
		return false
	}
}
