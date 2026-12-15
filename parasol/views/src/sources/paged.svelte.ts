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

	constructor(fields: Field[], fetch: PageFetcher, options: PagedSourceOptions = {}) {
		this.fields = fields
		this.#fetch = fetch
		this.pageSize = Math.max(1, Math.floor(options.pageSize ?? 100))
		this.maxPages = Math.max(3, Math.floor(options.maxPages ?? 20))
		this.supports = options.supports ?? {}
		this.kinds = options.kinds
		this.can = { edit: false, moveRows: false, editFields: false, undo: false, addRow: false, open: options.open ?? true }
		this.#wanted = [0, this.pageSize]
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
		this.#pages.delete(p)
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
