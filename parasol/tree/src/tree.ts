/**
 * The node tree: one tree for an app's pages, folders, docs, databases and views. Plain data and
 * plain TypeScript (no Svelte, no editor): a sidebar, breadcrumbs, an editor's `pages` service and
 * a server can all read the same store.
 *
 *   const tree = new Tree(nodes)
 *   const page = tree.create({ kind: 'page', title: 'Notes' }, { parent: 'home' })
 *   tree.move(page.id, 'archive', { after: null })   // first inside Archive
 *   tree.trash(page.id); tree.restore(page.id)        // back where it was
 *
 * - One parent per node. Siblings sort by `order`, a fractional index (order.ts), so a move or a
 *   reorder writes one node.
 * - Trash is a flag (`trashed`, when). A trashed node's descendants are in the trash with it but
 *   keep their own fields, so restoring the one node brings the whole branch back.
 * - Node records are never changed in place: every change makes a new record, so UIs that compare
 *   by reference see it.
 * - Apps keep their own fields on nodes (`Tree<MyNode>`); the tree carries them untouched.
 * - Loading is the app's choice: every node up front, or only what's read (TreeOptions' `fetch`,
 *   `fetchNode`, `search`). Reads answer from what's loaded and ask the loader for the rest once;
 *   what it adds arrives as a `load` event, so reactive reads re-run.
 *
 *   const tree = new Tree([], {
 *     fetch: (parent, { kinds }) => api.children(parent, kinds),   // a database's views, not its rows
 *     fetchNode: (id) => api.node(id),                              // a breadcrumb, a link
 *     search: (q, { limit }) => api.search(q, limit),               // pages that aren't loaded
 *   })
 */
import { Kinds } from './kinds'
import { isKey, keyBetween, keysBetween, longestRun } from './order'
import type { Loaded, Patch, Place, TreeEvent, TreeNode, TreeOptions } from './types'

export type { Loaded, NodeIcon, Patch, Place, TreeEvent, TreeNode, TreeOptions } from './types'

const TOP = ''
const keyOf = (parent: string | null) => parent ?? TOP
/** The fetched-set key for a parent's children of only some kinds. */
const kidsKey = (parent: string | null, kinds: string[]) => `${keyOf(parent)}\u0000${kinds.join(',')}`
const sorted = <N extends TreeNode>(list: N[]) => list.sort((a, b) => (a.order < b.order ? -1 : a.order > b.order ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
const randomId = () => `n${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`

/**
 * Everything inside a node, depth first, each node once: a sync can bring parents that go in a
 * circle, and a tree can be deeper than the call stack.
 */
function inside<N extends TreeNode>(id: string, kids: (parent: string) => readonly N[]): N[] {
	const out: N[] = []
	const seen = new Set([id])
	const stack = [...kids(id)].reverse()
	for (let n = stack.pop(); n; n = stack.pop()) {
		if (seen.has(n.id)) continue
		seen.add(n.id)
		out.push(n)
		const below = kids(n.id)
		for (let i = below.length - 1; i >= 0; i--) stack.push(below[i])
	}
	return out
}

/**
 * How well a title matches a search: 0 the whole title, 1 its start, 2 anywhere in it, -1 not at
 * all (an empty query matches everything at 1). Case doesn't count.
 */
export function titleMatch(title: string, query: string): number {
	const q = query.trim().toLowerCase()
	const t = title.toLowerCase()
	return !q ? 1 : t === q ? 0 : t.startsWith(q) ? 1 : t.includes(q) ? 2 : -1
}

export type SearchOptions<N extends TreeNode> = {
	/** The most it returns (default 20). */
	limit?: number
	/** Keeps only these (a page search leaves out folders). */
	filter?: (node: N) => boolean
	/** Order among equally good matches: lower first. */
	rank?: (node: N) => number
	/** Includes nodes in the trash. */
	trashed?: boolean
}

export class Tree<N extends TreeNode = TreeNode> {
	readonly kinds: Kinds
	#nodes = new Map<string, N>()
	#kids = new Map<string, N[]>()
	/** Each parent's children's ids (the top level under TOP), kept as nodes come and go, so a parent's children are found without walking every node. */
	#under = new Map<string, Set<string>>()
	#fetched = new Set<string>()
	#asked = new Set<string>()
	/** Above 0 while a loader is being asked: events wait for a microtask, so a read in a reactive UI never writes state. */
	#asking = 0
	/** Goes up on every `load`, so a loader's late answer for a tree since replaced is dropped. */
	#gen = 0
	#listeners = new Set<(e: TreeEvent) => void>()
	#opts: TreeOptions<N>

	constructor(nodes: N[] = [], opts: TreeOptions<N> = {}) {
		this.kinds = opts.kinds ?? new Kinds()
		this.#opts = opts
		this.load(nodes)
	}

	// Reading

	/** A node by id. One the tree doesn't hold is asked of `fetchNode` (once); a loader that answers now makes this return it. */
	get(id: string): N | undefined {
		const n = this.#nodes.get(id)
		if (n || !this.#opts.fetchNode || this.#asked.has(id)) return n
		this.#asked.add(id)
		this.#ask(() => this.#opts.fetchNode!(id), () => this.#asked.delete(id))
		return this.#nodes.get(id)
	}
	/** True when the node is loaded (never asks the loader). */
	has(id: string): boolean {
		return this.#nodes.has(id)
	}
	/** Every loaded node, trashed ones too (for saving). */
	all(): N[] {
		return [...this.#nodes.values()]
	}
	get size() {
		return this.#nodes.size
	}

	/** A node's children in order (the top level for null), without trashed ones unless asked; `listed` keeps only what a sidebar shows. */
	children(parent: string | null, opts: { trashed?: boolean; listed?: boolean } = {}): readonly N[] {
		const kind = parent === null ? null : (this.get(parent)?.kind ?? null)
		this.#fetchKids(parent, opts.listed && kind !== null ? this.kinds.get(kind)?.listed : undefined)
		const all = this.#loadedKids(parent)
		if (opts.trashed && !opts.listed) return all
		return all.filter((n) => (opts.trashed || !n.trashed) && (!opts.listed || this.kinds.listed(kind, n.kind)))
	}
	/** True when the node has children (that a sidebar lists, with `listed`). Before they're loaded, TreeOptions' `hasChildren` may answer. */
	hasChildren(id: string, opts: { listed?: boolean } = {}): boolean {
		const n = this.#nodes.get(id)
		if (n && this.#opts.fetch && this.#opts.hasChildren && !this.#fetched.has(keyOf(id))) {
			const only = opts.listed ? this.kinds.get(n.kind)?.listed : undefined
			if (!only || !this.#fetched.has(kidsKey(id, only))) {
				const hint = this.#opts.hasChildren(n, opts)
				if (hint !== undefined) return hint
			}
		}
		return this.children(id, opts).length > 0
	}
	/** Whether a parent's children have been asked of the loader (always true with no `fetch`). */
	isFetched(parent: string | null): boolean {
		return !this.#opts.fetch || this.#fetched.has(keyOf(parent))
	}

	/**
	 * Nodes whose title has the text, best first: the loaded ones, with what TreeOptions' `search`
	 * finds beyond them (added to the tree, so `get` and `path` know them). A loader that answers
	 * later adds its nodes then, as a `load` event: searching again finds them.
	 */
	search(query: string, opts: SearchOptions<N> = {}): N[] {
		const limit = opts.limit ?? 20
		const found = new Map<string, number>()
		if (this.#opts.search) {
			// What the loader matched on other things than the title (a body's text) comes after the title matches.
			for (const n of this.#ask(() => this.#opts.search!(query, { limit }))) {
				const s = titleMatch(n.title, query)
				found.set(n.id, s >= 0 ? s : 3)
			}
		}
		for (const n of this.#nodes.values()) {
			const s = titleMatch(n.title, query)
			if (s >= 0 && !found.has(n.id)) found.set(n.id, s)
		}
		return [...found]
			.map(([id, s]) => ({ n: this.#nodes.get(id)!, s }))
			.filter(({ n }) => n && (!opts.filter || opts.filter(n)) && (opts.trashed || !this.isTrashed(n.id)))
			.map((x) => ({ ...x, r: opts.rank?.(x.n) ?? 0 }))
			.sort((a, b) => a.s - b.s || a.r - b.r)
			.slice(0, limit)
			.map((x) => x.n)
	}

	/** From the top down to this node, itself last (breadcrumbs). Empty when it isn't in the tree. */
	path(id: string): N[] {
		const out: N[] = []
		const seen = new Set<string>()
		for (let n = this.get(id); n && !seen.has(n.id); n = n.parent === null ? undefined : this.get(n.parent)) {
			seen.add(n.id)
			out.unshift(n)
		}
		return out
	}
	/** Everything inside a node, depth first, trashed ones too (asking the loader for each level). */
	descendants(id: string): N[] {
		return inside(id, (p) => this.children(p, { trashed: true }))
	}
	/** True when the node or anything above it is in the trash. */
	isTrashed(id: string): boolean {
		return this.path(id).some((n) => n.trashed !== undefined)
	}
	/** The trash: each node put there (not what went in with it), latest first. */
	trashed(): N[] {
		return this.all().filter((n) => n.trashed !== undefined).sort((a, b) => b.trashed! - a.trashed!)
	}

	// Changing

	/** Why `id` can't go into `parent`, or null when it can. */
	canMove(id: string, parent: string | null): string | null {
		const n = this.get(id)
		if (!n) return `No node ${id}`
		if (parent !== null) {
			if (!this.get(parent)) return `No node ${parent}`
			if (this.path(parent).some((p) => p.id === id)) return "A node can't go inside itself"
			if (this.isTrashed(parent)) return "Can't move into the trash"
		}
		return this.kinds.refuse(parent === null ? null : this.get(parent)!.kind, n.kind)
	}

	/** Makes a node (its id made up when not given), last among its siblings unless placed. Throws when it can't go there. */
	create(init: Partial<N> & { kind: string }, place: Place & { parent?: string | null } = {}): N {
		const parent = place.parent ?? init.parent ?? null
		const id = init.id ?? (this.#opts.newId ?? randomId)()
		if (this.#nodes.has(id)) throw new Error(`There's already a node ${id}`)
		if (parent !== null && (!this.get(parent) || this.isTrashed(parent))) throw new Error(`No node ${parent} to put it in`)
		const refused = this.kinds.refuse(parent === null ? null : this.get(parent)!.kind, init.kind)
		if (refused) throw new Error(refused)
		const { trashed: _, ...rest } = init
		const node = { title: '', ...rest, id, parent, order: this.#keyFor(parent, place, id) } as N
		this.#set(node)
		this.#emit('create', [id])
		return node
	}

	/** Moves a node into `parent` (null: the top level) at `place`. False, changing nothing, when it can't go there. */
	move(id: string, parent: string | null, place: Place = {}): boolean {
		if (this.canMove(id, parent)) return false
		const n = this.get(id)!
		this.#set({ ...n, parent, order: this.#keyFor(parent, place, id) })
		this.#emit('move', [id])
		return true
	}
	/** Moves a node among its siblings. */
	reorder(id: string, place: Place): boolean {
		return this.has(id) && this.move(id, this.get(id)!.parent, place)
	}

	/**
	 * Puts `ids` inside `parent` in this order (a page's page blocks, as the editor reports them),
	 * changing as few keys as it can. Others already inside keep their keys.
	 */
	arrange(parent: string | null, ids: string[]): string[] {
		const list = ids.filter((id, i) => this.has(id) && ids.indexOf(id) === i && !this.canMove(id, parent))
		const keep = new Set(longestRun(list.map((id) => (this.get(id)!.parent === parent ? this.get(id)!.order : null))).map((i) => list[i]))
		const changed: string[] = []
		for (let i = 0; i < list.length; i++) {
			if (keep.has(list[i])) continue
			const next = list.slice(i + 1).find((id) => keep.has(id))
			this.#set({ ...this.get(list[i])!, parent, order: this.#keyFor(parent, i === 0 ? (next ? { before: next } : {}) : { after: list[i - 1] }, list[i]) })
			changed.push(list[i])
		}
		if (changed.length) this.#emit('move', changed)
		return changed
	}

	rename(id: string, title: string): boolean {
		return this.update(id, { title } as Patch<N>)
	}
	/** Changes a node's own fields (title, icon, cover, body, an app's fields). */
	update(id: string, patch: Patch<N>): boolean {
		const n = this.get(id)
		if (!n) return false
		const { id: _i, parent: _p, order: _o, trashed: _t, ...fields } = patch as Partial<N>
		this.#set({ ...n, ...fields })
		this.#emit('update', [id])
		return true
	}

	/** Puts a node (and so everything inside it) in the trash. */
	trash(id: string): boolean {
		const n = this.get(id)
		if (!n || n.trashed !== undefined) return false
		this.#set({ ...n, trashed: (this.#opts.now ?? Date.now)() })
		this.#emit('trash', [id, ...this.#loadedBelow(id)])
		return true
	}
	/** Takes a node out of the trash, back where it was; to the top level when its parent is gone or trashed. */
	restore(id: string): boolean {
		const n = this.get(id)
		if (!n || n.trashed === undefined) return false
		const { trashed: _, ...back } = n
		const lost = back.parent !== null && (!this.get(back.parent) || this.isTrashed(back.parent))
		const home = lost && !this.kinds.refuse(null, n.kind)
		this.#set((home ? { ...back, parent: null, order: this.#keyFor(null, {}, id) } : back) as N)
		this.#emit('restore', [id, ...this.#loadedBelow(id)])
		return true
	}
	/** Deletes a node and everything inside it for good (what's loaded: the event lists it, and the app deletes the rest where it keeps them). */
	purge(id: string): boolean {
		if (!this.has(id)) return false
		const gone = [id, ...this.#loadedBelow(id)]
		for (const g of gone) this.#drop(g)
		this.#emit('purge', gone)
		return true
	}

	/** Replaces every node (a saved tree, a fresh fetch). Missing or broken order keys are made, in the list's order. */
	load(nodes: N[]) {
		this.#nodes.clear()
		this.#kids.clear()
		this.#under.clear()
		this.#fetched.clear()
		this.#asked.clear()
		this.#gen++
		this.#add(nodes)
		this.#emit('load', nodes.map((n) => n.id))
	}
	/** Adds or replaces nodes as they are, with no rules checked (lazy children, a sync). */
	insert(nodes: N[]) {
		this.#add(nodes)
		this.#emit('load', nodes.map((n) => n.id))
	}

	/**
	 * Takes nodes out as a sync does (they're gone elsewhere), leaving what's inside them as it is:
	 * those keep their parent's id and show nowhere until they're moved or the parent comes back.
	 * Unlike `purge`, nothing below goes with them.
	 */
	remove(ids: string[]) {
		const gone = ids.filter((id) => this.#nodes.has(id))
		if (!gone.length) return
		for (const id of gone) this.#drop(id)
		this.#emit('remove', gone)
	}

	subscribe(fn: (e: TreeEvent) => void): () => void {
		this.#listeners.add(fn)
		return () => void this.#listeners.delete(fn)
	}

	// Inside

	/** Asks the parent's children of the loader, once (once per set of kinds, for a sidebar's read). */
	#fetchKids(parent: string | null, kinds?: string[]) {
		const fetch = this.#opts.fetch
		if (!fetch || this.#fetched.has(keyOf(parent))) return
		const key = kinds ? kidsKey(parent, kinds) : keyOf(parent)
		if (this.#fetched.has(key)) return
		this.#fetched.add(key)
		this.#ask(() => fetch(parent, kinds ? { kinds } : {}), () => this.#fetched.delete(key))
	}
	/** Asks a loader: adds what it answers now (returned) or later. A loader that fails is asked again next time (`retry`). */
	#ask(call: () => Loaded<N>, retry?: () => void): N[] {
		const gen = this.#gen
		this.#asking++
		try {
			const got = call()
			if (Array.isArray(got)) return this.#adopt(got)
			if (got && typeof (got as Promise<unknown>).then === 'function') {
				;(got as Promise<void | readonly N[]>).then(
					(later): void => {
						if (gen === this.#gen && Array.isArray(later)) this.#adopt(later)
					},
					(): void => {
						if (gen === this.#gen) retry?.()
					},
				)
			}
			return []
		} catch (err) {
			retry?.()
			throw err
		} finally {
			this.#asking--
		}
	}
	/** Adds what a loader found, keeping the tree's own copy of any it holds; returns the tree's records. */
	#adopt(nodes: readonly N[]): N[] {
		const fresh = nodes.filter((n) => !this.#nodes.has(n.id))
		if (fresh.length) {
			this.#add(fresh)
			this.#emit('load', fresh.map((n) => n.id))
		}
		return nodes.map((n) => this.#nodes.get(n.id)!)
	}
	/** A parent's loaded children in order, trashed ones too, without asking the loader. */
	#loadedKids(parent: string | null): N[] {
		const key = keyOf(parent)
		let all = this.#kids.get(key)
		if (!all) {
			all = sorted([...(this.#under.get(key) ?? [])].map((id) => this.#nodes.get(id)!))
			this.#kids.set(key, all)
		}
		return all
	}
	/** The ids of everything loaded inside a node. */
	#loadedBelow(id: string): string[] {
		return inside(id, (p) => this.#loadedKids(p)).map((n) => n.id)
	}

	#add(nodes: N[]) {
		for (const n of nodes) this.#set(isKey(n.order) ? n : { ...n, order: keyBetween(this.#lastKey(n.parent, n.id), null) })
	}
	#lastKey(parent: string | null, id: string): string | null {
		let last: string | null = null
		for (const k of this.#under.get(keyOf(parent)) ?? []) {
			const m = this.#nodes.get(k)!
			if (m.id !== id && (last === null || m.order > last)) last = m.order
		}
		return last
	}
	#set(n: N) {
		const old = this.#nodes.get(n.id)
		if (old) {
			this.#kids.delete(keyOf(old.parent))
			this.#under.get(keyOf(old.parent))?.delete(n.id)
		}
		this.#kids.delete(keyOf(n.parent))
		let set = this.#under.get(keyOf(n.parent))
		if (!set) this.#under.set(keyOf(n.parent), (set = new Set()))
		set.add(n.id)
		this.#nodes.set(n.id, n)
	}
	#drop(id: string) {
		const n = this.#nodes.get(id)
		if (!n) return
		this.#kids.delete(keyOf(n.parent))
		this.#under.get(keyOf(n.parent))?.delete(id)
		this.#nodes.delete(id)
	}
	#emit(type: TreeEvent['type'], ids: string[]) {
		const send = () => {
			for (const fn of [...this.#listeners]) fn({ type, ids })
		}
		if (this.#asking > 0) queueMicrotask(send)
		else send()
	}

	/** A key for `id` at `place` among `parent`'s children. Trashed siblings count, so restoring one puts it back between the same neighbours. */
	#keyFor(parent: string | null, place: Place, id: string): string {
		let all = this.children(parent, { trashed: true }).filter((n) => n.id !== id)
		if (new Set(all.map((n) => n.order)).size < all.length) all = this.#rekey(all)
		const at = (sibling: string | null | undefined) => all.findIndex((n) => n.id === sibling)
		let hi: number
		if (place.after !== undefined) hi = place.after === null ? 0 : at(place.after) < 0 ? all.length : at(place.after) + 1
		else if (place.before !== undefined) hi = place.before === null || at(place.before) < 0 ? all.length : at(place.before)
		else if (place.index !== undefined) {
			const live = all.filter((n) => n.trashed === undefined)
			hi = place.index >= live.length ? all.length : at(live[Math.max(0, place.index)].id)
		} else hi = all.length
		return keyBetween(all[hi - 1]?.order ?? null, all[hi]?.order ?? null)
	}
	/** Fresh keys for siblings that share one (a broken import): the only time a change touches more than one node. */
	#rekey(all: N[]): N[] {
		const keys = keysBetween(null, null, all.length)
		const out = all.map((n, i) => ({ ...n, order: keys[i] }))
		for (const n of out) this.#set(n)
		this.#emit('move', out.map((n) => n.id))
		return out
	}
}
