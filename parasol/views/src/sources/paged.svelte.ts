/**
 * A source whose rows live on a server, fetched a window at a time (core/paged has the request and
 * the answer). For a list far too long to download whole: Studio's Link Checker holds about 17,000
 * links, and a view over a MemorySource would need every one of them in the browser.
 *
 *   const source = new PagedSource(fields, async (req, signal) => {
 *     const res = await fetch(`/api/links?${pageParams(req)}`, { signal })
 *     return res.json() // { total, rows: [{ id, values }] }
 *   }, { pageSize: 100, maxPages: 20, supports: { search: true } })
 *   <ViewHost {source} bind:view />
 *
 * How it works with a view:
 * - The view model hands it the view's query (sorts, filter, search: `pageQueryOf`) instead of
 *   running it in the browser. A new query starts over: the pages held are dropped, the requests
 *   on their way are cancelled, and an answer to an earlier query that comes back anyway is dropped.
 * - It gives its rows by position (DataSource's `total`, `rowAt`, `positionOf`): the table and
 *   the list draw `total` rows, a row not fetched yet as a stand-in (`isPending(id)`, a grey bar);
 *   the scrollbar and the count are true from the first answer. `rows` is only the rows held.
 * - The table and the list say which rows are near the screen (`want(from, to)`), and the source
 *   fetches the pages they fall on, plus one past the end. At most `maxPages` pages are held: the
 *   page used longest ago goes first, never one on screen.
 * - `refresh()` asks for the rows on screen again (after a change on the server).
 * - `initial` starts it from rows it had before (the last answer, kept by the app for a page it
 *   leaves and comes back to): the view draws them, and the total, in its first frame, with no
 *   stand-ins, then asks the server again quietly and puts its answer in their place.
 *
 *     new PagedSource(fields, fetcher, { initial: { total: 17_000, rows: lastRows, query: lastQuery } })
 *
 * What it doesn't do, because each needs every row: grouping (and a board's columns), the
 * gallery, board, calendar and graph layouts, calculations in the table's footer, hiding rows by
 * hand, sub-items, Load more, and exporting the view as a CSV. The view hides those controls or
 * turns them off, with a tooltip saying why. Search runs on the server (`supports.search`), never
 * over the rows in the browser. It is read-only: no edits, new rows or undo.
 */
import { untrack } from 'svelte'
import type { Abilities, CellData, DataSource, Field, Value } from '../core/model'
import type { FieldKinds } from '../core/kinds'
import { HeldIndex, isPendingRow, pageQueryKey, type PageAnswer, type PageQuery, type PageRequest, type PageRow, type PagedSupports } from '../core/paged'

/** Fetches one window. `signal` aborts when the query changes before it answers. */
export type PageFetcher = (req: PageRequest, signal: AbortSignal) => Promise<PageAnswer>

export type PagedSourceOptions = {
	/** Rows per request (100). */
	pageSize?: number
	/** Pages held at once (20, so 2,000 rows at 100 a page); the oldest go first. At least 3. */
	maxPages?: number
	/** What the server can sort, filter and search (core/paged). Left out, everything. */
	supports?: PagedSupports
	kinds?: FieldKinds
	/** Whether a row opens as a page (on, as for any source). */
	open?: boolean
	/** Rows it had before, drawn at once and refreshed quietly. */
	initial?: PagedInitial
}

/**
 * Rows a PagedSource had before (a revisited page's last answer): drawn in the first frame, then
 * refreshed quietly. Used only while the view's first query is the one they answer.
 */
export type PagedInitial = {
	/** How many rows the query matched. */
	total: number
	/** The rows, in the query's order, from `offset`. */
	rows: PageRow[]
	/** Where the rows start in the query (0). Only whole pages are kept: rows before the first page boundary at or after it, and a short page at the end that isn't the query's last, are left out. */
	offset?: number
	/** The query they answer. Left out: whatever the view's first query is. Another query drops them. */
	query?: PageQuery
}

const EMPTY: CellData = { value: null, origin: 'none' }

type Page = { rows: PageRow[] }

/**
 * Why a control is off over a server-paged source, for its tooltip: grouping, calculations and the
 * card layouts each need every row, and the view holds only those near the screen.
 */
export const PAGED_OFF = 'Needs every row. This list loads its rows as you scroll.'

/** Whether a source is server-paged: the views ask it for its rows rather than querying them. */
export const isPaged = (s: DataSource | null | undefined): s is PagedSource => !!s && (s as Partial<PagedSource>).paged === true

export class PagedSource implements DataSource {
	/** Marks a server-paged source (`isPaged`). */
	readonly paged = true
	readonly reactive = true
	fields = $state<Field[]>([])
	can: Abilities
	kinds?: FieldKinds
	readonly supports: PagedSupports
	readonly pageSize: number
	readonly maxPages: number

	/** How many rows the query matches: null until the first answer. */
	total = $state<number | null>(null)
	/** Requests on their way. */
	inFlight = $state(0)
	/** The last request's failure, until one succeeds. */
	error = $state<string | null>(null)
	/** Whether the rows shown are still those of the query before (a new one's first answer hasn't come). */
	stale = $state(false)

	#fetch: PageFetcher
	#query: PageQuery = { sorts: [], filters: [], match: 'all', search: '' }
	#key = pageQueryKey(this.#query)
	/** Counts the queries (and refreshes): an answer for an earlier one is dropped. */
	#gen = 0
	/** Pages held, by number; a Map keeps the order they were last used in, oldest first. */
	#pages = new Map<number, Page>()
	#asking = new Map<number, AbortController>()
	/** Each held row's values, by id. */
	#values = new Map<string, Record<string, Value>>()
	/** Bumps when pages come or go. */
	#version = $state(0)
	/** The rows last said to be near the screen. */
	#wanted: [number, number] = [0, 0]
	#started = false
	/** The query the initial rows answer ('' for any), while they wait for their quiet refresh. */
	#initial: string | null = null

	constructor(fields: Field[], fetch: PageFetcher, options: PagedSourceOptions = {}) {
		this.fields = fields
		this.#fetch = fetch
		this.pageSize = Math.max(1, Math.floor(options.pageSize ?? 100))
		this.maxPages = Math.max(3, Math.floor(options.maxPages ?? 20))
		this.supports = options.supports ?? {}
		this.kinds = options.kinds
		this.can = { edit: false, moveRows: false, editFields: false, undo: false, addRow: false, open: options.open ?? true }
		this.#wanted = [0, this.pageSize]
		if (options.initial) this.#seed(options.initial)
	}

	/** Holds rows it had before, as pages, so the first frame draws them. */
	#seed(initial: PagedInitial) {
		const total = Math.max(0, Math.floor(initial.total))
		const offset = Math.max(0, Math.floor(initial.offset ?? 0))
		const first = Math.ceil(offset / this.pageSize)
		const rows = initial.rows.slice(first * this.pageSize - offset)
		for (let p = first; (p - first) * this.pageSize < rows.length && p * this.pageSize < total; p++) {
			const page = rows.slice((p - first) * this.pageSize, (p - first + 1) * this.pageSize)
			// A page cut short (not the query's last) would leave a gap: only whole pages are held.
			if (page.length < this.pageSize && p * this.pageSize + page.length < total) break
			this.#pages.set(p, { rows: page })
			for (const r of page) this.#values.set(r.id, r.values ?? {})
		}
		this.total = total
		if (initial.query) {
			this.#query = initial.query
			this.#key = pageQueryKey(initial.query)
		}
		this.#initial = initial.query ? this.#key : ''
		this.#evict()
	}

	/**
	 * The first query: the initial rows stay when it's theirs, and are asked for again quietly (no
	 * stand-ins); an answer that differs takes their place. Another query drops them.
	 */
	#first(key: string): boolean {
		const mine = this.#initial
		this.#initial = null
		if (mine === null || (mine !== '' && mine !== key)) return false
		this.#started = true
		this.#gen++
		for (const p of [...this.#pages.keys()].sort((a, b) => a - b)) void this.#ask(p)
		this.#load()
		return true
	}

	/** Where each held row sits in the query. */
	#held = $derived.by(() => {
		void this.#version
		return new HeldIndex(
			[...this.#pages].map(([p, page]) => [p, page.rows] as [number, PageRow[]]),
			this.pageSize,
			this.total ?? 0,
		)
	})

	/**
	 * The rows held, in the query's order (no stand-ins). The views work from `total`, `rowAt` and
	 * `positionOf` (DataSource's positional rows), never from an array as long as the query.
	 */
	get rows(): string[] {
		return this.#held.order
	}

	/** The id of the row at position `i` when it's held, else undefined (a stand-in draws there). */
	rowAt(i: number): string | undefined {
		void this.#version
		const id = this.#pages.get(Math.floor(i / this.pageSize))?.rows[i % this.pageSize]?.id
		return id !== undefined && this.#held.pos.get(id) === i ? id : undefined
	}

	/** Where a held row sits in the query; -1 when it isn't held. */
	positionOf(id: string): number {
		return this.#held.pos.get(id) ?? -1
	}

	/** Whether a row is a stand-in for one not fetched yet. */
	isPending(id: string): boolean {
		return isPendingRow(id)
	}

	/** The query being shown. */
	get query(): PageQuery {
		return this.#query
	}

	cell(row: string, field: string): CellData {
		void this.#version
		const v = this.#values.get(row)
		if (!v) return EMPTY
		const value = v[field] ?? null
		return { value, origin: value == null ? 'none' : 'typed' }
	}

	/**
	 * Shows a query. The same one as now does nothing. Another drops the pages held (the old rows
	 * stay, as stand-ins, until the first answer) and fetches the rows near the screen.
	 */
	setQuery(q: PageQuery) {
		const key = pageQueryKey(q)
		if (key === this.#key && this.#started) return
		this.#query = q
		this.#key = key
		if (this.#initial !== null && this.#first(key)) return
		this.#restart()
	}

	/**
	 * For a view model's query, read while the view works out its rows: shows it a moment later,
	 * outside that read (a read can't change state).
	 */
	ask(q: PageQuery) {
		const key = pageQueryKey(q)
		if (key === this.#key && this.#started) return
		queueMicrotask(() => this.setQuery(q))
	}

	/** Asks again for the rows near the screen, keeping the query (after the server's data changed). */
	refresh() {
		this.#restart()
	}

	#restart() {
		this.#initial = null
		this.#started = true
		this.#gen++
		for (const c of this.#asking.values()) c.abort()
		this.#asking.clear()
		this.#pages.clear()
		this.#values.clear()
		this.inFlight = 0
		this.stale = this.total !== null
		this.#version++
		this.#load()
	}

	/**
	 * The rows from `from` to before `to` are near the screen: fetches the pages they fall on that
	 * aren't held or on their way, and the one after.
	 */
	want(from: number, to: number) {
		untrack(() => {
			this.#wanted = [Math.max(0, Math.floor(from)), Math.max(0, Math.ceil(to))]
			if (!this.#started) {
				// Rows for whatever the first query is wait for it (the view hands it over a moment later),
				// or, if none comes, are the default query's.
				if (this.#initial === '') {
					setTimeout(() => !this.#started && this.#initial !== null && this.#first(this.#key))
					return
				}
				if (this.#initial !== null && this.#first(this.#key)) return
				this.#started = true
				this.#gen++
			}
			this.#load()
		})
	}

	/** Which pages the wanted rows need, in the order to ask for them. */
	#needed(): number[] {
		const [from, to] = this.#wanted
		const first = Math.floor(from / this.pageSize)
		const last = Math.floor(Math.max(from, to - 1) / this.pageSize)
		const out: number[] = []
		for (let p = first; p <= last + 1; p++) out.push(p)
		const total = this.total
		// Past the end there is nothing to ask for, once the end is known.
		return total === null ? out.slice(0, Math.max(1, out.length - 1)) : out.filter((p) => p * this.pageSize < total)
	}

	#load() {
		for (const p of this.#needed()) {
			const held = this.#pages.get(p)
			if (held) {
				// Used now: to the end of the order, last to go.
				this.#pages.delete(p)
				this.#pages.set(p, held)
				continue
			}
			if (this.#asking.has(p)) continue
			void this.#ask(p)
		}
	}

	async #ask(p: number) {
		const gen = this.#gen
		const ctl = new AbortController()
		this.#asking.set(p, ctl)
		this.inFlight++
		const req: PageRequest = { ...this.#query, offset: p * this.pageSize, limit: this.pageSize }
		let answer: PageAnswer
		try {
			answer = await this.#fetch(req, ctl.signal)
		} catch (e) {
			if (gen !== this.#gen) return
			this.#asking.delete(p)
			this.inFlight = Math.max(0, this.inFlight - 1)
			if (!ctl.signal.aborted) this.error = e instanceof Error ? e.message : String(e)
			return
		}
		// An answer to a query (or a refresh) that's been replaced is dropped.
		if (gen !== this.#gen || ctl.signal.aborted) return
		this.#asking.delete(p)
		this.inFlight = Math.max(0, this.inFlight - 1)
		this.error = null
		this.#take(p, answer)
	}

	#take(p: number, answer: PageAnswer) {
		const total = Math.max(0, Math.floor(answer.total))
		const rows = (answer.rows ?? []).slice(0, this.pageSize)
		// A page asked for again (a quiet refresh) lets go of the rows it no longer has.
		this.#drop(p)
		this.#pages.set(p, { rows })
		for (const r of rows) this.#values.set(r.id, r.values ?? {})
		if (total !== this.total) {
			this.total = total
			// Pages now past the end go.
			for (const q of [...this.#pages.keys()]) if (q * this.pageSize >= total) this.#drop(q)
		}
		this.stale = false
		this.#evict()
		this.#version++
		// The total may have shown pages to ask for (the first answer of a query).
		this.#load()
	}

	/** Drops the pages used longest ago while more than `maxPages` are held, never one that's wanted. */
	#evict() {
		if (this.#pages.size <= this.maxPages) return
		const keep = new Set(this.#needed())
		for (const p of [...this.#pages.keys()]) {
			if (this.#pages.size <= this.maxPages) break
			if (!keep.has(p)) this.#drop(p)
		}
	}

	#drop(p: number) {
		const page = this.#pages.get(p)
		if (!page) return
		this.#pages.delete(p)
		const still = new Set<string>()
		for (const other of this.#pages.values()) for (const r of other.rows) still.add(r.id)
		for (const r of page.rows) if (!still.has(r.id)) this.#values.delete(r.id)
	}

	/** The pages held, by number (for tests and a status line). */
	get held(): number[] {
		void this.#version
		return [...this.#pages.keys()].sort((a, b) => a - b)
	}

	write() {}
	writeText() {}
}
