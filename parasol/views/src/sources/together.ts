/**
 * One change to several sources as one undo step: an app action that writes two sources (marking an
 * artwork a favorite writes its row and adds a Journal entry) undoes as a whole, from either view.
 *
 *   transactAll([artworks, journal], `Mark ${name} favorite`, () => {
 *     artworks.write([{ row, field: 'favorite', value: true }])
 *     const id = journal.addRow()
 *     journal.write([{ row: id, field: 'entry', value: `Favorite ${name}` }])
 *   })
 *
 * Each source keeps its own history: the change is one step in each source it touched (a source it
 * didn't touch gets none), and the steps are linked. ⌘Z in either view (or `source.undo()` from
 * code) undoes that source's step and the linked steps in the others; ⇧⌘Z redoes them all. A source
 * that has taken newer steps since keeps its part until those are undone: undo never takes back a
 * later change you didn't ask it to.
 *
 * A source joins through `transact(label, change, link)` and `linkAt` (core/model DataSource);
 * MemorySource (and so persistSource) has both. A source without `transact` takes the change as it
 * comes, unlinked.
 */
import type { DataSource, StepLink } from '../core/model'

class Link implements StepLink {
	#busy = false
	constructor(private sources: DataSource[]) {}
	undone() {
		this.#each('undo')
	}
	redone() {
		this.#each('redo')
	}
	/** Undoes (or redoes) the linked step in each source where it's the next one to go. */
	#each(which: 'undo' | 'redo') {
		// Each source's own undo calls back here: the first call does them all.
		if (this.#busy) return
		this.#busy = true
		try {
			for (const s of this.sources) if (s.linkAt?.(which) === this) s[which]?.()
		} finally {
			this.#busy = false
		}
	}
}

/** Runs `change` as one undo step across `sources` (see the file's comment). */
export function transactAll(sources: DataSource[], label: string, change: () => void): void {
	const unique = [...new Set(sources)]
	const link = new Link(unique)
	const run = unique.reduceRight<() => void>((inner, s) => (s.transact ? () => s.transact!(label, inner, link) : inner), change)
	run()
}

/** A field a view's edit changed (see followWrites). Read its new value with `source.cell(row, field)`. */
export type Written = { row: string; field: string }

export type FollowOptions = {
	/** Only edits to these fields are followed; others go through as usual (typing still merges into one step). */
	fields?: string[]
	/** The other sources `react` writes; their writes join the edit's undo step. */
	also?: DataSource[]
}

/**
 * Runs `react` after every edit to `source`, inside the same undo step, wherever the edit comes
 * from: a cell typed in a table, a checkbox ticked on a board card, a paste, a page's field, the
 * app's own `source.write`. Writes `react` makes, to `source` or to the sources in `also`, undo and
 * redo with the edit, from either view. The follow-on write for a view's own edit:
 *
 *   followWrites(pokedex, (written) => {
 *     for (const { row } of written) if (pokedex.cell(row, 'caught').value === true) {
 *       const id = journal.addRow()
 *       journal.write([{ row: id, field: 'entry', value: `Caught ${nameOf(row)}` }])
 *     }
 *   }, { fields: ['caught'], also: [journal] })
 *
 * `react` sees the edit already written; undo and redo don't call it (they put the steps back).
 * A followed edit is its own step: name `fields` so typing elsewhere still merges as it's typed.
 * If `react` throws, the edit stays, what `react` had written is taken back, and the error goes on.
 * Returns a function that stops following.
 */
export function followWrites(source: DataSource, react: (written: Written[], label: string) => void, options: FollowOptions = {}): () => void {
	const write = source.write
	const writeText = source.writeText
	const watched = options.fields && new Set(options.fields)
	let inside = false
	let stopped = false
	const wrap =
		<E extends Written, R>(original: (edits: E[], label?: string, merge?: string) => R) =>
		(edits: E[], label = 'Edit', merge?: string): R => {
			const hit = edits.filter((e) => !watched || watched.has(e.field))
			// A write from react itself, or one that touches no followed field, goes straight through.
			if (stopped || inside || !hit.length) return original.call(source, edits, label, merge)
			let reacting = false
			// (What a paste couldn't take is said to whoever pasted.)
			let answer!: R
			try {
				transactAll([source, ...(options.also ?? [])], label, () => {
					answer = original.call(source, edits, label)
					inside = reacting = true
					react(hit.map(({ row, field }) => ({ row, field })), label)
					reacting = false
				})
			} catch (error) {
				// The step is taken back with what `react` had done; what the person typed goes in again.
				if (reacting && source.transact) original.call(source, edits, label)
				throw error
			} finally {
				inside = false
			}
			return answer
		}
	const following = (source.write = wrap(write))
	const followingText = writeText && (source.writeText = wrap(writeText))
	return () => {
		// Another may follow after this one: taking its wrapper off would stop it too.
		stopped = true
		if (source.write === following) source.write = write
		if (source.writeText === followingText) source.writeText = writeText
	}
}
