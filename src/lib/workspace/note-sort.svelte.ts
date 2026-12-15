/**
 * Each folder's sort, set with the kit's Sort panel (the data views' own): a view model over the
 * notes' Title and Modified, whose sorts are the folder's. A folder's sorts are remembered by its id
 * in this browser; a folder with none of its own lists its notes newest first.
 */
import { MemorySource, ViewModel } from '@parasolui/views'
import { makeView, type Field, type SortRule } from '@parasolui/views/core'
import { APP_KEY } from '../../theme-options'
import type { Note } from './workspace.svelte'

const KEY = `${APP_KEY}:folder-sorts`
export const NEWEST_FIRST: SortRule[] = [{ field: 'modified', dir: 'desc' }]
const FIELDS: Field[] = [
	{ id: 'title', name: 'Title', type: 'text' },
	{ id: 'modified', name: 'Modified', type: 'date' },
]

function load(): Record<string, SortRule[]> {
	try {
		return JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, SortRule[]>
	} catch {
		return {}
	}
}

export class NoteSort {
	readonly vm: ViewModel
	#saved = $state(load())
	#scope: string | null = null

	constructor() {
		const source = new MemorySource(FIELDS, [])
		source.can = { ...source.can, editFields: false }
		// The notes have no order of their own to keep, so the panel offers no "Sort once".
		Object.defineProperty(source, 'reorder', { value: undefined })
		// The view is state, so the panel's edits show (a ViewModel takes the view it is given).
		const view = $state(makeView(source.fields))
		this.vm = new ViewModel(source, view)
	}

	/** Shows `scope`'s sorts in the panel (a folder's id, or a tag's). */
	show(scope: string | null) {
		if (scope === this.#scope) return
		this.#scope = scope
		this.vm.view.sorts = JSON.parse(JSON.stringify((scope && this.#saved[scope]) || NEWEST_FIRST)) as SortRule[]
	}

	/** The panel changed the sorts: remember them for the scope shown. */
	keep() {
		const scope = this.#scope
		if (!scope) return
		const sorts = $state.snapshot(this.vm.view.sorts) as SortRule[]
		const same = JSON.stringify(sorts) === JSON.stringify(NEWEST_FIRST)
		const next = { ...this.#saved }
		if (same) delete next[scope]
		else next[scope] = sorts
		if (JSON.stringify(next) === JSON.stringify(this.#saved)) return
		this.#saved = next
		try {
			localStorage.setItem(KEY, JSON.stringify(next))
		} catch {
			// Storage full or blocked: the sort lasts until the page closes.
		}
	}

	/** Whether the scope shown sorts some other way than newest first. */
	get custom(): boolean {
		return JSON.stringify(this.vm.view.sorts) !== JSON.stringify(NEWEST_FIRST)
	}

	/** `notes` in the order of the sorts shown; later sorts break ties in earlier ones. */
	sort(notes: readonly Note[]): Note[] {
		const rules = this.vm.view.sorts
		if (!rules.length) return [...notes]
		const byTitle = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })
		return [...notes].sort((a, b) => {
			for (const r of rules) {
				const d = r.field === 'title' ? byTitle.compare(a.title, b.title) : r.field === 'modified' ? a.modified - b.modified : 0
				if (d) return r.dir === 'asc' ? d : -d
			}
			return 0
		})
	}
}
