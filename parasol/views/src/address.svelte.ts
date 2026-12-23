/**
 * The open row in the window's address: `#/pokedex/25` is the Pokédex with row 25 open, so a link,
 * a reload and the browser's Back and Forward all reach it. Give it the address of the view
 * (`base`, a hash) and bind ViewHost's `opened` to its `row`, or pass ViewHost `address`, which
 * does that for you:
 *
 *   <ViewHost {source} {view} address="#/pokedex" />
 *   // or, to read the open row elsewhere too:
 *   const at = new RowAddress('#/pokedex')
 *   <ViewHost {source} {view} bind:opened={at.row} />
 *
 * Both ways: the address follows the row (opening, stepping, closing), and the row follows the
 * address (a link, Back, Forward, a hash typed in). A row id the source doesn't have yet (rows
 * still loading) stays in the address and opens once the row arrives.
 *
 * `history`:
 *   'push' (the default) opening a row from none adds a history entry, so Back closes it (a phone's
 *          stacked page needs this); stepping to the next row replaces it, so Back doesn't walk
 *          back through every row stepped past; closing goes back to the entry it opened from
 *          when there is one, else replaces.
 *   'replace' every change replaces the address: it always says what's open, Back leaves the view.
 *
 * What the view shows (its sorts, group, filter and search: ./core/view-query) rides on the end as a
 * query, `#/pokedex/25?sort=-hp`: `query` reads and writes it, and opening or closing a row keeps it.
 *
 * `base` can be a function, for a view whose own address changes (`() => '#/projects/' + id`).
 * While the address is outside `base` (another page of the app), `row` is null and closing a row
 * leaves the address alone. The catalog's own routing (apps/catalog/src/ui.svelte.ts) is the
 * same idea by hand, for every page at once.
 */
import { createSubscriber } from 'svelte/reactivity'
import { goBack } from '@parasolui/ui/back-layer'

export type AddressHistory = 'push' | 'replace'

/** The history entry an opening pushed, so closing can go back to the one before it. */
type Marked = { parasolRow?: string }

/** The address without its query, and the query (no `?`). */
export const splitHash = (hash = location.hash): [path: string, query: string] => {
	const i = hash.indexOf('?')
	return i < 0 ? [hash, ''] : [hash.slice(0, i), hash.slice(i + 1)]
}

export class RowAddress {
	#base: () => string
	#history: AddressHistory
	#value: string | null = null
	#query = ''
	/** The base the row was last read under, to see it move. */
	#lastBase = ''
	#live = false
	#update = () => {}
	#subscribe = createSubscriber((update) => {
		this.#live = true
		this.#update = update
		this.#value = this.#read()
		this.#query = this.#readQuery()
		const on = () => {
			const v = this.#read()
			const q = this.#readQuery()
			if (v === this.#value && q === this.#query) return
			this.#value = v
			this.#query = q
			update()
		}
		addEventListener('hashchange', on)
		addEventListener('popstate', on)
		return () => {
			this.#live = false
			this.#update = () => {}
			removeEventListener('hashchange', on)
			removeEventListener('popstate', on)
		}
	})

	constructor(base: string | (() => string), { history = 'push' }: { history?: AddressHistory } = {}) {
		this.#base = typeof base === 'string' ? () => base : base
		this.#history = history
		this.#value = this.#read()
		this.#lastBase = this.base
	}

	/** The address's base, without a trailing slash. */
	get base() {
		return this.#base().replace(/\/+$/, '')
	}

	/** The row id in the address, or null. */
	#read(): string | null {
		const base = this.base
		const [hash] = splitHash()
		if (!hash.startsWith(`${base}/`)) return null
		const rest = hash.slice(base.length + 1).split('/')[0]
		return rest ? decodeURIComponent(rest) : null
	}

	#readQuery(): string {
		return this.here ? splitHash()[1] : ''
	}

	/** Whether the address is this view's (its base, with or without a row). */
	get here() {
		const base = this.base
		const [hash] = splitHash()
		return hash === base || hash.startsWith(`${base}/`)
	}

	/** The query on the end of the address (no `?`): what the view shows. Setting it replaces the address, never adds an entry. */
	get query(): string {
		this.#subscribe()
		if (!this.#live) this.#query = this.#readQuery()
		return this.#query
	}
	set query(q: string) {
		if (!this.here) return
		const [path, now] = splitHash()
		this.#query = q
		if (now === q) return
		history.replaceState(history.state, '', q ? `${path}?${q}` : path)
		this.#update()
	}

	/** The address of `row` (or of the view, for null). */
	hrefOf(row: string | null) {
		return row ? `${this.base}/${encodeURIComponent(row)}` : this.base
	}

	/** The open row as the address says. Setting it writes the address (push or replace, above). */
	get row(): string | null {
		this.#subscribe()
		// The base moved under an open row (a base function's view changed: another saved view):
		// the row stays open, so the address moves with it (design rule 104), unless the app has
		// already gone somewhere else.
		const base = this.base
		if (base !== this.#lastBase) {
			const was = this.#lastBase
			this.#lastBase = base
			if (this.#value && !this.#read() && was && location.hash.startsWith(`${was}/`)) history.replaceState(history.state, '', this.hrefOf(this.#value))
			else if (this.#live) this.#value = this.#read()
		}
		// Nothing listening yet: the address may have moved since it was last read.
		if (!this.#live) this.#value = this.#read()
		return this.#value
	}
	set row(id: string | null) {
		if (id === this.#value) return
		const was = this.#value
		this.#value = id
		this.#update()
		if (id === null && !this.here) return
		const q = this.here ? splitHash()[1] : ''
		const hash = this.hrefOf(id) + (q ? `?${q}` : '')
		if (location.hash === hash) return
		const state = (history.state ?? {}) as Marked
		if (this.#history === 'push' && id && !was) {
			history.pushState({ ...state, parasolRow: this.base } satisfies Marked, '', hash)
		} else if (this.#history === 'push' && !id && was && state.parasolRow === this.base) {
			// Back to the entry the row was opened from; its hashchange finds no row, as set already.
			goBack()
		} else {
			history.replaceState(history.state, '', hash)
		}
	}
}

/** The views a ViewAddress names: SavedViews' `all` and `select`, and which one is current (persistedViews has all three). */
export type AddressedViews = { readonly all: { id: string; name?: string }[]; select: (id: string) => void; readonly current: string }

/** A view's name as an address word: "Board by type" is `board-by-type`. Empty for a name with no letters or digits. */
export const slugOf = (name: string) =>
	name
		.normalize('NFKD')
		.replace(/[\u0300-\u036f]/g, '')
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-+|-+$/g, '')

/**
 * The view in the address as well as the row (design rule 104): `#/pokedex/caught/25` is the
 * Caught view with row 25 open. A view goes in by its name (`slugOf`, so "Board by type" is
 * `board-by-type`; a second view of the same name gets `-2`), or its id when the name has no
 * letters; renaming a view moves the address, and an address with the view's id still finds it. Hand ViewHost its `address` and both follow each other:
 *
 *   const views = persistedViews('pokedex:views', () => source.fields, starters)
 *   const at = new ViewAddress('#/pokedex', views)
 *   <ViewHost {source} view={views.view} {views} address={at.address} />
 *
 * Picking a view (a tab, the sidebar) moves the address to it, keeping the open row on the end; an
 * address that names another view (a link, Back, a reload, a hash typed in) picks that view. An
 * address with no view (`#/pokedex`) or a view that's gone shows the current one. Each view switch
 * replaces the address, so Back leaves the section rather than walking back through its views.
 * The sidebar's link to a view is `at.hrefOf(view.id)`.
 */
export class ViewAddress {
	#base: string
	#views: AddressedViews
	/** The current view as last put in the address: which side moved is the one that differs from it. */
	#last: string

	constructor(base: string, views: AddressedViews) {
		this.#base = base.replace(/\/+$/, '')
		this.#views = views
		this.#last = views.current
	}

	/** Each view's word in the address, by id: its name's slug, numbered when two share one. */
	#words(): Map<string, string> {
		const out = new Map<string, string>()
		const taken = new Set<string>()
		for (const v of this.#views.all) {
			const base = (v.name && slugOf(v.name)) || v.id
			let word = base
			for (let n = 2; taken.has(word); n++) word = `${base}-${n}`
			taken.add(word)
			out.set(v.id, word)
		}
		return out
	}

	/** The view an address word names (its slug, else its id), or null. */
	#idOf(word: string): string | null {
		for (const [id, w] of this.#words()) if (w === word) return id
		return this.#views.all.some((v) => v.id === word) ? word : null
	}

	/** The address of a view (and a row in it). */
	hrefOf(view: string, row?: string | null) {
		const word = this.#words().get(view) ?? view
		return `${this.#base}/${encodeURIComponent(word)}${row ? `/${encodeURIComponent(row)}` : ''}`
	}

	/** The view the address names, and what comes after it, or null when the address isn't this section's. */
	#inHash(): { view: string; rest: string } | null {
		const [hash, q] = splitHash()
		if (hash !== this.#base && !hash.startsWith(`${this.#base}/`)) return null
		const [view = '', ...rest] = hash.slice(this.#base.length + 1).split('/')
		return { view: decodeURIComponent(view), rest: (rest.length ? `/${rest.join('/')}` : '') + (q ? `?${q}` : '') }
	}

	/** ViewHost's `address`: the current view's base. Reading it keeps the address and the view in step. */
	address = (): string => {
		const current = this.#views.current
		const at = this.#inHash()
		const named = at?.view ? this.#idOf(at.view) : null
		if (at && current === this.#last && named && named !== current) {
			// The address moved to another view: pick it (after this read, which may be inside a derived).
			this.#last = named
			queueMicrotask(() => this.#views.current !== named && this.#views.select(named))
			return this.hrefOf(named)
		}
		this.#last = current
		// The view moved or was renamed (or the address names none, one that's gone, or it by id): the
		// address follows, row and all.
		const href = this.hrefOf(current)
		if (at && `${this.#base}/${encodeURIComponent(at.view)}` !== href) history.replaceState(history.state, '', href + at.rest)
		return href
	}
}
