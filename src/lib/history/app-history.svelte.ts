/**
 * The app's one undo history: typing and file actions (new, rename, move, trash) in the order
 * they were done, so ⌘Z anywhere undoes the last thing you did, whichever note or folder it was
 * in. It's the kit's CommandStack (`@parasolui/ui/undo`), listed by the Edit History tab.
 *
 * - Typing in a note is one entry per stretch ("Edited Trip"), from its first save until you
 *   do something else (another note, a file action). Inside the stretch ⌘Z is the editor's own,
 *   phrase by phrase; once the editor has nothing left to undo, ⌘Z undoes the entry before it.
 *   An entry whose note is back as it was is dropped.
 * - Undoing an entry checks the disk is as it left it first ("Trip changed since"), so an undo
 *   never overwrites another app's change.
 * - Undo work is async (files) and runs one at a time, in order; a failure says why in a toast.
 *
 * It's a surface of the kit's undo router (`installUndoRouter`), so ⌘Z with focus outside the
 * page (the note list, the sidebar) reaches it.
 */
import { CommandStack, registerUndo, type Done } from '@parasolui/ui/undo'
import type { PageEditorHandle } from '@parasolui/editor'
import type { FileStep, Workspace } from '../workspace/workspace.svelte'
import type { NoteSession, WriteReason } from '../editor/note-session.svelte'
import { splitId } from '../workspace/workspace.svelte'
import { listRevisions, nameSnapshot, readRevision, RevisionClock, saveRevision, type Revision } from './revisions'

/** A text entry: the note's text before the stretch and after it. */
type TextWork = { kind: 'text'; id: string; before: string; after: string; open: boolean }
type FileWork = { kind: 'file'; step: FileStep }
export type Entry = Done & { work: TextWork | FileWork }

export type AppHistoryHost = {
	readonly ws: Workspace
	readonly session: NoteSession | null
	readonly editor: PageEditorHandle | null
	/** A note's open session in any pane (a split shows more than one), with an editor showing it. */
	open?(id: string): { session: NoteSession; editor: PageEditorHandle | null } | null
	/** Says what went wrong (a toast). */
	error(message: string): void
}

const titleOf = (ws: Workspace, id: string) => ws.notes.find((n) => n.id === id)?.title || 'Untitled'

export class AppHistory {
	readonly stack = new CommandStack({ router: false, limit: 200 })
	private readonly reg = registerUndo({
		label: 'Edit History',
		canUndo: () => this.canUndo,
		canRedo: () => this.canRedo,
		undo: () => this.undo(),
		redo: () => this.redo(),
	})
	private chain: Promise<void> = Promise.resolve()
	/** Counts the revisions kept: whatever lists them reads it to list them again. */
	revisionsKept = $state(0)
	private readonly clock = new RevisionClock()

	constructor(private host: AppHistoryHost) {}

	dispose() {
		this.reg.unregister()
		this.stack.dispose()
	}

	/** The editor's own steps, while the open note's typing is the newest entry (or none is), or is newer than it and not saved yet. */
	private get editorUndoes(): boolean {
		const { editor, session } = this.host
		if (!editor || !session || editor.history.depth === 0) return false
		if (session.ahead) return true
		const top = this.top
		return !top || (top.work.kind === 'text' && top.work.id === session.id)
	}
	private get editorRedoes(): boolean {
		const { editor, session } = this.host
		if (!editor || !session || editor.history.depth >= editor.history.steps.length) return false
		const next = this.stack.future.at(-1) as Entry | undefined
		return !next || (next.work.kind === 'text' && next.work.id === session.id)
	}
	private get top() {
		return this.stack.past.at(-1) as Entry | undefined
	}

	get canUndo() {
		return this.editorUndoes || this.stack.canUndo
	}
	get canRedo() {
		return this.editorRedoes || this.stack.canRedo
	}
	/** What ⌘Z will undo, for the menu: "Undo Edited Trip". */
	get undoLabel() {
		return this.editorUndoes ? 'Undo Typing' : this.top ? `Undo ${this.top.label}` : 'Undo'
	}
	get redoLabel() {
		const next = this.stack.future.at(-1)
		return this.editorRedoes ? 'Redo Typing' : next ? `Redo ${next.label}` : 'Redo'
	}

	undo() {
		// What the editor still holds counts too: it's the newest thing done.
		this.host.editor?.flush()
		if (this.editorUndoes) this.host.editor!.history.undo()
		else this.stack.undo()
	}
	redo() {
		if (this.editorRedoes) this.host.editor!.history.redo()
		else this.stack.redo()
	}
	/** Goes back (or forward) to just after an entry; null undoes everything. */
	jumpTo(id: number | null) {
		this.stack.jumpTo(id)
	}

	/** Runs undo work after what's queued; a failure is said, and stops nothing after it. */
	/** A file step, with the open note's saving held while its file may move. */
	private held(work: () => Promise<void>): Promise<void> {
		const s = this.host.session
		return s ? s.hold(work) : work()
	}

	private queue(work: () => Promise<void>) {
		this.chain = this.chain.then(work).catch((e: unknown) => this.host.error((e as Error).message ?? String(e)))
		return this.chain
	}
	/** Resolves when every undo asked for so far has run (tests, a revision restore). */
	settled() {
		return this.chain
	}

	// File actions.

	/** Records a file action already done. Its toast's Undo calls `undoEntry`. */
	file(label: string, step: FileStep): Entry {
		return this.stack.push({
			label,
			undo: () => void this.queue(() => this.held(() => this.host.ws.undoStep(step))),
			redo: () => void this.queue(() => this.held(() => this.host.ws.redoStep(step))),
			work: { kind: 'file', step },
		} as Entry) as Entry
	}
	/** Undo from an entry's toast: only while it's still the newest, else it says why. */
	undoEntry(entry: Entry) {
		if (this.top?.id === entry.id) this.stack.undo()
		else if (this.stack.past.some((d) => d.id === entry.id)) this.host.error('Undo the newer changes first, or use Edit History.')
	}

	// Typing.

	/** NoteSession's `onwrite`: every write of a note's text. */
	written(s: NoteSession, before: string, after: string, why: WriteReason) {
		void this.keepRevision(s, before, why)
		if (why === 'undo' || why === 'redo' || why === 'outside' || before === after) return
		const top = this.top
		if (why === 'edit' && top?.work.kind === 'text' && top.work.open && top.work.id === s.id && !this.stack.future.length) {
			// The same stretch of typing: it ends where the note is now.
			if (after === top.work.before) this.stack.past = this.stack.past.slice(0, -1)
			else top.work.after = after
			return
		}
		const title = titleOf(this.host.ws, s.id)
		const label = why === 'restore' ? `Restored a version of ${title}` : why === 'tags' ? `Changed tags of ${title}` : `Edited ${title}`
		// A restore is an entry of its own: typing after it starts a new one.
		const work: TextWork = { kind: 'text', id: s.id, before, after, open: why === 'edit' }
		this.stack.push({
			label,
			undo: () => void this.queue(() => this.putText(work, work.after, work.before, 'undo')),
			redo: () => void this.queue(() => this.putText(work, work.before, work.after, 'redo')),
			work,
		} as Entry)
	}

	/**
	 * Changes a note's text other than by typing (its tags, from the notes list or Note Info), open
	 * or not, as one entry that undoes.
	 */
	change(id: string, edit: (text: string) => string): Promise<void> {
		return this.queue(async () => {
			const { ws } = this.host
			const { session, editor } = this.openOf(id)
			if (session) {
				editor?.flush()
				await session.save()
				const after = edit(session.text)
				if (after !== session.text) await session.replace(after, 'tags')
				return
			}
			const fs = ws.fsOf(id)
			const { path } = splitId(id)
			const { text: before } = await fs.read(path)
			const after = edit(before)
			if (after === before) return
			const { modified } = await fs.write(path, after)
			ws.noteWritten(id, after, modified)
			const work: TextWork = { kind: 'text', id, before, after, open: false }
			this.stack.push({
				label: `Changed tags of ${titleOf(ws, id)}`,
				undo: () => void this.queue(() => this.putText(work, work.after, work.before, 'undo')),
				redo: () => void this.queue(() => this.putText(work, work.before, work.after, 'redo')),
				work,
			} as Entry)
		})
	}

	/** Ends the stretch of typing (another note opened): the next save starts a new entry. */
	close() {
		const top = this.top
		if (top?.work.kind === 'text') top.work.open = false
	}

	/** The note's session and editor when it's open, in the active pane or another. */
	private openOf(id: string): { session: NoteSession | null; editor: PageEditorHandle | null } {
		const { session, editor } = this.host
		if (session?.id === id) return { session, editor }
		return this.host.open?.(id) ?? { session: null, editor: null }
	}

	/** Puts a note's text from `from` to `to`, if it's still `from` on disk. */
	private async putText(work: TextWork, from: string, to: string, why: 'undo' | 'redo') {
		const { ws } = this.host
		const { session, editor } = this.openOf(work.id)
		if (session) {
			editor?.flush()
			await session.save()
			if (session.text !== from) throw new Error(`${titleOf(ws, work.id)} changed since. Restore an earlier version from Edit History instead.`)
			await session.replace(to, why)
			return
		}
		const fs = ws.fsOf(work.id)
		const { path } = splitId(work.id)
		const now = await fs.read(path).catch((): null => null)
		if (!now) throw new Error(`${titleOf(ws, work.id)} isn’t there any more`)
		if (now.text !== from) throw new Error(`${titleOf(ws, work.id)} changed since. Restore an earlier version from Edit History instead.`)
		const { modified } = await fs.write(path, to)
		ws.noteWritten(work.id, to, modified)
	}

	/** A rename or move: entries follow the note. */
	moved(move: (id: string | null) => string | null) {
		for (const d of [...this.stack.past, ...this.stack.future] as Entry[]) {
			if (d.work.kind !== 'text') continue
			const to = move(d.work.id)
			if (to && to !== d.work.id) {
				this.clock.moved(d.work.id, to)
				d.work.id = to
			}
		}
	}

	// Revisions.

	/** Before a note is overwritten: a revision of what it was, when one is due. */
	private async keepRevision(s: NoteSession, before: string, why: WriteReason) {
		// A restore keeps the note as it was as a snapshot, named for the version put back.
		const label = why === 'restore' ? this.restoring : undefined
		if (why === 'restore') this.restoring = undefined
		if (!before.trim() || why === 'redo') return
		const fs = this.host.ws.fsOf(s.id)
		const { path } = splitId(s.id)
		try {
			const always = why === 'restore' || why === 'undo' || why === 'outside'
			if (!always && !this.clock.due(s.id, (await listRevisions(fs, path))[0]?.at)) return
			this.clock.took(s.id)
			await saveRevision(fs, path, before, Date.now(), label)
			this.revisionsKept++
		} catch {
			// A revision that can't be written never stops a save.
		}
	}

	async revisions(id: string): Promise<Revision[]> {
		return listRevisions(this.host.ws.fsOf(id), splitId(id).path)
	}
	async revisionText(id: string, name: string): Promise<string> {
		return readRevision(this.host.ws.fsOf(id), splitId(id).path, name)
	}
	/** What the next restore's snapshot of the note as it was is named. */
	private restoring: string | undefined
	/**
	 * Puts a revision back as the open note's text: one entry on the history, so ⌘Z takes it back.
	 * The note as it was is kept first, as a snapshot (`label` names it), so nothing since is lost.
	 */
	async restore(name: string, label = 'Before restoring') {
		const { session, editor } = this.host
		if (!session) return
		const text = await this.revisionText(session.id, name)
		editor?.flush()
		await session.save()
		if (text === session.text) return
		this.restoring = label
		await session.replace(text, 'restore')
	}
	/** Keeps the open note as it is now as a snapshot, named `label` ("" for none). */
	async snapshot(label = ''): Promise<Revision | null> {
		const { session, editor } = this.host
		if (!session) return null
		editor?.flush()
		await session.save()
		const r = await saveRevision(this.host.ws.fsOf(session.id), splitId(session.id).path, session.text, Date.now(), label)
		this.clock.took(session.id)
		this.revisionsKept++
		return r
	}
	/** Names (or renames) one of a note's snapshots. */
	async nameSnapshot(id: string, name: string, label: string) {
		await nameSnapshot(this.host.ws.fsOf(id), splitId(id).path, name, label)
		this.revisionsKept++
	}
}
