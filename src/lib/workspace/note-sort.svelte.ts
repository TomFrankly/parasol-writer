/**
 * Each folder's sort, set with the kit's Sort panel (the data views' own): a view model over the
 * notes' Title, Modified and Created, whose sorts are the folder's. A folder's sorts are remembered by its id
 * in this browser; a folder with none of its own lists its notes newest first (Bookmarks: in the
 * order they were dragged). No sorts at all is Manual, as in Notion: the notes stay where they were
 * dragged (`place`), each folder's order kept by note id; a note not placed yet comes first.
 */
import { MemorySource, ViewModel } from '@parasolui/views'
import { makeView, type Field, type SortRule } from '@parasolui/views/core'
import { APP_KEY } from '../../theme-options'
import type { Note } from './workspace.svelte'

const KEY = `${APP_KEY}:folder-sorts`
const ORDERS = `${APP_KEY}:folder-orders`
export const NEWEST_FIRST: SortRule[] = [{ field: 'modified', dir: 'desc' }]
const FIELDS: Field[] = [
	{ id: 'title', name: 'Title', type: 'text' },
	{ id: 'modified', name: 'Modified', type: 'date' },
	{ id: 'created', name: 'Created', type: 'date' },
]

function load<T>(key: string): Record<string, T> {
	try {
		const v: unknown = JSON.parse(localStorage.getItem(key) ?? '{}')
		return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, T>) : {}
	} catch {
		return {}
	}
}
function save(key: string, value: object) {
	try {
		localStorage.setItem(key, JSON.stringify(value))
	} catch {
		// Storage full or blocked: it lasts until the page closes.
	}
}
/** Each scope's Manual order, by note id: one store for every list, so a rename (`movedInOrders`) reaches them all. */
const orders = $state({ current: load<string[]>(ORDERS) })

/** A note renamed or moved keeps its place in every Manual order (`move` gives its new id, or null when unchanged). */
export function movedInOrders(move: (id: string) => string | null) {
	let changed = false
	const next: Record<string, string[]> = {}
	for (const [scope, ids] of Object.entries(orders.current)) {
		// A renamed folder keeps its order too (a folder's order is kept under its id).
		const key = move(scope) ?? scope
		if (key !== scope) changed = true
		next[key] = ids.map((id) => {
			const to = move(id) ?? id
			if (to !== id) changed = true
			return to
		})
	}
	if (!changed) return
	orders.current = next
	save(ORDERS, next)
}

/** A scope's sorts when it has none of its own: Bookmarks are Manual (their dragged order), the rest newest first. */
const defaultsOf = (scope: string | null): SortRule[] => (scope === 'bookmarks' ? [] : NEWEST_FIRST)

export class NoteSort {
	readonly vm: ViewModel
	#saved = $state(load<SortRule[]>(KEY))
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
		this.vm.view.sorts = JSON.parse(JSON.stringify((scope && this.#saved[scope]) || defaultsOf(scope))) as SortRule[]
	}

	/** The panel changed the sorts: remember them for the scope shown. */
	keep() {
		const scope = this.#scope
		if (!scope) return
		const sorts = $state.snapshot(this.vm.view.sorts) as SortRule[]
		const same = JSON.stringify(sorts) === JSON.stringify(defaultsOf(scope))
		const next = { ...this.#saved }
		if (same) delete next[scope]
		else next[scope] = sorts
		if (JSON.stringify(next) === JSON.stringify(this.#saved)) return
		this.#saved = next
		save(KEY, next)
	}

	/** Whether the scope shown is Manual (no sorts): its notes stay where they're dragged. */
	get manual(): boolean {
		return !this.vm.view.sorts.length
	}

	/**
	 * Puts the notes shown in this order (a drag in the list): the scope becomes Manual if it was
	 * sorted, starting from the order it showed.
	 */
	place(ids: string[]) {
		const scope = this.#scope
		if (!scope) return
		if (!this.manual) this.vm.view.sorts = []
		orders.current = { ...orders.current, [scope]: ids }
		save(ORDERS, orders.current)
	}

	/** Whether the scope shown sorts some other way than its default. */
	get custom(): boolean {
		return JSON.stringify(this.vm.view.sorts) !== JSON.stringify(defaultsOf(this.#scope))
	}

	/** `notes` in the order of the sorts shown; later sorts break ties in earlier ones. */
	sort(notes: readonly Note[]): Note[] {
		const rules = this.vm.view.sorts
		if (!rules.length) {
			// Manual: where they were dragged; notes not placed yet first, newest first.
			const order = new Map((this.#scope ? (orders.current[this.#scope] ?? []) : []).map((id, i) => [id, i]))
			const rank = (n: Note) => order.get(n.id) ?? -1
			return [...notes].sort((a, b) => rank(a) - rank(b) || (rank(a) === -1 ? b.modified - a.modified : 0))
		}
		const byTitle = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })
		return [...notes].sort((a, b) => {
			for (const r of rules) {
				const d = r.field === 'title' ? byTitle.compare(a.title, b.title) : r.field === 'modified' ? a.modified - b.modified : r.field === 'created' ? a.created - b.created : 0
				if (d) return r.dir === 'asc' ? d : -d
			}
			return 0
		})
	}
}
