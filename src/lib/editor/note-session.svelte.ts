/**
 * One open note: its file as read (for the Markdown round trip), the page being edited, and
 * saving. A save writes only when the Markdown changed, through the browser's swap-file write
 * (createWritable), and first checks that nobody else changed the file since it was read: if they
 * did, the note isn't overwritten; the person picks.
 *
 * Saves happen a moment after typing stops, when the window loses focus, when another note opens
 * and on ⌘S. A change on disk made by another app shows by itself when the note has no unsaved
 * edits; with unsaved edits, the app asks.
 */
import type { Node, Schema } from 'prosemirror-model'
import { readNote, writeNote, type NoteFile } from '../markdown/note-file'
import type { RootFS } from '../fs/types'
import { splitId } from '../workspace/workspace.svelte'
import type { LineBreaks } from '@parasolui/editor/markdown'
import { lineBreaksFor } from '../markdown/line-breaks'

/** Why a note's text changed: typed here, changed by another app, or put back (undo, a revision). */
export type WriteReason = 'edit' | 'outside' | 'restore' | 'undo' | 'redo' | 'tags'

export type SaveState = 'saved' | 'unsaved' | 'saving' | 'conflict' | 'error'

/** How long after the last change a save starts, ms. */
const SAVE_AFTER = 700
/** How long after a failed save it is tried again by itself, ms. */
export const RETRY_AFTER = 5000

let uids = 0

export class NoteSession {
	/** The note's id and path: they change when the note is renamed or moved while open. */
	id = $state('')
	path = $state('')
	/** Stays the same for this session, whatever the note is renamed to: the editor's key. */
	readonly uid = ++uids
	file = $state.raw<NoteFile | null>(null)
	/** The page as it is now, edits included: for the headings, the word count and the plugins. */
	page = $state.raw<Node | null>(null)
	/** The file's text as last read or written. */
	text = $state('')
	/** The text as last typed in Plain Text Mode, any pane; null when the page (or the file) is newer. */
	private typedText = $state<string | null>(null)
	/** How the note's single line breaks read: each line a paragraph in an Obsidian vault (lib/markdown/line-breaks.ts). */
	lineBreaks: LineBreaks = 'space'
	/** The file's time as last read or written: a different one on disk is someone else's change. */
	modified = 0
	/** Bumped when the page must be read again from `file` (a change from outside, an undo). */
	rev = $state(0)
	state = $state<SaveState>('saved')
	error = $state<string | null>(null)
	/** The text on disk when it changed under unsaved edits. */
	theirs = $state<string | null>(null)

	/** The page waiting to be saved (a rich edit), or the text (a plain one). */
	private pending: { doc: Node } | { text: string } | null = null
	private timer: ReturnType<typeof setTimeout> | null = null
	private saving: Promise<void> | null = null

	constructor(
		id: string,
		private fs: RootFS,
		private schema: Schema,
		/** Told after each write, with the text before and after (the edit history and the index). */
		private onwrite: (s: NoteSession, before: string, after: string, why: WriteReason) => void,
	) {
		this.id = id
		this.path = splitId(id).path
	}

	/** The folder the note is in: its pictures are kept beside it. */
	get files(): RootFS {
		return this.fs
	}

	/** The note was renamed or moved while open. */
	moved(id: string) {
		this.id = id
		this.path = splitId(id).path
	}

	async load() {
		this.lineBreaks = await lineBreaksFor(this.fs, this.path)
		const { text, modified } = await this.fs.read(this.path)
		this.take(text, modified)
	}

	private take(text: string, modified: number) {
		this.text = text
		this.typedText = null
		this.modified = modified
		this.file = readNote(text, this.schema, this.lineBreaks)
		this.page = this.file.doc
		this.theirs = null
		this.state = 'saved'
		this.rev++
	}

	/** A rich edit, handed over by the editor. */
	edited(doc: Node) {
		this.typedText = null
		this.pending = { doc }
		this.page = doc
		this.queue()
	}
	/** A plain-text edit (Plain Text Mode): the file's whole text. */
	typed(text: string) {
		this.typedText = text
		this.pending = { text }
		this.page = readNote(text, this.schema, this.lineBreaks).doc
		this.queue()
	}

	/**
	 * The note's Markdown as it is now, edits not yet saved included: what Plain Text Mode shows in
	 * every pane, so typing in one shows in the others.
	 */
	get markdown(): string {
		if (this.typedText !== null) return this.typedText
		const p = this.pending
		// A rich edit not saved yet (`page` is that edit: read so a change to it counts).
		if (p && 'doc' in p && this.file && this.page === p.doc) return writeNote(this.file, p.doc)
		// A failed save's text: the page shows it, though the file hasn't it.
		if (!p && this.state === 'error' && this.pendingText !== null) return this.pendingText
		return this.text
	}

	private queue() {
		if (this.state !== 'conflict') this.state = 'unsaved'
		if (this.timer) clearTimeout(this.timer)
		this.timer = setTimeout(() => void this.save(), SAVE_AFTER)
	}

	/** Typing not on disk yet: waiting, saving, or held by a conflict or a failed save. */
	get dirty() {
		return !!this.pending || this.pendingText !== null || this.state === 'unsaved' || this.state === 'saving' || this.state === 'conflict'
	}

	/** Typing the edit history hasn't been told of: a stretch joins it as it is saved. False once an undo has taken the text back to the file's. */
	get ahead(): boolean {
		return this.pending ? this.markdown !== this.text : this.state === 'saving' || this.state === 'error'
	}

	/** The newest text not on disk: what was typed last, else what a conflict or failed save held. */
	unsaved(): string | null {
		const p = this.pending
		if (p) return 'text' in p ? p.text : this.file ? writeNote(this.file, p.doc) : null
		return this.pendingText
	}

	/**
	 * An editor made for an older version of the page (before a reload from disk) handed over its
	 * typing as it closed: it isn't laid over the newer text, it's held as a conflict to pick from.
	 */
	late(doc: Node) {
		if (!this.file) return
		const mine = writeNote(this.file, doc)
		if (mine === this.text) return
		this.theirs = this.text
		this.pendingText = mine
		this.state = 'conflict'
	}

	/**
	 * Unsaved typing that can't go into the note (it moved, or the session closes in a conflict or
	 * after a failed save) is written to a copy beside it, "<name> (unsaved changes).md", so it's
	 * never lost. Resolves to the copy's path, or null when there was nothing to keep.
	 */
	async rescue(): Promise<string | null> {
		const text = this.unsaved()
		if (text === null || text === this.text) return null
		const dot = this.path.lastIndexOf('.')
		const stem = dot > this.path.lastIndexOf('/') ? this.path.slice(0, dot) : this.path
		const ext = dot > this.path.lastIndexOf('/') ? this.path.slice(dot) : '.md'
		for (let n = 1; n < 1000; n++) {
			const to = `${stem} (unsaved changes${n > 1 ? ` ${n}` : ''})${ext}`
			if (await this.fs.stat(to).catch((): null => null)) continue
			await this.fs.write(to, text)
			this.pending = null
			this.pendingText = null
			return to
		}
		return null
	}

	/** True while `hold` runs: saved just before, and saving waits for it. */
	held = false

	/**
	 * Runs a change to the note's file (a rename, a move) with saving held: what's typed is saved
	 * first, and no save starts until it's done, so none writes to a path that's moving.
	 */
	async hold<T>(fn: () => Promise<T>): Promise<T> {
		await this.save()
		while (this.saving) await this.saving
		let done = (): void => {}
		this.saving = new Promise<void>((r) => (done = r))
		this.held = true
		try {
			return await fn()
		} finally {
			this.held = false
			this.saving = null
			done()
			if (this.pending) this.queue()
		}
	}

	/** Saves now what's waiting. Resolves once it's on disk (or failed). */
	async save(): Promise<void> {
		if (this.timer) clearTimeout(this.timer)
		this.timer = null
		while (this.saving) await this.saving
		// A failed save goes again, with what it held.
		if (!this.pending && this.state === 'error' && this.pendingText !== null) this.pending = { text: this.pendingText }
		if (!this.pending || this.state === 'conflict' || !this.file) {
			if (!this.pending && this.state === 'unsaved') this.state = 'saved'
			return
		}
		const p = this.pending
		const next = 'doc' in p ? writeNote(this.file, p.doc) : p.text
		this.pending = null
		if (next === this.text) {
			this.pendingText = null
			this.state = 'saved'
			return
		}
		this.saving = this.write(next)
		try {
			await this.saving
		} finally {
			this.saving = null
		}
	}

	private async write(next: string) {
		// A failed save tried again says so only if it works.
		if (this.state !== 'error') this.state = 'saving'
		try {
			const disk = await this.fs.stat(this.path)
			// The file went (trashed or moved while this save waited): writing would bring it back
			// where it was. The text is kept here, and the note says so.
			if (!disk && this.modified > 0) {
				this.pendingText = next
				this.error = 'This note was moved or moved to the Trash, so this change wasn’t saved'
				this.failed()
				return
			}
			if (disk && disk.modified !== this.modified) {
				const { text } = await this.fs.read(this.path)
				if (text !== this.text) {
					this.theirs = text
					this.pendingText = next
					this.state = 'conflict'
					return
				}
			}
			const before = this.text
			const { modified } = await this.fs.write(this.path, next)
			this.text = next
			this.modified = modified
			this.file = readNote(next, this.schema, this.lineBreaks)
			this.error = null
			this.pendingText = null
			this.state = this.pending ? 'unsaved' : 'saved'
			this.onwrite(this, before, next, 'edit')
		} catch (e) {
			this.error = (e as Error).message ?? String(e)
			this.pendingText = next
			this.failed()
		}
	}
	/** A save that failed is tried again in a while, whether or not anything more is typed. */
	private failed() {
		this.state = 'error'
		if (!this.timer) this.timer = setTimeout(() => void this.save(), RETRY_AFTER)
	}
	/** What was to be saved when a conflict or an error stopped it. */
	private pendingText: string | null = null

	/** Tries a failed save again. */
	retry() {
		const text = this.unsaved()
		if (text === null) return
		this.pending = { text }
		this.pendingText = null
		this.state = 'unsaved'
		void this.save()
	}

	/** Looks at the disk: a change made elsewhere comes in, or is held for the person to pick. */
	async check(): Promise<'same' | 'reloaded' | 'conflict' | 'gone'> {
		if (this.saving || this.state === 'saving') return 'same'
		// A conflict waits for the person's pick: nothing on disk is taken in meanwhile.
		if (this.state === 'conflict') return 'conflict'
		const disk = await this.fs.stat(this.path).catch((): null => null)
		if (!disk) return 'gone'
		if (disk.modified === this.modified) return 'same'
		const { text, modified } = await this.fs.read(this.path)
		if (text === this.text) {
			this.modified = modified
			return 'same'
		}
		if (this.dirty) {
			this.theirs = text
			this.state = 'conflict'
			return 'conflict'
		}
		const before = this.text
		this.take(text, modified)
		this.onwrite(this, before, text, 'outside')
		return 'reloaded'
	}

	/** `check`, once a held change (a rename, a move) is done: the file it wrote comes in. */
	async checkAfterHold() {
		while (this.saving) await this.saving
		return this.check()
	}

	/** In a conflict: their version wins, this note's unsaved edits go. */
	async useTheirs() {
		if (this.timer) clearTimeout(this.timer)
		this.timer = null
		this.pending = null
		this.pendingText = null
		await this.load()
	}
	/** In a conflict: this note's version is written over theirs. */
	async keepMine() {
		// Typing since the conflict is newer than what it held.
		const mine = this.unsaved() ?? this.text
		const st = await this.fs.stat(this.path)
		this.modified = st?.modified ?? 0
		this.text = this.theirs ?? this.text
		this.theirs = null
		this.state = 'unsaved'
		this.pending = { text: mine }
		this.pendingText = null
		await this.save()
	}

	/** Puts the file back to `text` (an undo, a revision restored): written, and the page read again. */
	async replace(text: string, why: WriteReason = 'restore') {
		this.pending = null
		if (this.timer) clearTimeout(this.timer)
		while (this.saving) await this.saving
		// The same checks as a save: never bring back a note that went, or write over another app's change.
		const disk = await this.fs.stat(this.path).catch((): null => null)
		if (!disk && this.modified > 0) {
			this.pendingText = text
			this.error = 'This note was moved or moved to the Trash, so this change wasn’t saved'
			this.state = 'error'
			return
		}
		if (disk && disk.modified !== this.modified) {
			const theirs = (await this.fs.read(this.path)).text
			if (theirs !== this.text) {
				this.theirs = theirs
				this.pendingText = text
				this.state = 'conflict'
				return
			}
		}
		const before = this.text
		const { modified } = await this.fs.write(this.path, text)
		const page = this.page
		this.take(text, modified)
		// Only the front matter changed (its tags): the page as shown stays, caret and undo with it.
		if (page && this.file?.doc.eq(page)) {
			this.page = page
			this.rev--
		}
		this.onwrite(this, before, text, why)
	}
}
