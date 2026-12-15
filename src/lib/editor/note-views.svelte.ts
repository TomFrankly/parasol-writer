/**
 * The open notes' editors, one for each group of tabs (a pane of a split): each shows its group's
 * open note in an editor of its own, with its own section, word count and editor extensions.
 *
 * A note open in two panes has one NoteSession (one copy of its text, one save), and the two
 * editors follow each other through it (`shared`: the page follows the session's page). A session
 * closes, saving, when no pane shows its note any more.
 */
import { SvelteMap } from 'svelte/reactivity'
import type { Extension, PageEditorHandle, SectionStep, WordCount } from '@parasolui/editor'
import type { NoteSession } from './note-session.svelte'

export class NoteView {
	session = $state<NoteSession | null>(null)
	editor = $state<PageEditorHandle | null>(null)
	/** The heading section shown (the page's heading path bar). */
	section = $state<SectionStep[]>([])
	words = $state<WordCount | null>(null)
	/** The editor's extensions: each editor its own, so one page's state (spell check's typing) isn't another's. */
	readonly extensions: readonly Extension[]

	constructor(
		readonly group: string,
		extensions: readonly Extension[],
	) {
		this.extensions = extensions
	}
}

export type NoteViewsHost = {
	/** A session for the note (not loaded yet), or null when its folder can't be written. */
	make(id: string): NoteSession | null
	/** Each editor's own extensions. */
	extensions(): Extension[]
	/** A session was opened (the edit history ends its stretch of typing). */
	opened(s: NoteSession): void
	error(message: string): void
}

export class NoteViews {
	/** By group id. */
	readonly views = new SvelteMap<string, NoteView>()
	/** The open sessions, by note id. */
	private open = new Map<string, NoteSession>()

	constructor(private host: NoteViewsHost) {}

	get(group: string | undefined): NoteView | undefined {
		return group === undefined ? undefined : this.views.get(group)
	}

	/** Every open session, once each. */
	get sessions(): NoteSession[] {
		return [...this.open.values()]
	}

	/** The open session of a note, if a pane shows it, and an editor showing it (the active pane's first). */
	of(id: string, active?: string): { session: NoteSession; editor: PageEditorHandle | null } | null {
		const session = this.open.get(id)
		if (!session) return null
		const views = [...this.views.values()].filter((v) => v.session === session)
		const v = views.find((x) => x.group === active) ?? views[0]
		return { session, editor: v?.editor ?? null }
	}

	/** More than one pane shows this view's note: their editors follow each other. */
	shared(v: NoteView): boolean {
		if (!v.session) return false
		let n = 0
		for (const x of this.views.values()) if (x.session === v.session) n++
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
		// The page hands over what's still typed in it, then the note it belonged to saves (if no other pane shows it).
		v.editor?.flush()
		v.section = []
		v.words = null
		v.session = null
		if (old) this.release(old)
		if (!id) return
		let s = this.open.get(id)
		if (!s) {
			const made = this.host.make(id)
			if (!made) return
			s = made
			this.open.set(id, s)
			this.host.opened(s)
			void s.load().catch((e: Error) => {
				this.host.error(`Couldn’t open the note: ${e.message}`)
				if (this.open.get(id) === made) this.open.delete(id)
				for (const x of this.views.values()) if (x.session === made) x.session = null
			})
		}
		v.session = s
	}

	/** A session no pane shows any more saves and closes. */
	private release(s: NoteSession) {
		for (const x of this.views.values()) if (x.session === s) return
		if (this.open.get(s.id) === s) this.open.delete(s.id)
		void s.save()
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
	}
}
