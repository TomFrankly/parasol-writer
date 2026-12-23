/**
 * The `pages` service an editor is given (its page links, mentions and page blocks),
 * made from the tree. The editor never owns structure: it asks the tree for a page's title and
 * icon, asks it to make, trash, restore or move pages, and reports where its page blocks sit
 * (`place`). The tree stays the source of truth, so the sidebar and breadcrumbs follow.
 *
 *   createEditor({ services: { pages: pagesService(tree, { open: (id) => go(id) }) } })
 *
 * It fits the editor's current `PageSource` slot (search, get, open) and adds the rest.
 */
import type { NodeIcon, Place, Tree, TreeNode } from './tree'

/**
 * How a click asked to open a page (or a mention's thing), as a browser and Notion read it:
 * `newTab` for ⌘-click (Ctrl-click off a Mac) or a middle-click, `peek` for ⌥-click (Alt-click),
 * Notion's side peek. Neither: a plain click, go to it here. The same `newTab` the editor's
 * `LinkOpener` gets for a link to one of the app's pages.
 */
export type OpenRequest = {
	/** ⌘-click, Ctrl-click or a middle-click: open it in a new tab, leaving this one as it is. */
	newTab?: boolean
	/** ⌥-click (Alt-click): open it in a peek beside or over this page (Notion's side peek), if the app has one. */
	peek?: boolean
}

/** What the editor knows of a page: enough to draw a page block or a link to it. */
export type PageInfo = { id: string; title: string; icon?: NodeIcon; kind: string; parent: string | null; trashed: boolean }

export interface PagesService {
	/** A page by id; null when it's gone for good. A trashed page still answers (`trashed: true`), so a block can say so. */
	get(id: string): PageInfo | null
	/** Pages whose title has the text (trashed ones left out), best first: loaded ones, and what the tree's loader finds. */
	search(query: string, limit?: number): PageInfo[]
	/** From the top down to the page, itself last (a link's hint, a block's tooltip). */
	path(id: string): PageInfo[]
	/** The pages inside a page, in order. */
	children(id: string): PageInfo[]
	/** Goes to the page (a click on its block or link, Enter on its block): `how` says how the click asked (OpenRequest). */
	open?(id: string, how?: OpenRequest): void
	/** Makes a page inside `parent` (null: the top level), after `after` when given, else last; returns its id. */
	create(parent: string | null, init?: { title?: string; icon?: NodeIcon; kind?: string; after?: string | null }): string
	rename(id: string, title: string): void
	/** A page block deleted: its page goes to the trash (undo calls restore). */
	trash(id: string): void
	restore(id: string): void
	/** A page block cut from one page and pasted into another. False when the tree refuses (a page into itself). */
	move(id: string, parent: string | null, place?: Place): boolean
	/** The page blocks in `parent`'s body, in order: the tree orders its children to match and adopts any moved in. */
	place(parent: string, ids: string[]): void
	/** A copy of the page and everything inside it; returns the copy's id. */
	duplicate(id: string): string | null
	/** Calls `fn` whenever the page changes (renamed, new icon, moved, trashed, restored); null once it's deleted. Returns a stop function. */
	watch(id: string, fn: (page: PageInfo | null) => void): () => void
	/**
	 * false: a page made inside this one elsewhere (the sidebar) gets no block here on its own; a page
	 * has the blocks its text was given (`/page`), and a block whose page moved out still goes. For an
	 * app whose page text is shared live, where every open copy adding the block would add it twice.
	 * Left out: every child has a block, as Notion's.
	 */
	blockEveryChild?: boolean
	/** Calls `fn` whenever the pages inside `parent` change: one made, moved in or out, reordered, trashed, restored or renamed (a page's blocks follow). Returns a stop function. */
	watchChildren(parent: string, fn: (children: PageInfo[]) => void): () => void
}

export type PagesOptions<N extends TreeNode = TreeNode> = {
	/** Goes to a page: a click on its block or a link to it, with how the click asked (OpenRequest). */
	open?: (id: string, how?: OpenRequest) => void
	/** The kind new pages get (default 'page'). */
	kind?: string
	/** Copies a node's body to its duplicate (bodies are the app's: the tree only holds a reference). */
	copyBody?: (from: string, to: string) => string | undefined
	/** Search order for equally good matches: lower first (an app may put a main page before its sub-pages). */
	rank?: (page: PageInfo) => number
	/** The icon a page shows (its block, its link): by default the node's `icon`. An app may give its own picture. */
	icon?: (node: N) => NodeIcon | undefined
}

export function pagesService<N extends TreeNode>(tree: Tree<N>, opts: PagesOptions<N> = {}): PagesService {
	const iconOf = (n: N) => (opts.icon ? opts.icon(n) : n.icon)
	const info = (n: N | undefined): PageInfo | null => {
		if (!n) return null
		const icon = iconOf(n)
		return { id: n.id, title: n.title, ...(icon != null && { icon }), kind: n.kind, parent: n.parent, trashed: tree.isTrashed(n.id) }
	}
	const infos = (list: readonly N[]) => list.map((n) => info(n)!)

	/** `done` holds what's been copied, and the copies: a sync can bring parents that go in a circle. */
	function copy(id: string, parent: string | null, place: Place, done = new Set<string>()): string {
		done.add(id)
		const n = tree.get(id)!
		const { id: _id, parent: _p, order: _o, trashed: _t, ...fields } = n
		const made = tree.create({ ...fields, kind: n.kind } as Partial<N> & { kind: string }, { parent, ...place })
		done.add(made.id)
		if (n.body !== undefined && opts.copyBody) tree.update(made.id, { body: opts.copyBody(id, made.id) } as Partial<N>)
		for (const k of tree.children(id)) if (!done.has(k.id)) copy(k.id, made.id, {}, done)
		return made.id
	}

	return {
		get: (id) => info(tree.get(id)),
		// The tree's search: loaded pages, and the app's loader for the rest (TreeOptions' `search`).
		search: (query, limit = 12) => infos(tree.search(query, { limit, filter: (n) => tree.kinds.hasBody(n.kind), ...(opts.rank && { rank: (n) => opts.rank!(info(n)!) }) })),
		path: (id) => infos(tree.path(id)),
		children: (id) => infos(tree.children(id)),
		...(opts.open && { open: opts.open }),
		create(parent, init = {}) {
			const { after, kind = opts.kind ?? 'page', ...fields } = init
			return tree.create({ ...fields, kind } as Partial<N> & { kind: string }, { parent, ...(after !== undefined && { after }) }).id
		},
		rename: (id, title) => void tree.rename(id, title),
		trash: (id) => void tree.trash(id),
		restore: (id) => void tree.restore(id),
		move: (id, parent, place) => tree.move(id, parent, place),
		place: (parent, ids) => void tree.arrange(parent, ids),
		duplicate(id) {
			const n = tree.get(id)
			return n ? copy(id, n.parent, { after: id }) : null
		},
		watch(id, fn) {
			return tree.subscribe((e) => {
				if (e.ids.includes(id)) fn(info(tree.get(id)))
			})
		},
		watchChildren(parent, fn) {
			// What a page's blocks show of each child: compared after every change, so `fn` runs only when it differs.
			const seen = () => JSON.stringify(tree.children(parent).map((n) => [n.id, n.title, iconOf(n) ?? '']))
			let last = seen()
			return tree.subscribe(() => {
				const now = seen()
				if (now === last) return
				last = now
				fn(infos(tree.children(parent)))
			})
		},
	}
}
