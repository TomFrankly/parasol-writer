/**
 * The open notes' editors, one for each group of tabs (a pane of a split): each shows its group's
 * open note in an editor of its own, with its own section, word count and editor extensions.
 *
 * A note open in two panes has one NoteSession (one copy of its text, one save), and the two
 * editors follow each other through it (`shared`: the page follows the session's page). A session
 * closes, saving, when no pane shows its note any more.
 *
 * Opening another note in a pane keeps the one before drawn (`shown`) until the new one has loaded,
 * and its desk picture is decoded (the host's `ready`): the pane then changes over in one frame, so
 * a switch never draws an empty page, or a desk without its picture, in between.
 */
import { SvelteMap } from 'svelte/reactivity'
import type { Extension, PageEditorHandle, SectionStep, WordCount } from '@parasolui/editor'
import { RETRY_AFTER, type NoteSession } from './note-session.svelte'

export class NoteView {
	/** The note this pane has open. */
	session = $state<NoteSession | null>(null)
	/** The note drawn in the pane: `session` once it's ready to draw, the one before until then. */
	shown = $state<NoteSession | null>(null)
	/** The editor of the note drawn. */
	editor = $state<PageEditorHandle | null>(null)
	/** The heading section shown (the page's heading path bar). */
	section = $state<SectionStep[]>([])
	words = $state<WordCount | null>(null)
	/** The editor's extensions: each editor its own, so one page's state (spell check's typing) isn't another's. */
	readonly extensions: readonly Extension[]

	/** Counts the notes opened here: only the latest one's load changes `shown`. */
	turn = 0
	/** Settles once the note opened last is drawn (or given up on). */
	drawn: Promise<void> = Promise.resolve()

	constructor(
		readonly group: string,
		extensions: readonly Extension[],
	) {
		this.extensions = extensions
	}

	/** The editor of the open note, or null while the note before is still drawn. */
	get current(): PageEditorHandle | null {
		return this.shown === this.session ? this.editor : null
	}
}

export type NoteViewsHost = {
	/** A session for the note (not loaded yet), or null when its folder can't be written. */
	make(id: string): NoteSession | null
	/** Each editor's own extensions. */
	extensions(): Extension[]
	/** A session was opened (the edit history ends its stretch of typing). */
	opened(s: NoteSession): void
	/** Resolves when a loaded note can be drawn (its desk picture decoded, or given up on). */
	ready?(s: NoteSession): Promise<void>
	error(message: string): void
	/** Typing that couldn't go into its note (a conflict, a failed save, the note moved away) was kept in a copy at `path`. */
	rescued?(s: NoteSession, path: string): void
}

export class NoteViews {
	/** By group id. */
	readonly views = new SvelteMap<string, NoteView>()
	/** The open sessions, by note id. */
	private open = new Map<string, NoteSession>()
	/** Each session's load. */
	private loads = new WeakMap<NoteSession, Promise<void>>()
	/** Sessions no pane shows, by note id, until their last save is done: opened again meanwhile, they're taken back, never read afresh from a disk that hasn't the typing yet. */
	private closing = new Map<string, NoteSession>()

	constructor(private host: NoteViewsHost) {}

	get(group: string | undefined): NoteView | undefined {
		return group === undefined ? undefined : this.views.get(group)
	}

	/** Every open session, once each. */
	get sessions(): NoteSession[] {
		return [...this.open.values(), ...this.closing.values()]
	}

	/** The open session of a note, if a pane shows it, and an editor showing it (the active pane's first). */
	of(id: string, active?: string): { session: NoteSession; editor: PageEditorHandle | null } | null {
		const session = this.open.get(id)
		if (!session) return null
		const views = [...this.views.values()].filter((v) => v.session === session)
		const v = views.find((x) => x.group === active) ?? views[0]
		return { session, editor: v?.current ?? null }
	}

	/** More than one pane draws this view's note: their editors follow each other. */
	shared(v: NoteView): boolean {
		if (!v.shown) return false
		let n = 0
		for (const x of this.views.values()) if (x.shown === v.shown) n++
		return n > 1
	}

	/** Makes the views match the groups: each shows its group's note (null: none); views of groups that went close. */
	sync(groups: [group: string, note: string | null][]) {
		const keep = new Set(groups.map(([g]) => g))
		for (const [g, v] of this.views)
			if (!keep.has(g)) {
				this.views.delete(g)
				this.show(v, null)
			}
		for (const [g, note] of groups) {
			let v = this.views.get(g)
			if (!v) this.views.set(g, (v = new NoteView(g, this.host.extensions())))
			this.show(v, note)
		}
	}

	private show(v: NoteView, id: string | null) {
		if ((v.session?.id ?? null) === id) return
		const old = v.session
		const turn = ++v.turn
		// The page hands over what's still typed in it, then the note it belonged to saves (if no other pane shows it).
		v.editor?.flush()
		v.session = null
		if (old) this.release(old)
		if (!id) {
			this.draw(v, null)
			return
		}
		let s = this.open.get(id)
		const back = s ? undefined : this.closing.get(id)
		if (back) {
			this.closing.delete(id)
			this.open.set(id, back)
			s = back
		}
		if (!s) {
			const made = this.host.make(id)
			if (!made) {
				this.draw(v, null)
				return
			}
			s = made
			this.open.set(id, s)
			this.host.opened(s)
			const load = made.load()
			this.loads.set(made, load)
			void load.catch((e: Error) => {
				this.host.error(`Couldn’t open the note: ${e.message}`)
				if (this.open.get(id) === made) this.open.delete(id)
				for (const x of this.views.values())
					if (x.session === made) {
						x.session = null
						this.draw(x, null)
					}
			})
		}
		v.session = s
		const session = s
		// The note before stays drawn until this one has loaded and its desk is ready: then they swap in one frame.
		v.drawn = (this.loads.get(session) ?? Promise.resolve())
			.then(() => this.host.ready?.(session))
			.then(
				() => {
					if (v.turn === turn && v.session === session) this.draw(v, session)
				},
				() => {},
			)
	}

	/** The pane draws `s` now: the page's section and word count start again with it. */
	private draw(v: NoteView, s: NoteSession | null) {
		if (v.shown === s) return
		v.section = []
		v.words = null
		v.shown = s
	}

	/** A session no pane shows any more saves and closes. */
	private release(s: NoteSession) {
		for (const x of this.views.values()) if (x.session === s) return
		if (this.open.get(s.id) === s) this.open.delete(s.id)
		this.closing.set(s.id, s)
		void this.close(s)
	}

	/** Saves a released session; typing a save couldn't place goes to a copy beside the note. */
	private async close(s: NoteSession, again = false) {
		let kept = false
		try {
			await s.save()
			// Opened again while saving: it's in use, nothing to rescue.
			if (this.open.get(s.id) === s || !s.dirty) return
			const to = await s.rescue()
			if (to) this.host.rescued?.(s, to)
		} catch (e) {
			// Nowhere to write it: the session stays, its typing with it, so opening the note shows it.
			// Saving is tried again till it works, and the window asks before it closes.
			kept = true
			if (!again) this.host.error(`${s.path} isn’t saved: ${(e as Error).message}. Its text is kept while this window is open, and saving is tried again.`)
			setTimeout(() => this.closing.get(s.id) === s && void this.close(s, true), RETRY_AFTER)
		} finally {
			if (!kept && this.closing.get(s.id) === s) this.closing.delete(s.id)
		}
	}

	/** Settles once every closing note's last save (or its rescue) is done. */
	async closed(): Promise<void> {
		while (this.closing.size) await new Promise((r) => setTimeout(r, 20))
	}

	/** Settles once every pane draws the note it has open (its page in the DOM after the next update). */
	async settled(): Promise<void> {
		await Promise.all([...this.views.values()].map((v) => v.drawn))
	}

	/** Hands every editor's waiting typing to its session. */
	flush() {
		for (const v of this.views.values()) v.editor?.flush()
	}

	/** A rename or move: open sessions take their note's new id. */
	moved(move: (id: string) => string | null) {
		const next = new Map<string, NoteSession>()
		for (const [id, s] of this.open) {
			const to = move(id)
			if (to && to !== id) s.moved(to)
			next.set(s.id, s)
		}
		this.open = next
		const closing = new Map<string, NoteSession>()
		for (const [id, s] of this.closing) {
			const to = move(id)
			if (to && to !== id) s.moved(to)
			closing.set(s.id, s)
		}
		this.closing = closing
	}
}
