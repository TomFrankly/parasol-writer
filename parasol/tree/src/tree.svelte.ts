/**
 * The tree for Svelte UIs: the same Tree, with reads that re-run when what they read changes.
 *
 *   const tree = new ReactiveTree(nodes)
 *   {#each tree.children(null) as page (page.id)} … {/each}
 *
 * Reads are fine-grained, so a big tree (a sidebar of thousands of pages) redraws only what a
 * change touches: `children(p)` and `hasChildren(p)` re-run when a node comes into or leaves `p`
 * or one of its children changes; `get(id)` and `has(id)` when that node changes; `path(id)` when
 * a node on the way up changes. `all`, `search`, `trashed` and `version` re-run on every change,
 * and `load` (every node replaced) re-runs everything. Node records are new objects after each
 * change, so a `$derived(tree.get(id))` sees renames.
 */
import { Tree, type SearchOptions, type TreeNode, type TreeOptions } from './tree'

const TOP = '\u0000top'

/**
 * One version signal per key, made when the key first shows up in the tree (outside any reaction:
 * state made inside a derived isn't tracked by it). A SvelteMap won't do: its missing keys share
 * one signal, so each new key would wake every reader.
 */
class Signal {
	v = $state(0)
}
class Signals {
	#map = new Map<string, Signal>()
	/** Reads the key's signal; false when it has none yet (the caller depends on something wider). */
	read(key: string): boolean {
		const s = this.#map.get(key)
		if (s) void s.v
		return !!s
	}
	make(key: string) {
		if (!this.#map.has(key)) this.#map.set(key, new Signal())
	}
	bump(key: string) {
		const s = this.#map.get(key)
		if (s) s.v++
	}
}
const keyOf = (parent: string | null) => parent ?? TOP

export class ReactiveTree<N extends TreeNode = TreeNode> extends Tree<N> {
	#version = $state(0)
	/** Bumped by `load`: every read depends on it. */
	#epoch = $state(0)
	/** A parent's children's version, by parent (TOP for the top level). */
	#kids = new Signals()
	/** A node's version, by id. */
	#node = new Signals()
	/** Where each node was at the last change, so a move bumps the parent it left. */
	#at = new Map<string, string>()
	/** Set once the constructor is done (Tree's constructor calls `load` before this class's fields exist). */
	protected live = false

	constructor(nodes: N[] = [], opts: TreeOptions<N> = {}) {
		super(nodes, opts)
		this.live = true
		this.#remember()
		this.subscribe((e) => {
			for (const id of e.ids) this.#make(id)
			this.#version++
			for (const id of e.ids) {
				const was = this.#at.get(id)
				const n = super.has(id) ? super.get(id) : undefined
				const now = n ? keyOf(n.parent) : undefined
				if (was !== undefined) this.#kids.bump(was)
				if (now !== undefined && now !== was) this.#kids.bump(now)
				if (now === undefined) this.#at.delete(id)
				else this.#at.set(id, now)
				this.#node.bump(id)
			}
		})
	}

	override load(nodes: N[]) {
		super.load(nodes)
		if (!this.live) return
		this.#remember()
		this.#epoch++
	}
	#remember() {
		this.#at.clear()
		this.#kids.make(TOP)
		for (const n of super.all()) {
			this.#at.set(n.id, keyOf(n.parent))
			this.#make(n.id)
		}
	}
	/** A node's signals, and its parent's. */
	#make(id: string) {
		this.#node.make(id)
		this.#kids.make(id)
		const n = super.has(id) ? super.get(id) : undefined
		if (n) this.#kids.make(keyOf(n.parent))
	}
	#readKids(parent: string | null) {
		void this.#epoch
		if (!this.#kids.read(keyOf(parent))) void this.#version
	}
	#readNode(id: string) {
		void this.#epoch
		if (!this.#node.read(id)) void this.#version
	}

	/** Goes up by one on every change: read it to depend on the whole tree. */
	get version() {
		void this.#epoch
		return this.#version
	}

	override get(id: string): N | undefined {
		if (this.live) this.#readNode(id)
		return super.get(id)
	}
	override has(id: string): boolean {
		if (this.live) this.#readNode(id)
		return super.has(id)
	}
	override all(): N[] {
		if (this.live) void this.version
		return super.all()
	}
	override children(parent: string | null, opts?: { trashed?: boolean; listed?: boolean }): readonly N[] {
		if (this.live) this.#readKids(parent)
		return super.children(parent, opts)
	}
	override hasChildren(id: string, opts?: { listed?: boolean }): boolean {
		if (this.live) this.#readKids(id)
		return super.hasChildren(id, opts)
	}
	override isFetched(parent: string | null): boolean {
		if (this.live) this.#readKids(parent)
		return super.isFetched(parent)
	}
	override search(query: string, opts?: SearchOptions<N>): N[] {
		void this.version
		return super.search(query, opts)
	}
	override path(id: string): N[] {
		// Tree's path reads each node through `get`, so each one on the way up is depended on.
		return super.path(id)
	}
	override trashed(): N[] {
		void this.version
		return super.trashed()
	}
}
