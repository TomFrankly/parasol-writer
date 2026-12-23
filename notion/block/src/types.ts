/**
 * The two ways the block reaches Notion, kept apart because Notion keeps them apart: rows (names,
 * folders, tags) come through the custom blocks SDK with the viewer's own access, and a note's text
 * through the public API with a token. Each has a stand-in (fake.ts) for running outside Notion.
 */
import type { IconValue } from '@parasolui/ui/icon-value'

/** A tag: its name, and its color in Notion. */
export type Tag = { label: string; hue: string; /** Its page, when tags are pages. */ key?: string }
/** A folder or tag that is a page in Notion. `parent` is there when the database says which folder a folder is in. */
export type Place = { key: string; title: string; emoji?: string; parent?: string | null }

export type NoteRow = {
	id: string
	title: string
	/** The Folder property's option, or the folder's page; null for a note in none. */
	folder: string | null
	/** Other folders' pages it's in. */
	also?: string[]
	tags: Tag[]
	icon: IconValue | null
	/** The cover's address; one Notion keeps for the page is signed, and runs out. */
	cover: string | null
	/** The Writer Settings property's text (note-settings.ts); undefined when the database has none. */
	settings?: string
	/** When the page was made (ISO), or null. */
	created: string | null
	/** When the page last changed (ISO), or null. */
	edited: string | null
}

export type RowsState = { status: 'loading' | 'ready' | 'error'; rows: NoteRow[]; more: boolean; error?: string; /** Every folder and tag, where those are pages. */ folders?: Place[]; tags?: Place[]; /** There are more of them than these. */ morePlaces?: boolean }

export interface Rows {
	/** Follows the database's rows. Returns a function that stops. */
	watch(onchange: (state: RowsState) => void): () => void
	/** Adds a note and answers its page id. */
	create(title: string, folder: string | null): Promise<string>
	rename(id: string, title: string): Promise<void>
	move(id: string, folder: string | null): Promise<void>
	/** Sets the note's tags, by name (by page, when tags are pages). */
	tag(id: string, tags: string[]): Promise<void>
	/** Sets the Writer Settings property's text. */
	setSettings(id: string, json: string): Promise<void>
	/** Shows the note's own page in Notion, beside the block. */
	open(id: string): Promise<void>
	/** There when folders are pages. */
	folderPages?: { make(title: string, parent: string | null): Promise<string>; change(key: string, to: { title?: string; parent?: string | null }): Promise<void>; archive(key: string): Promise<void> }
	/** There when tags are pages. */
	tagPages?: { make(title: string): Promise<string>; change(key: string, to: { title: string }): Promise<void> }
}

/** Where Writer's settings are kept between visits: one row each, a name and its value. */
export type SavedSetting = { id: string; name: string; value: string }
export interface SettingsStore {
	load(): Promise<SavedSetting[]>
	/** Saves a value to its row, or a new one, and answers the row's id. */
	save(name: string, value: string, id: string | null): Promise<string>
}

/** A change to a page's text, as the markdown endpoint takes it. */
export type BodyChange =
	| { type: 'update_content'; update_content: { content_updates: { old_str: string; new_str: string }[] } }
	| { type: 'replace_content'; replace_content: { new_str: string } }

export type Body = { markdown: string; truncated: boolean; warnings: string[] }

export interface Bodies {
	read(id: string): Promise<Body>
	/** Changes the text and answers it as Notion now has it. */
	change(id: string, change: BodyChange): Promise<Body>
	/** An icon, an image file to use as one, or null for none. */
	setIcon(id: string, icon: IconValue | File | null): Promise<void>
	/** An image's address, an image file, or null for none. */
	setCover(id: string, cover: string | File | null): Promise<void>
	trash(id: string, inTrash: boolean): Promise<void>
	/** Sends a file, and answers what a note's text names it by. */
	upload(file: File): Promise<string>
}

/** An answer from the API that isn't the text: its code (`validation_error`, `rate_limited`) and words. */
export class ApiError extends Error {
	constructor(
		readonly code: string,
		message: string,
	) {
		super(message)
	}
}
