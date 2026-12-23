/**
 * A source whose rows live in a database the app queries as it goes (docs/query-sources-plan.md,
 * core/remote-query has the protocol, core/sql answers it from SQLite). Like PagedSource it holds
 * only the rows near the screen; unlike it, it writes, opens pages and remembers the views it has
 * shown.
 *
 *   const source = new QuerySource('learnsets', fields, {
 *     query: (req, signal) => post('/api/query', req, signal),
 *     records: (req, signal) => post('/api/records', req, signal),
 *     write: (req) => post('/api/write', req),
 *     saveBody: (w) => post('/api/body', w),
 *   }, { onLabels: (l) => names.add(l) })
 *
 * - One request per view state: the count and the first windows come back together, with the
 *   names of every relation the rows point at (`onLabels`).
 * - Scrolling asks only for the windows it lacks (several in one request), plus `prefetch` pages
 *   past the edge in the direction it's moving.
 * - The last `cache` view states keep what they fetched: going back to one shows it at once and
 *   asks again in the background only when it's older than `fresh` ms (stale-while-revalidate).
 * - A new view state keeps the rows before it on screen (`stale`) until its first answer, rather
 *   than blanking to stand-ins.
 * - A write shows at once and goes to the server, one request at a time: what's written meanwhile goes next,
 *   each value as it is by then. One that couldn't get there stays on screen and is tried again until it does
 *   (`error` says so, `unsaved` is true). Only when the server says no, which the transport says with a
 *   `SaveRefused` (`@parasolui/ui/unsaved`) or by answering `false`, is it taken back, and kept in `copies`. Undo
 *   writes the values before, except where someone else has changed the value since. Other cached view states
 *   are dropped (their order may have changed).
 * - A long list comes cut to `cap` values, what a cell draws. The source knows which are cut and
 *   fetches the whole row before one is written over (`loadValues`), so undo has all of it.
 * - A row's page loads when it's opened (`bodyLoaded` says when) and saves `bodyDelay` ms after
 *   the last change (1.5 s at most), so typing in a long page sends it once a pause, not once a key. One that
 *   can't be read isn't an empty page: `bodyLoaded` stays false and `bodyError` says why, until
 *   `loadBody` (Try again) or `open` (the row opened again) reads it.
 * - A page changed elsewhere while it's typed in here (`refreshBodies`, or found before the first save of one read a
 *   while ago) is merged block by block. Where both changed one block, what's typed here stays and the other page is in `copies`.
 * - As the page leaves (closed, reloaded, hidden) the pages waiting to save are sent. A message
 *   to a worker or a server may not arrive any more: with `keepUnsaved` whatever isn't confirmed
 *   also goes to localStorage, and the next visit sends it. Without it, closing the tab asks first while anything isn't saved.
 *
 * It does what PagedSource does with a view (isPaged: table and list, no groups); `has(id)` lets
 * a row that isn't in the window stay open. With `supports.group` (the transport answers groups,
 * `perGroup` and summaries, as core/sql does) it also arranges: `arrange()` asks for a view's
 * groups with their counts and each group's first rows, or the first rows of a flat view, and its
 * calculations, so a board, a grouped table or list, a gallery, a calendar and a graph show over
 * it (the view model's `arranges`). `summarize()` works out a flat table's calculations.
 */
import { untrack } from 'svelte'
import { SvelteMap } from 'svelte/reactivity'
import { askBeforeLeaving, changeTime, isRefused, keepUnsaved, KeptCopies, onPageLeave, saveInParts, SaveLine, SaveRefused, type Change, type CopyReason, type KeptUnsaved } from '@parasolui/ui/unsaved'
import { mergeDoc, setOwn } from '@parasolui/ui/merge-values'
import type { Abilities, CellData, CellRef, DataSource, Edit, Field, TextEdit, Value } from '../core/model'
import type { FilterItem } from '../core/view'
import type { PictureValue } from '../core/picture'
import type { FieldKinds } from '../core/kinds'
import { HeldIndex, isPendingRow, pageQueryKey, type PageQuery, type PageRow, type PagedSupports } from '../core/paged'
import { WINDOW_MAX, type BodyWrite, type FieldWrite, type ImageWrite, type QueryAnswer, type QueryGroupHead, type QueryGroupRule, type QueryRequest, type RecordAnswer, type RecordRequest, type WriteAnswer, type WriteRequest } from '../core/remote-query'
import { typeOf } from '../core/types'
import { errorText } from '@parasolui/ui/sync'

export type QueryTransport = {
	query(req: QueryRequest, signal: AbortSignal): Promise<QueryAnswer>
	records?(req: RecordRequest, signal?: AbortSignal): Promise<RecordAnswer>
	/**
	 * Saves values, all or none. When the server will never take them, throw a `SaveRefused` (or answer `false`): they're taken back.
	 * Any other error counts as "couldn't reach it": they stay on screen and are sent again.
	 */
	write?(req: WriteRequest): Promise<WriteAnswer | false>
	/** Saves a page whole. Refused as in `write`, except that the page stays on screen. */
	saveBody?(w: BodyWrite): Promise<unknown>
	/** Keeps a property's settings (a page's cover height, a select's options). Without it, they last until a reload. Refused as in `write`. */
	saveField?(w: FieldWrite): Promise<unknown>
	/** Stores a picture put in a row (a page's cover, an image property) and answers the value the row keeps. */
	putImage?(w: ImageWrite): Promise<Value>
}

export type QuerySourceOptions = {
	/** Rows per window (100). */
	pageSize?: number
	/** Windows held for the view state shown (40); the ones used longest ago go first. */
	maxPages?: number
	/** View states remembered (8). 0 forgets each as soon as another shows. */
	cache?: number
	/** How long a remembered view state counts as fresh, ms (30 s): older, it's shown and asked again. */
	fresh?: number
	/** Windows fetched ahead in the scroll direction (1). */
	prefetch?: number
	/**
	 * Keep the rows before on screen until a new view state's first answer (off). Measured on
	 * Learnsets at 4x CPU: stand-ins drew the first frame 424–607 ms after a sort, the rows before
	 * 754–983 ms, with real rows at the same time either way (docs/fast-apps.md).
	 */
	keepPrevious?: boolean
	/** The most values of a list field a window sends (50): a cell, not the whole list. Needs the transport's `records`, which fetches the rest before an edit; without it lists come whole. */
	cap?: number
	/** Milliseconds after a page's last change before it saves (600). */
	bodyDelay?: number
	/**
	 * Keeps edits and pages not confirmed saved in localStorage as the page leaves, under this key, and
	 * sends them on the next visit before anything is read. Each is sent only where the database still
	 * has what this page last saw there, so a newer save made elsewhere stays, and what was typed is in `copies`. For a database on the
	 * device (a worker, an app's main process); with one on a server, put the person's id in the key and call `clear()` when they sign out.
	 */
	keepUnsaved?: string
	supports?: PagedSupports
	kinds?: FieldKinds
	open?: boolean
	/** The names of the records rows point at, as they come. */
	onLabels?: (labels: Record<string, string>) => void
	/** Each answer's timing: the database's (`ms`) and the whole trip. */
	onTiming?: (t: { kind: 'query' | 'records' | 'write'; db: number | undefined; trip: number; windows: number }) => void
	/**
	 * Writes kept outside the row cache (a sync engine's pending queue): a row as the views see it is
	 * what this returns for its cached values (`undefined` when it isn't held, or the row is gone).
	 * Read in `cell()`, so it's reactive when what it reads is. With it, a write doesn't touch the
	 * row cache: the transport's `write` takes it, the app's overlay shows it, and the authority's
	 * change comes back through `applyChanges`. Rollback is the overlay dropping it.
	 */
	overlay?: (row: string, values: Record<string, Value> | undefined) => Record<string, Value> | undefined
	/**
	 * Where the row values live: an app's own row store (a client database the sync engine also
	 * writes) instead of the source's Map. `get` is read in `cell()` after `track(row, field)`, so
	 * either can make the read reactive; the default is a Map reactive by row.
	 */
	rows?: RowCache
}

/** A row cache a QuerySource can keep its values in (the `rows` option): a Map's reads and writes. */
export interface RowCache {
	get(row: string): Record<string, Value> | undefined
	set(row: string, values: Record<string, Value>): unknown
	has(row: string): boolean
	delete(row: string): unknown
	keys(): Iterable<string>
	readonly size: number
	/** Called in `cell()` before `get`: makes that cell's read depend on what changes it. */
	track?(row: string, field: string): void
}

/** A change to rows from elsewhere (another client, the server): `put` sets these fields, `del` takes the row away. */
export type OutsideChange = { row: string; op: 'put' | 'del'; fields?: Record<string, Value> }

const EMPTY: CellData = { value: null, origin: 'none' }

/**
 * What a view asks of a source that arranges (`arrange`): its query, its group rule, how many rows
 * of each group to hold (`limit`, or `limits[key]`; a flat view's rows are the group ''), the groups
 * folded (none of their rows) and its calculations.
 */
export type ArrangeRequest = {
	query: PageQuery
	group: QueryGroupRule | null
	limit: number
	limits?: Record<string, number>
	skip?: string[]
	summaries?: { field: string; kind: string }[]
}
/** A source's answer to `arrange`: how many rows match, the groups with their counts, each group's rows held (a flat view's under ''), the calculations by `field:kind`. */
export type Arranged = { key: string; total: number; groups: QueryGroupHead[] | null; rows: Record<string, string[]>; summaries: Record<string, string> }
const arrangeKey = (r: ArrangeRequest) => JSON.stringify([pageQueryKey(r.query), r.group, r.limit, r.limits ?? null, r.skip ?? null, r.summaries ?? null])

type Entry = {
	key: string
	query: PageQuery
	total: number | null
	pages: Map<number, PageRow[]>
	at: number
}
type Step = { label: string; before: Edit[]; after: Edit[] }

/** A value edited here that isn't confirmed saved. */
type HeldEdit = {
	edit: Edit
	at: number
	/** What's saved, as last heard: shown again if the server says no. */
	saved: Value
	/** What the database may have in its place: as read, and each one sent. */
	had: Value[]
	/** Not sent yet, or changed since. */
	waiting: boolean
	/** The edit on its way, and its value. */
	sending?: { edit: Edit; value: Value; at: number }
}
/** A page typed in here that isn't confirmed saved. */
type HeldPage = {
	doc: unknown
	at: number
	/** The page it was typed over: what's changed here is what differs from it. */
	base: unknown
	had: unknown[]
	waiting: boolean
	sending: boolean
	line: SaveLine
}
/** A setting or a picture that isn't confirmed saved. */
type OtherSave = { send: () => Promise<void>; refused: (err: unknown) => void; line: SaveLine; busy: boolean }
/** What a closing tab leaves in localStorage: a page, or values with what was there before (`had`: all the database may have of them). */
type Left = { body?: { row: string; doc: unknown; had: unknown[] }; edits?: Edit[]; back?: Edit[]; had?: Value[] }

const cellLeft = (row: string, field: string, { edit, at, had }: Pick<HeldEdit, 'edit' | 'at' | 'had'>): Change<Left> => ({ id: `cell:${JSON.stringify([row, field])}`, at, value: { edits: [edit], back: [{ row, field, value: had[0] }], had } })
const pageLeft = (row: string, { at, doc, had }: Pick<HeldPage, 'at' | 'doc' | 'had'>): Change<Left> => ({ id: `body:${row}`, at, value: { body: { row, doc, had } } })

/** How long (ms) a request to save may go unanswered before other values are sent past it. */
const NO_ANSWER = 15_000
/** A page read longer ago than this (ms) is read again before typing in it is saved. */
const PAGE_OLD = 10_000

/** Whether two JSON values are the same, whatever order their keys are in (a database may reorder them). */
function sameJSON(a: unknown, b: unknown): boolean {
	if (a === b) return true
	if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return false
	const [x, y] = [a, b] as Record<string, unknown>[]
	const keys = Object.keys(x)
	return keys.length === Object.keys(y).length && keys.every((k) => Object.hasOwn(y, k) && sameJSON(x[k], y[k]))
}

/** A page as it was typed: a database may give its blocks ids, and drop attributes that are empty. */
function plainPage(doc: unknown): unknown {
	if (Array.isArray(doc)) return doc.map(plainPage)
	if (!doc || typeof doc !== 'object') return doc
	const out: Record<string, unknown> = {}
	for (const [k, v] of Object.entries(doc)) {
		if (k !== 'attrs' || !v || typeof v !== 'object') {
			setOwn(out, k, plainPage(v))
			continue
		}
		const attrs = Object.entries(v).filter(([name, a]) => name !== 'id' && a != null)
		if (attrs.length) out.attrs = Object.fromEntries(attrs)
	}
	return out
}
const samePage = (a: unknown, b: unknown) => sameJSON(a, b) || sameJSON(plainPage(a ?? null), plainPage(b ?? null))
/** The same value, but for the spaces around it (many servers trim). */
const sameSaved = (a: Value, b: Value) => sameJSON(a ?? null, b ?? null) || (typeof a === 'string' && typeof b === 'string' && a.trim() === b.trim())
const sayNo = <T>(answer: T | false): T => {
	if (answer === false) throw new SaveRefused('The change wasn’t accepted.')
	return answer
}
const shownValue = (e: Edit): Value => (e.revert ? null : (e.value ?? null))
const after = (ms: number) => new Promise<void>((done) => setTimeout(done, ms))

/**
 * Sends a source's waiting pages as the page leaves, and asks first while something could be lost, holding the source weakly:
 * the window would otherwise keep every one ever made. Returns what stops it.
 */
function leaving(source: WeakRef<QuerySource>, keeps: boolean): () => void {
	const stops = [
		onPageLeave(() => {
			const s = source.deref()
			if (!s) stop()
			else if (!keeps) s.leave()
		}),
		askBeforeLeaving(() => !!source.deref()?.atRisk),
	]
	const stop = () => stops.forEach((off) => off())
	return stop
}

export class QuerySource implements DataSource {
	readonly paged = true
	readonly reactive = true
	readonly db: string
	fields = $state<Field[]>([])
	can: Abilities
	kinds?: FieldKinds
	readonly supports: PagedSupports
	readonly pageSize: number
	readonly maxPages: number

	total = $state<number | null>(null)
	inFlight = $state(0)
	/** Why asking for rows or a page failed, until an answer comes. */
	#askError = $state<string | null>(null)
	/** Why saving fails, by what's saved, until it's saved. */
	#saveErrors = $state.raw<ReadonlyMap<string, string>>(new Map())
	#pending = $state(false)
	stale = $state(false)
	canUndo = $state(false)
	canRedo = $state(false)

	#t: QueryTransport
	#o: Required<Pick<QuerySourceOptions, 'cache' | 'fresh' | 'prefetch' | 'keepPrevious' | 'cap' | 'bodyDelay'>> & QuerySourceOptions
	#entries = new Map<string, Entry>()
	#cur: Entry
	/** What's on screen while `#cur` has no answer yet (keepPrevious). */
	#shown: Entry | null = null
	#gen = 0
	#ctl = new AbortController()
	#asking = new Set<number>()
	/** Row values by id: every held window's, and records opened. */
	/** Each row's values. Reactive by row: a window arriving wakes the cells of its rows, not every cell drawn. */
	#values: RowCache
	/** The fields whose lists a window may have cut short (`cap`), by row, until the whole row comes. */
	#cut = new Map<string, Set<string>>()
	/** Whole rows on their way (`loadValues`). */
	#wholes = new Map<string, Promise<void>>()
	/** Writes, undos and redos waiting for a cut value's whole, in the order they were made. */
	#line: Promise<void> | null = null
	#inLine = false
	#version = $state(0)
	#wanted: [number, number] = [0, 0]
	#dir = 1
	#started = false
	#undo: Step[] = []
	#redo: Step[] = []
	#bodies = new Map<string, unknown>()
	#bodyLoading = new Set<string>()
	/** The page requests under way, and why a page's last one failed (it reads as empty since). */
	#bodyAsks = new Map<string, Promise<void>>()
	#bodyFailed = new Map<string, unknown>()
	/** What's typed here and isn't confirmed saved: values by row and property, pages by row, the rest (settings, pictures) by name. */
	#edits = new Map<string, Map<string, HeldEdit>>()
	#pages = new Map<string, HeldPage>()
	/** Of a page on screen that was refused: what the database has in its place. */
	#pageRefused = new Map<string, { base: unknown; had: unknown[] }>()
	#others = new Map<string, OtherSave>()
	#writing = new SaveLine({ waiting: () => this.#ready().length > 0, send: () => this.#sendEdits(), saveAfter: 0, onError: (e) => this.#fail('values', `Couldn't save: ${errorText(e)}`) })
	/** Requests to save that aren't answered. */
	#sent = new Set<Promise<unknown>>()
	/** Pages swapped for one from elsewhere: what the editor that reads it still shows. */
	#swaps = new Map<string, unknown>()
	/** When each page was last known to be what the database has, and how many of its saves went through. */
	#pageSeen = new Map<string, number>()
	#pageSaves = new Map<string, number>()
	/** Counts `clear`s: an answer from before one changes nothing. */
	#cleared = 0
	#leaves = false
	/** Settings of properties not saved yet, and what they were. */
	#fieldPatches: Record<string, { was: Field; patch: Partial<Omit<Field, 'id'>> }> = Object.create(null)
	#replay: SaveLine | null = null
	#unlisten = () => {}
	/** Work that couldn't be saved or merged, until the person has dealt with it (SaveNotice). In localStorage with `keepUnsaved`, else for this visit. */
	readonly copies: KeptCopies
	#keeping: KeptUnsaved | null = null
	#bodyVersion = $state(0)
	#opened = new Set<string>()
	/** Rows taken away from outside: not asked for again when a view still draws them. */
	#gone = new Set<string>()
	/**
	 * Outside changes by row, numbered: an answer asked for before a change came may carry the
	 * values from before it, so a row's patch newer than the request goes back over the answer.
	 * Kept while a request older than it is out.
	 */
	#patches = new Map<string, { n: number; fields: Record<string, Value> }>()
	#patchN = 0
	#out = new Map<number, number>()
	#outN = 0

	/**
	 * The arrangement shown (`arrange`): the last answer, kept while a newer request is on its way so
	 * the view doesn't blank. Null until the first comes.
	 */
	arranged = $state.raw<Arranged | null>(null)
	/** Whether the arrangement shown answers the one last asked for. */
	arrangedFresh = $state(false)
	#arrange: { key: string; req: ArrangeRequest } | null = null
	#arrangeGen = 0
	#arrangeCtl = new AbortController()
	/** Calculations of a flat (positional) view, by request key (`summarize`). */
	#sums = $state.raw<{ key: string; value: Record<string, string> } | null>(null)
	#sumsAsked = ''

	/** Changes a property's settings here at once and sends them to `saveField`. Present only with it. */
	updateField?: (id: string, patch: Partial<Omit<Field, 'id'>>) => void
	/** What a photo says about itself that goes before it's stored (its location, unless set): `DataSource.pictureMetadata`. */
	pictureMetadata?: 'location' | 'all' | 'keep'
	/** Puts a picture in a row through the transport's `putImage`: shown at once unless it's a file to store first. Present only with it. */
	putImage?: (row: string, field: string, file: Blob | PictureValue | null) => Promise<void>

	constructor(db: string, fields: Field[], transport: QueryTransport, options: QuerySourceOptions = {}) {
		this.db = db
		this.fields = fields
		this.#t = transport
		this.#values = options.rows ?? new SvelteMap<string, Record<string, Value>>()
		this.#o = { cache: 8, fresh: 30_000, prefetch: 1, keepPrevious: false, cap: 50, bodyDelay: 600, ...options }
		this.pageSize = Math.max(1, Math.floor(options.pageSize ?? 100))
		this.maxPages = Math.max(3, Math.floor(options.maxPages ?? 40))
		this.supports = options.supports ?? {}
		this.kinds = options.kinds
		this.can = { edit: !!transport.write, moveRows: false, editFields: false, undo: !!transport.write, addRow: false, open: options.open ?? true }
		const q: PageQuery = { sorts: [], filters: [], match: 'all', search: '' }
		this.#cur = { key: pageQueryKey(q), query: q, total: null, pages: new Map(), at: Date.now() }
		this.#entries.set(this.#cur.key, this.#cur)
		this.#wanted = [0, this.pageSize]
		this.copies = new KeptCopies(options.keepUnsaved ?? null)
		if (options.keepUnsaved) this.#keep(options.keepUnsaved)
		if (typeof window !== 'undefined') this.#unlisten = leaving(new WeakRef(this), !!options.keepUnsaved)
		const saveField = transport.saveField
		if (saveField)
			this.updateField = (id, patch) => {
				const i = this.fields.findIndex((f) => f.id === id)
				if (i < 0) return
				const was = $state.snapshot(this.fields[i]) as Field
				this.fields[i] = { ...was, ...patch }
				const all = (this.#fieldPatches[id] = { was: { ...was, ...this.#fieldPatches[id]?.was }, patch: { ...this.#fieldPatches[id]?.patch, ...patch } })
				this.#keepTrying(
					`field:${id}`,
					async () => {
						const now = this.fields.find((f) => f.id === id)
						if (now) sayNo(await saveField({ db: this.db, field: $state.snapshot(now) as Field, patch: all.patch }))
						if (this.#fieldPatches[id] === all) delete this.#fieldPatches[id]
					},
					() => {
						delete this.#fieldPatches[id]
						const at = this.fields.findIndex((f) => f.id === id)
						if (at < 0) return
						const back = Object.keys(all.patch).map((k) => [k, (all.was as Record<string, unknown>)[k]])
						this.fields[at] = { ...this.fields[at], ...Object.fromEntries(back) }
					},
				)
			}
		const putImage = transport.putImage
		if (putImage)
			this.putImage = async (row, field, file) => {
				const was = this.#values.get(row)?.[field] ?? null
				const show = (value: Value) => this.applyChanges([{ row, op: 'put', fields: { [field]: value } }])
				// A picture value (picked or reframed) or a removal shows at once; a file shows once it's stored.
				if (!(file instanceof Blob)) show(file)
				const line = this.#keepTrying(
					`image:${row}:${field}`,
					async () => {
						show(await putImage({ db: this.db, row, field, file }))
					},
					() => {
						if (!(file instanceof Blob)) show(was)
					},
				)
				await line.idle()
			}
	}

	/** What couldn't be asked for, or saved. A failed save stays until it's saved. */
	get error(): string | null {
		return [...this.#saveErrors.values()].at(-1) ?? this.#askError
	}
	set error(error: string | null) {
		this.#askError = error
	}
	/** Something changed here isn't confirmed saved. Reactive. */
	get unsaved(): boolean {
		return this.#pending
	}
	/** Closing the tab now could lose something: it's asked about. */
	get atRisk(): boolean {
		return this.#others.size > 0 || this.copies.unkept || (!this.#keeping && (this.#edits.size > 0 || this.#pages.size > 0 || this.copies.list.length > 0))
	}

	/** Where each held row sits in the query shown (the rows before, while a new query's first answer comes). */
	#held = $derived.by(() => {
		void this.#version
		const e = this.#shown ?? this.#cur
		return new HeldIndex(e.pages, this.pageSize, e.total ?? 0)
	})

	/**
	 * The rows held, in the query's order (no stand-ins): the views work from `total`, `rowAt` and
	 * `positionOf` (DataSource's positional rows), never from an array as long as the query.
	 */
	get rows(): string[] {
		return this.#held.order
	}

	/** The id of the row at position `i` when it's held, else undefined (a stand-in draws there). */
	rowAt(i: number): string | undefined {
		void this.#version
		const e = this.#shown ?? this.#cur
		const id = e.pages.get(Math.floor(i / this.pageSize))?.[i % this.pageSize]?.id
		return id !== undefined && this.#held.pos.get(id) === i ? id : undefined
	}

	/** Where a held row sits in the query shown; -1 when it isn't held. */
	positionOf(id: string): number {
		return this.#held.pos.get(id) ?? -1
	}

	isPending(id: string): boolean {
		return isPendingRow(id)
	}

	/** Whether a row is known here: in a window held, or opened. */
	has(id: string): boolean {
		return this.#values.has(id) || this.#opened.has(id)
	}

	get query(): PageQuery {
		return this.#cur.query
	}

	cell(row: string, field: string): CellData {
		this.#values.track?.(row, field)
		const synced = this.#values.get(row)
		const v = this.#o.overlay ? this.#o.overlay(row, synced) : synced
		if (!v) {
			if (!synced && !this.isPending(row) && !this.#gone.has(row)) this.#loadRecord(row)
			return EMPTY
		}
		const value = v[field] ?? null
		return { value, origin: value == null ? 'none' : 'typed' }
	}

	setQuery(q: PageQuery) {
		const key = pageQueryKey(q)
		if (key === this.#cur.key && this.#started) return
		this.#started = true
		this.#ctl.abort()
		this.#ctl = new AbortController()
		this.#asking.clear()
		this.inFlight = 0
		this.#gen++
		const was = this.#cur
		const hit = this.#entries.get(key)
		if (hit && this.#o.cache > 0) {
			// Remembered: shown now; asked again behind it when it's old.
			this.#entries.delete(key)
			this.#entries.set(key, hit)
			this.#cur = hit
			this.#shown = null
			this.total = hit.total
			this.stale = false
			if (Date.now() - hit.at > this.#o.fresh) {
				// Shown as it was while it's asked again, count and all.
				this.#shown = { ...hit, pages: hit.pages }
				hit.pages = new Map()
				hit.total = null
				hit.at = Date.now()
				this.stale = true
			}
		} else {
			this.#cur = { key, query: q, total: null, pages: new Map(), at: Date.now() }
			this.#shown = this.#o.keepPrevious && was.total !== null ? was : null
			this.stale = this.#shown !== null
			if (!this.#shown) this.total = null
			this.#remember(this.#cur)
		}
		if (this.#o.cache <= 0) this.#entries.clear()
		this.#version++
		this.#load(true)
	}

	ask(q: PageQuery) {
		const key = pageQueryKey(q)
		if (key === this.#cur.key && this.#started) return
		queueMicrotask(() => this.setQuery(q))
	}

	refresh() {
		this.#entries.clear()
		this.#cur = { ...this.#cur, total: this.#cur.total, pages: new Map(), at: Date.now() }
		this.#remember(this.#cur)
		this.#gen++
		this.#ctl.abort()
		this.#ctl = new AbortController()
		this.#asking.clear()
		this.#version++
		this.#load(true)
	}

	#remember(e: Entry) {
		this.#entries.set(e.key, e)
		while (this.#entries.size > Math.max(1, this.#o.cache)) {
			const oldest = this.#entries.keys().next().value!
			if (oldest === this.#cur.key) break
			this.#entries.delete(oldest)
		}
		this.#trimValues()
	}

	want(from: number, to: number) {
		untrack(() => {
			const f = Math.max(0, Math.floor(from))
			if (f !== this.#wanted[0]) this.#dir = f > this.#wanted[0] ? 1 : -1
			this.#wanted = [f, Math.max(0, Math.ceil(to))]
			if (!this.#started) {
				this.#started = true
				this.#gen++
				this.#load(true)
			} else this.#load(false)
		})
	}

	#needed(): number[] {
		const [from, to] = this.#wanted
		const first = Math.floor(from / this.pageSize)
		const last = Math.floor(Math.max(from, to - 1) / this.pageSize)
		const out: number[] = []
		for (let p = first; p <= last; p++) out.push(p)
		// Ahead in the direction of travel.
		for (let k = 1; k <= this.#o.prefetch; k++) out.push(this.#dir > 0 ? last + k : first - k)
		const total = this.#cur.total
		// Before the count is known, the server cuts what's past the end.
		return out.filter((p) => p >= 0 && (total === null || p * this.pageSize < total))
	}

	/** Asks for the windows the screen needs that aren't held or on their way: one request. `first`: the view state's opening request (with the count). */
	#load(first: boolean) {
		const e = this.#cur
		const missing: number[] = []
		for (const p of this.#needed()) {
			const held = e.pages.get(p)
			if (held) {
				e.pages.delete(p)
				e.pages.set(p, held)
			} else if (!this.#asking.has(p)) missing.push(p)
		}
		if (!missing.length && !(first && e.total === null)) return
		// Only a view state's opening request counts (one count per state, however the screen moves meanwhile).
		void this.#ask(missing, first)
	}

	async #ask(pages: number[], count: boolean) {
		const gen = this.#gen
		const e = this.#cur
		const signal = this.#ctl.signal
		for (const p of pages) this.#asking.add(p)
		this.inFlight++
		// Neighbouring windows go as one.
		const runs: [number, number][] = []
		for (const p of [...pages].sort((a, b) => a - b)) {
			const r = runs[runs.length - 1]
			if (r && r[1] === p - 1) r[1] = p
			else runs.push([p, p])
		}
		const req: QueryRequest = {
			db: this.db,
			query: e.query,
			cap: this.#cap,
			count,
			windows: runs.map(([a, b]) => ({ offset: a * this.pageSize, limit: (b - a + 1) * this.pageSize })),
		}
		const t0 = performance.now()
		const token = this.#start()
		let answer: QueryAnswer
		try {
			answer = await this.#t.query(req, signal)
		} catch (err) {
			this.#end(token)
			if (gen !== this.#gen) return
			for (const p of pages) this.#asking.delete(p)
			this.inFlight = Math.max(0, this.inFlight - 1)
			if (!signal.aborted) this.#askError = err instanceof Error ? err.message : String(err)
			return
		}
		if (gen !== this.#gen || signal.aborted) return this.#end(token)
		this.#o.onTiming?.({ kind: 'query', db: answer.ms, trip: performance.now() - t0, windows: runs.length })
		for (const p of pages) this.#asking.delete(p)
		this.inFlight = Math.max(0, this.inFlight - 1)
		this.#askError = null
		if (answer.labels && Object.keys(answer.labels).length) this.#o.onLabels?.(answer.labels)
		if (count && answer.total >= 0) {
			e.total = answer.total
			this.total = answer.total
		}
		runs.forEach(([a], i) => {
			const rows = answer.windows[i]?.rows ?? []
			for (let k = 0; k * this.pageSize < rows.length; k++) {
				const chunk = rows.slice(k * this.pageSize, (k + 1) * this.pageSize)
				e.pages.delete(a + k)
				e.pages.set(a + k, chunk)
				for (const r of chunk) this.#windowed(token, r)
			}
		})
		this.#end(token)
		this.#shown = null
		this.stale = false
		this.#evict()
		this.#version++
		this.#load(false)
	}

	#evict() {
		const pages = this.#cur.pages
		if (pages.size <= this.maxPages) return
		const keep = new Set(this.#needed())
		for (const p of [...pages.keys()]) {
			if (pages.size <= this.maxPages) break
			if (!keep.has(p)) pages.delete(p)
		}
		this.#trimValues()
	}

	/** Drops values no held window or open row needs, once there are many: memory stays the size of what's held. */
	#trimValues() {
		const limit = (this.maxPages * (Math.max(1, this.#o.cache) + 1) + 4) * this.pageSize
		if (this.#values.size <= limit) return
		const keep = new Set<string>(this.#opened)
		for (const e of this.#entries.values()) for (const rows of e.pages.values()) for (const r of rows) keep.add(r.id)
		for (const rows of Object.values(this.arranged?.rows ?? {})) for (const id of rows) keep.add(id)
		for (const id of this.#values.keys()) if (!keep.has(id)) (this.#values.delete(id), this.#cut.delete(id))
	}

	/** The most of a list a window sends: all of it when there's no way to ask for the rest. */
	get #cap() {
		return this.#t.records ? this.#o.cap : undefined
	}
	/** Takes a window's row, noting the lists that may be cut short. All of one held from before goes on showing, but is asked for again before it's written. */
	#windowed(token: number, r: PageRow) {
		const sent = r.values ?? {}
		const values = { ...this.#fresh(token, r.id, sent) }
		const cap = this.#cap
		const cut = new Set<string>()
		if (cap !== undefined)
			for (const [k, v] of Object.entries(values)) {
				if (!Array.isArray(v) || v.length < cap || v !== sent[k]) continue
				cut.add(k)
				const held = this.#values.get(r.id)?.[k]
				if (Array.isArray(held) && held.length > v.length && v.every((x, i) => x === held[i])) values[k] = held
			}
		if (cut.size) this.#cut.set(r.id, cut)
		else this.#cut.delete(r.id)
		this.#values.set(r.id, this.#under(r.id, values))
	}
	/** Takes a row whole, as `records` sends it. */
	#whole(token: number, r: PageRow) {
		this.#cut.delete(r.id)
		this.#values.set(r.id, this.#under(r.id, { ...this.#fresh(token, r.id, r.values ?? {}) }))
	}
	/** Values from elsewhere, with what's typed here and not saved yet over them. */
	#under(row: string, values: Record<string, Value>): Record<string, Value> {
		for (const [field, h] of this.#edits.get(row) ?? []) {
			if (!Object.hasOwn(values, field)) continue
			if (!this.#cut.get(row)?.delete(field)) {
				const now = values[field] ?? null
				// Undo of an edit not saved yet goes back to what's saved by now.
				if (!sameJSON(now, h.saved) && !h.had.slice(1).some((v) => sameSaved(v, now))) {
					const step = this.#undo.findLast((s) => s.before.some((e) => e.row === row && e.field === field && sameJSON(e.value ?? null, h.saved)))
					if (step) step.before = step.before.map((e) => (e.row === row && e.field === field ? { row, field, value: now } : e))
					h.saved = now
				}
			}
			setOwn(values, field, shownValue(h.edit))
		}
		return values
	}

	loadValues(cells: CellRef[]): Promise<void> | undefined {
		const ids = [...new Set(cells.flatMap((c) => (this.#cut.get(c.row)?.has(c.field) ? [c.row] : [])))]
		if (!ids.length) return undefined
		const ask = ids.filter((id) => !this.#wholes.has(id))
		if (ask.length) {
			const token = this.#start()
			const asked = this.#t.records!({ db: this.db, ids: ask })
				.then((a) => {
					if (a.labels && Object.keys(a.labels).length) this.#o.onLabels?.(a.labels)
					for (const r of a.rows) if (!this.#gone.has(r.id)) this.#whole(token, r)
					for (const id of ask) this.#cut.delete(id)
					this.#version++
				})
				.finally(() => {
					this.#end(token)
					for (const id of ask) this.#wholes.delete(id)
				})
			for (const id of ask) this.#wholes.set(id, asked)
		}
		return Promise.all(ids.map((id) => this.#wholes.get(id))).then(() => {})
	}

	/** Puts a change in line when a value it writes over is only partly here, or changes before it are waiting: the values before must be whole for undo. False: make it now. */
	#later(cells: CellRef[], change: () => void): boolean {
		const wait = this.loadValues(cells)
		if (!wait && (!this.#line || this.#inLine)) return false
		const mine: Promise<void> = Promise.all([wait, this.#line])
			.then(() => {
				this.#inLine = true
				try {
					change()
				} finally {
					this.#inLine = false
				}
			})
			.catch((err): void => {
				this.error = `Couldn't save: ${errorText(err)}`
			})
			.finally(() => {
				if (this.#line === mine) this.#line = null
			})
		this.#line = mine
		return true
	}

	/** Fetches rows by position (DataSource.loadRows), beside the windows the screen asks for. */
	async loadRows(from: number, to: number): Promise<string[]> {
		const token = this.#start()
		try {
			const windows = []
			for (let at = from; at < to; at += WINDOW_MAX) windows.push({ offset: at, limit: Math.min(WINDOW_MAX, to - at) })
			const a = await this.#t.query({ db: this.db, query: this.#cur.query, cap: this.#cap, count: false, windows }, new AbortController().signal)
			if (a.labels && Object.keys(a.labels).length) this.#o.onLabels?.(a.labels)
			const rows = a.windows.flatMap((w) => w.rows).filter((r) => !this.#gone.has(r.id))
			for (const r of rows) this.#windowed(token, r)
			return rows.map((r) => r.id)
		} finally {
			this.#end(token)
		}
	}

	/** A request going out: returns its token. Its answer's rows get the patches made since (`#settle`). */
	#start(): number {
		this.#out.set(++this.#outN, this.#patchN)
		return this.#outN
	}
	/** A row's values from an answer asked for at `token`, with outside changes since laid over them. */
	#fresh(token: number, id: string, values: Record<string, Value>): Record<string, Value> {
		const p = this.#patches.get(id)
		return p && p.n > (this.#out.get(token) ?? Infinity) ? { ...values, ...p.fields } : values
	}
	#end(token: number) {
		this.#out.delete(token)
		const oldest = Math.min(...this.#out.values())
		for (const [id, p] of this.#patches) if (p.n <= oldest) this.#patches.delete(id)
	}

	/** Every value of a row not in a window (a row opened by link), and its page. */
	#loadRecord(id: string, body = false) {
		if (!this.#t.records || this.#opened.has(id) && !body) return
		this.#opened.add(id)
		const again = this.#bodyFailed.has(id)
		if (body) this.#bodyLoading.add(id)
		const asked = Promise.resolve().then(async () => {
			const t0 = performance.now()
			const token = this.#start()
			try {
				const a = await this.#t.records!({ db: this.db, ids: [id], body })
				this.#o.onTiming?.({ kind: 'records', db: undefined, trip: performance.now() - t0, windows: 0 })
				if (a.labels && Object.keys(a.labels).length) this.#o.onLabels?.(a.labels)
				for (const r of a.rows) if (!this.#gone.has(r.id)) this.#whole(token, r)
				// A page typed in while it was asked for again keeps what was typed.
				if (body && (!again || this.#bodyFailed.delete(id)) && !this.#pages.has(id)) {
					this.#bodies.set(id, a.bodies?.[id] ?? null)
					this.#pageSeen.set(id, Date.now())
				}
			} catch (err) {
				this.#askError = err instanceof Error ? err.message : String(err)
				// Not an empty page: typing in one would save over the text that's there.
				if (body && !this.#bodies.has(id)) this.#bodyFailed.set(id, err)
			}
			this.#end(token)
			this.#bodyLoading.delete(id)
			this.#version++
			if (body) {
				this.#bodyAsks.delete(id)
				this.#bodyVersion++
			}
		})
		if (body) this.#bodyAsks.set(id, asked)
	}

	/** Opens a row: fetches all its values (a window sends lists cut short) and its page, again when it couldn't be read. */
	open(id: string) {
		if (this.isPending(id)) return
		if (!this.#bodies.has(id) && !this.#bodyLoading.has(id)) this.#loadRecord(id, true)
	}

	// ---------------------------------------------------------------------------------------------
	// Pages

	body(row: string): unknown {
		void this.#bodyVersion
		if (this.#bodies.has(row)) return this.#bodies.get(row)
		if (!this.#bodyFailed.has(row) && !this.#swaps.has(row)) untrack(() => this.open(row))
		return null
	}

	/** Whether a row's page has come (an editor waits for it: it reads its document once). Asking starts it coming. */
	bodyLoaded(row: string): boolean {
		void this.#bodyVersion
		if (this.#bodies.has(row)) return true
		if (!this.#bodyFailed.has(row) && !this.#swaps.has(row)) untrack(() => this.open(row))
		return false
	}

	/** Why a row's page couldn't be read (DataSource.bodyError), until it is. */
	bodyError(row: string): string | null {
		void this.#bodyVersion
		return this.#bodyFailed.has(row) ? errorText(this.#bodyFailed.get(row)) : null
	}

	/** Fetches a row's page without opening it; asks again after one that failed. */
	async loadBody(row: string): Promise<void> {
		if (!this.#t.records || this.isPending(row)) return
		if (this.#bodies.has(row) && !this.#bodyFailed.has(row)) return
		if (!this.#bodyAsks.has(row)) this.#loadRecord(row, true)
		await this.#bodyAsks.get(row)
		if (this.#bodyFailed.has(row)) throw this.#bodyFailed.get(row)
	}

	setBody(row: string, doc: unknown) {
		this.#bodyFailed.delete(row)
		const was = this.#swaps.get(row) ?? this.#bodies.get(row) ?? null
		this.#bodies.set(row, doc)
		if (!this.#t.saveBody) return
		let p = this.#pages.get(row)
		if (!p) {
			const line = new SaveLine({ waiting: () => !!this.#pages.get(row)?.waiting, send: () => this.#sendPage(row), saveAfter: this.#o.bodyDelay, onError: (e) => this.#fail(`body:${row}`, errorText(e)) })
			const { base, had } = this.#pageRefused.get(row) ?? { base: was, had: [was] }
			this.#pages.set(row, (p = { doc, at: 0, base, had: [...had], waiting: true, sending: false, line }))
		}
		p.doc = doc
		p.at = changeTime()
		p.waiting = true
		this.#count()
		p.line.changed()
	}

	async #sendPage(row: string): Promise<void> {
		const visit = this.#cleared
		const behind = this.#behind(row)
		if (behind) await behind
		if (visit !== this.#cleared) return
		// Typed over a page read a while ago: it may have changed since.
		if (!this.#leaves && this.#t.records && Date.now() - (this.#pageSeen.get(row) ?? Infinity) > PAGE_OLD) {
			const a: RecordAnswer | null = await this.#t.records({ db: this.db, ids: [row], body: true }).catch((): null => null)
			if (visit !== this.#cleared) return
			if (a) this.#arrive(row, a.bodies?.[row] ?? null)
		}
		const p = this.#pages.get(row)
		if (!p?.waiting) return
		const { doc, at } = p
		// It may get there even if the answer doesn't.
		if (!p.had.includes(doc)) p.had.push(doc)
		p.waiting = false
		p.sending = true
		let refused: unknown
		try {
			sayNo(await this.#going(this.#t.saveBody!({ db: this.db, row, doc })))
		} catch (err) {
			if (visit !== this.#cleared || this.#pages.get(row) !== p) return
			p.sending = false
			if (!isRefused(err)) {
				p.waiting = true
				throw err
			}
			refused = err
			this.#keepCopy(row, 'refused', { body: doc }, [], [pageLeft(row, { at, doc, had: [...p.had] })])
			p.had = p.had.filter((d, i) => !i || d !== doc)
		}
		if (visit !== this.#cleared || this.#pages.get(row) !== p) return
		p.sending = false
		if (!refused) {
			p.had = [doc]
			p.base = doc
			this.#pageSeen.set(row, Date.now())
			this.#pageSaves.set(row, (this.#pageSaves.get(row) ?? 0) + 1)
		}
		if (refused) this.#pageRefused.set(row, { base: p.base, had: p.had })
		else this.#pageRefused.delete(row)
		if (!p.waiting) this.#pages.delete(row)
		this.#settled(`body:${row}`, refused)
	}

	/** The database has this page now: it's merged with what's typed here, and shown. */
	#arrive(row: string, theirs: unknown) {
		this.#pageSeen.set(row, Date.now())
		if (!this.#bodies.has(row)) return
		const p = this.#pages.get(row)
		const shown = this.#bodies.get(row) ?? null
		let next = theirs
		if (p) {
			// This tab's own save coming back, or the page it was typed over.
			if (p.had.some((doc) => samePage(doc, theirs))) return
			next = this.#merged(row, p.base, shown, theirs)
			p.base = theirs
			p.had = p.sending ? [theirs, ...p.had.slice(-1)] : [theirs]
		} else {
			this.#pageRefused.delete(row)
			if (samePage(shown, theirs)) return
		}
		if (samePage(next, shown)) return
		if (p) [p.doc, p.at, p.waiting] = [next, changeTime(), true]
		// `bodyLoaded` is false for a moment, so an editor that read the old page draws again. What it still had goes into the new one.
		this.#swaps.set(row, shown)
		this.#bodies.delete(row)
		this.#bodyVersion++
		setTimeout(() => {
			if (!this.#swaps.has(row)) return
			const typed = this.#bodies.has(row)
			const doc = typed ? this.#merged(row, shown, this.#bodies.get(row), next) : next
			this.#swaps.delete(row)
			this.#bodies.set(row, doc)
			this.#bodyVersion++
			const now = this.#pages.get(row)
			if (!now) return
			if (!p) [now.base, now.had] = [theirs, [theirs, ...now.had.slice(1)]]
			if (typed) [now.doc, now.waiting] = [doc, true]
			now.line.changed()
		}, 0)
	}
	#merged(row: string, base: unknown, mine: unknown, theirs: unknown): unknown {
		const { doc, conflict } = mergeDoc(base, mine, theirs)
		if (conflict) this.#keepCopy(row, 'changed', { body: theirs })
		return doc
	}

	/** Sends everything waiting to save now (before the page closes), and what failed. Settles once it's all saved; rejects when some of it couldn't be. */
	async flush() {
		if (this.#line) await this.#line
		const lines = [this.#writing, ...[...this.#pages.values(), ...this.#others.values()].map((x) => x.line)]
		await Promise.all(lines.map((l) => l.flush()))
		await Promise.all(this.#sent)
	}

	/** Sends the pages waiting to save as the page leaves, whatever else is on its way. */
	leave() {
		this.#leaves = true
		for (const p of this.#pages.values()) if (p.waiting) p.line.now()
		this.#leaves = false
	}

	/**
	 * Forgets everything not saved, `copies` and what closed tabs left, for signing out. Settles once saves already on their way are
	 * answered: wait for it before you clear the database.
	 */
	async clear() {
		this.#cleared++
		for (const x of [...this.#pages.values(), ...this.#others.values()]) x.line.reset()
		this.#writing.reset()
		this.#replay?.reset()
		this.#left = []
		this.#still.clear()
		this.#unstored.clear()
		this.#edits.clear()
		this.#pages.clear()
		this.#pageRefused.clear()
		this.#others.clear()
		this.#saveErrors = new Map()
		this.#askError = null
		this.#undo = []
		this.#redo = []
		this.canUndo = this.canRedo = false
		this.#count()
		this.#keeping?.clear()
		this.copies.discard()
		await Promise.allSettled(this.#sent)
	}

	/** Sends what isn't saved once more, then stops: nothing is tried again, and the window forgets this source. What doesn't get there is there for the next visit with `keepUnsaved`. */
	stop() {
		this.#keeping?.keep()
		this.#keeping?.stop()
		this.#unlisten()
		this.#replay?.stop()
		for (const x of [this.#writing, ...[...this.#pages.values(), ...this.#others.values()].map((x) => x.line)]) x.stop()
	}

	#fail(what: string, message: string) {
		this.#saveErrors = new Map([...this.#saveErrors].filter(([k]) => k !== what)).set(what, message)
	}
	/** One thing was answered: saved, or refused. */
	#settled(what: string, refused?: unknown) {
		if (refused) this.#fail(what, `Couldn't save: ${errorText(refused)}`)
		else if (this.#saveErrors.has(what)) this.#saveErrors = new Map([...this.#saveErrors].filter(([k]) => k !== what))
		this.#count()
		this.#keeping?.confirmed()
	}
	#count() {
		this.#pending = this.#edits.size > 0 || this.#pages.size > 0 || this.#others.size > 0
	}
	/** Notes a request to save until it's answered. */
	#going<T>(request: Promise<T>): Promise<T> {
		const settled: Promise<void> = request.then(() => {}, () => {}).finally(() => void this.#sent.delete(settled))
		this.#sent.add(settled)
		return request
	}
	/**
	 * Until the copy is stored, what it's a copy of stays where it is: `from`, left by a closed tab, and `mine`, typed here and kept
	 * with what's unsaved.
	 */
	#keepCopy(row: string, why: CopyReason, value: { values?: Record<string, Value>; body?: unknown }, from: Change[] = [], mine: Change[] = []) {
		const name = this.fields.find((f) => f.primary)
		const title = name && this.#values.get(row)?.[name.id]
		const visit = this.#cleared
		const settled = () => {
			if (visit !== this.#cleared) return
			for (const c of from) this.#still.set(c, this.#still.get(c)! - 1)
			for (const c of mine) this.#unstored.delete(c)
			if (mine.length) this.#keeping?.confirmed()
			if (!this.#left.length) this.#takeLeft()
			if (!this.copies.unkept) this.#settled('copies')
		}
		if (this.copies.keep({ of: row, ...(typeof title === 'string' && title ? { label: title } : {}), why, value }, settled)) return
		for (const c of from) this.#still.set(c, (this.#still.get(c) ?? 0) + 1)
		for (const c of mine) this.#unstored.add(c)
		this.#fail('copies', 'Some of what you wrote couldn’t be saved, and there’s no room in this browser to keep it. Copy it before you close this tab.')
	}
	/** Sends a setting or a picture, the newest one of its name, until it's there. */
	#keepTrying(name: string, send: () => Promise<void>, refused: (err: unknown) => void): SaveLine {
		let job = this.#others.get(name)
		if (!job) {
			const mine: OtherSave = {
				send,
				refused,
				busy: false,
				line: new SaveLine({
					waiting: () => this.#others.get(name) === mine && !mine.busy,
					send: async () => {
						const now = mine.send
						const visit = this.#cleared
						let no: unknown
						mine.busy = true
						try {
							await this.#going(now())
						} catch (err) {
							if (visit !== this.#cleared) return
							if (!isRefused(err)) throw err
							no = err
							if (mine.send === now) mine.refused(err)
						} finally {
							mine.busy = false
						}
						if (visit !== this.#cleared) return
						if (mine.send === now) this.#others.delete(name)
						this.#settled(name, no)
					},
					saveAfter: 0,
					onError: (e) => this.#fail(name, errorText(e)),
				}),
			}
			this.#others.set(name, (job = mine))
		}
		job.send = send
		job.refused = refused
		this.#count()
		job.line.now()
		return job.line
	}

	/** What closed tabs left that isn't in the database yet. */
	#left: Change<Left>[] = []
	/** How many copies of each of those there's no room for yet. */
	#still = new Map<Change, number>()
	/** What was typed here and couldn't be used, with no room for its copy yet. */
	#unstored = new Set<Change>()
	/** Forgets what closed tabs left, but for what's only in a copy that isn't stored. */
	#takeLeft() {
		this.#keeping?.taken([...this.#still].filter(([, n]) => n > 0).map(([c]) => c))
	}

	/** `keepUnsaved`: what an earlier visit left is sent first, and every request waits for that. */
	#keep(key: string) {
		const keeping = (this.#keeping = keepUnsaved(
			key,
			() => [
				...this.#unstored,
				...[...this.#edits].flatMap(([row, cells]) => [...cells].map(([field, h]) => cellLeft(row, field, h))),
				...[...this.#pages].map(([row, p]) => pageLeft(row, p)),
			],
			() => this.leave(),
		))
		this.#left = keeping.left() as Change<Left>[]
		if (keeping.missed) this.#fail('missed', `${keeping.missed === 1 ? 'A change' : `${keeping.missed} changes`} from your last visit couldn’t be saved, or kept in this browser.`)
		if (!this.#left.length) return keeping.taken()
		const t = this.#t
		const line = (this.#replay = new SaveLine({
			waiting: () => this.#left.length > 0,
			send: () => this.#putBack(t),
			onError: (e) => this.#fail('left', errorText(e)),
		}))
		// A first try that fails doesn't hold up what's asked for: it's tried again meanwhile.
		const sent = line.flush().catch(() => {})
		const wait = <A extends unknown[], R>(ask: (...a: A) => Promise<R>) => (...a: A) => sent.then(() => ask(...a))
		this.#t = {
			...t,
			query: wait(t.query.bind(t)),
			...(t.records ? { records: wait(t.records.bind(t)) } : {}),
			...(t.write ? { write: wait(t.write.bind(t)) } : {}),
			...(t.saveBody ? { saveBody: wait(t.saveBody.bind(t)) } : {}),
		}
	}

	/** Saves what closed tabs left, where nobody has changed it since; the rest is kept as copies. */
	async #putBack(t: QueryTransport) {
		const visit = this.#cleared
		const left = this.#left
		const pages: { row: string; doc: unknown; had: unknown[] }[] = []
		const byRow = new Map<string, Change<Left>[]>()
		for (const c of left) {
			const row = c.value?.body?.row
			if (row !== undefined && t.saveBody && t.records) byRow.set(row, [...(byRow.get(row) ?? []), c])
		}
		for (const [row, changes] of byRow) {
			const going = this.#putBackPage(t, row, changes)
			const put = await this.#first(row, going)
			if (visit !== this.#cleared) return
			if (!put?.length) continue
			pages.push(...put)
			// Typed in while that was on its way: the two are put together.
			if (this.#pages.has(row)) this.#arrive(row, put.at(-1)!.doc)
		}
		const values = await this.#first('values', this.#putBackValues(t, left))
		if (visit !== this.#cleared) return
		this.#left = []
		this.#takeLeft()
		this.#settled('left')
		// Read before a later try got it there: shown now.
		if (values.length) this.applyChanges(values.map(({ row, field, value }) => ({ row, op: 'put' as const, fields: { [field]: value ?? null } })).filter((c) => this.#values.has(c.row)))
		if (pages.length) this.refreshBodies(pages.map((p) => p.row))
		void this.#watch(t, pages, values)
	}
	/** What closed tabs left that's on its way now, by its page or `values`: what's typed over it waits, so the older can't land on the newer. */
	#ahead = new Map<string, Promise<unknown>>()
	#first<T>(what: string, going: Promise<T>): Promise<T> {
		this.#ahead.set(what, going)
		return going.finally(() => this.#ahead.delete(what))
	}
	/** Settles once that's answered, though it isn't waited for for ever. Undefined when there's nothing to wait for, or the page is leaving. */
	#behind(what: string): Promise<unknown> | undefined {
		const ahead = this.#ahead.get(what)
		return ahead && !this.#leaves ? Promise.race([ahead.catch(() => {}), after(NO_ANSWER)]) : undefined
	}
	/**
	 * Saves what closed tabs left of one page, oldest first, put together: where two have the same block, the one typed later stays.
	 * `over`: it's what's left of several that were refused together, after an earlier one went in by itself.
	 * Null when none of it went in; otherwise what was put there, if it wasn't there already.
	 */
	async #putBackPage(t: QueryTransport, row: string, changes: Change<Left>[], over?: Change): Promise<{ row: string; doc: unknown; had: unknown[] }[] | null> {
		const visit = this.#cleared
		const copy = (why: CopyReason, of = changes) => {
			for (const c of of) this.#keepCopy(row, why, { body: c.value!.body!.doc }, [c])
		}
		if (this.#pages.has(row)) {
			// Typed over since, before this got there.
			copy('older')
			return null
		}
		let { doc, had } = changes[0].value!.body!
		const beaten: Change<Left>[] = []
		changes.slice(1).forEach((c, i) => {
			const later = c.value!.body!
			const m = mergeDoc(later.had[0] ?? null, later.doc, doc)
			if (m.conflict) beaten.push(changes[i])
			doc = m.doc
			// (An earlier one may have got there since.)
			had = [...had, changes[i].value!.body!.doc, ...later.had]
		})
		const a = await t.records!({ db: this.db, ids: [row], body: true })
		if (visit !== this.#cleared) return null
		if (this.#pages.has(row)) {
			copy('older')
			return null
		}
		const now = a.bodies?.[row] ?? null
		if (!a.rows.length && !now) {
			copy('gone')
			return null
		}
		let next = doc
		/** What it couldn't be put together with, copied once the page is saved. */
		let clash = () => {}
		let used = true
		if (!samePage(now, doc) && !had.some((d) => samePage(d, now))) {
			const [was, last] = [had[0] ?? null, had.at(-1) ?? null]
			if (over) {
				const m = mergeDoc(was, doc, now)
				if (m.conflict) clash = () => this.#keepCopy(row, 'changed', { body: now }, [over])
				next = m.doc
			} else if (samePage(last, doc)) {
				// It was sent. Whether it got there, and was changed after, or never did can't be told: what's there now stays.
				next = now
				const m = mergeDoc(was, now, doc)
				used = !m.conflict && samePage(m.doc, now)
				if (!used) clash = () => copy('changed')
			} else {
				const m = mergeDoc(last, now, doc)
				if (m.conflict) clash = () => copy('changed')
				next = m.doc
			}
		}
		if (!samePage(next, now)) {
			try {
				sayNo(await this.#going(t.saveBody!({ db: this.db, row, doc: next })))
			} catch (err) {
				if (!isRefused(err)) throw err
				if (visit !== this.#cleared) return null
				if (changes.length === 1) {
					copy('refused')
					return null
				}
				// Refused together: each by itself.
				const put: { row: string; doc: unknown; had: unknown[] }[] = []
				let before: Change | undefined
				for (const c of changes) {
					const one = await this.#putBackPage(t, row, [c], before)
					if (visit !== this.#cleared) return null
					if (!one) continue
					before = c
					put.splice(0, one.length, ...one)
				}
				return put
			}
			if (visit !== this.#cleared) return null
		}
		clash()
		copy('changed', beaten)
		if (!used) return null
		return samePage(next, now) ? [] : [{ row, doc: next, had: had.filter((d) => !samePage(d, next)) }]
	}
	/** The values of `#putBack`, each as it was last typed. */
	async #putBackValues(t: QueryTransport, left: Change<Left>[]): Promise<(Edit & { had: Value[] })[]> {
		if (!t.write || !t.records) return []
		const cells = new Map<string, Edit & { had: Value[] }>()
		const from = new Map<string, Change[]>()
		const copy = (e: Edit, why: CopyReason) => this.#keepCopy(e.row, why, { values: { [e.field]: shownValue(e) } }, from.get(JSON.stringify([e.row, e.field])))
		for (const change of left) {
			const { value } = change
			;(value?.edits ?? []).forEach((e, i) => {
				const at = JSON.stringify([e.row, e.field])
				const had = [...(cells.get(at)?.had ?? []), value!.back?.[i]?.value ?? null, ...(value!.had ?? []), shownValue(e)]
				// Taken out first, so the last one typed is last.
				cells.delete(at)
				cells.set(at, { ...e, had })
				from.set(at, [...(from.get(at) ?? []), change])
			})
		}
		if (!cells.size) return []
		const a = await t.records({ db: this.db, ids: [...new Set([...cells.values()].map((e) => e.row))] })
		const rows = new Map(a.rows.map((r) => [r.id, r.values ?? {}]))
		const send: (Edit & { had: Value[] })[] = []
		for (const e of cells.values()) {
			const now = rows.get(e.row)?.[e.field] ?? null
			const why = !rows.has(e.row) ? 'gone' : this.#edits.get(e.row)?.has(e.field) ? 'older' : e.had.some((v) => sameSaved(v, now)) ? null : 'changed'
			if (sameJSON(now, shownValue(e))) continue
			if (why) copy(e, why)
			else send.push(e)
		}
		const visit = this.#cleared
		const took: typeof send = []
		await saveInParts(
			send,
			async (part) => (visit === this.#cleared ? sayNo(await this.#going(t.write!({ db: this.db, edits: part.map(({ had: _, ...e }) => e) }))) : undefined),
			(part, _, refused) => {
				if (visit !== this.#cleared) return
				if (refused) for (const e of part) copy(e, 'refused')
				else took.push(...part)
				if (refused) return
				for (const e of part) {
					// Typed over while it was on its way: nobody saw it.
					const h = this.#edits.get(e.row)?.get(e.field)
					if (!h) continue
					h.saved = shownValue(e)
					h.had.push(h.saved)
					if (!sameJSON(h.saved, shownValue(h.edit))) copy(e, 'older')
				}
			},
			(e) => e.row,
		)
		return took
	}
	/** A request the closed tab sent may still land after what was put back: looked at again for a minute. */
	async #watch(t: QueryTransport, pages: { row: string; doc: unknown; had: unknown[] }[], values: (Edit & { had: Value[] })[]) {
		const visit = this.#cleared
		for (const wait of [4000, 16_000, 40_000]) {
			await after(wait)
			try {
				for (const { row, doc, had } of pages) {
					const a = await t.records!({ db: this.db, ids: [row], body: true })
					const now = a.bodies?.[row] ?? null
					if (visit !== this.#cleared) return
					if (this.#pages.has(row) || this.#pageSaves.has(row) || samePage(now, doc) || !had.some((d) => d !== null && samePage(d, now))) continue
					await this.#going(t.saveBody!({ db: this.db, row, doc }))
				}
				const a = values.length ? await t.records!({ db: this.db, ids: [...new Set(values.map((e) => e.row))] }) : { rows: [] as PageRow[] }
				if (visit !== this.#cleared) return
				const rows = new Map(a.rows.map((r) => [r.id, r.values ?? {}]))
				const again = values.filter((e) => {
					const now = rows.get(e.row)?.[e.field] ?? null
					return rows.has(e.row) && !this.#edits.get(e.row)?.has(e.field) && sameJSON(this.#values.get(e.row)?.[e.field] ?? shownValue(e), shownValue(e)) && !sameSaved(now, shownValue(e)) && e.had.slice(1).some((v) => sameSaved(v, now))
				})
				if (again.length) await saveInParts(again, async (part) => sayNo(await this.#going(t.write!({ db: this.db, edits: part.map(({ had: _, ...e }) => e) }))), () => {}, (e) => e.row)
			} catch {
				// Looked at again.
			}
		}
	}

	// ---------------------------------------------------------------------------------------------
	// Writes

	write(edits: Edit[], label = 'Edit') {
		const byId = new Map(this.fields.map((f) => [f.id, f]))
		const live = edits.filter((e) => byId.has(e.field) && !byId.get(e.field)!.readOnly && this.#values.has(e.row))
		if (!live.length || !this.#t.write || this.#later(live, () => this.write(edits, label))) return
		const shown = (row: string) => (this.#o.overlay ? this.#o.overlay(row, this.#values.get(row)) : this.#values.get(row)) ?? {}
		const before: Edit[] = live.map((e) => ({ row: e.row, field: e.field, value: shown(e.row)[e.field] ?? null }))
		this.#undo.push({ label, before, after: live })
		this.#redo = []
		this.#send(live, before)
	}

	writeText(edits: TextEdit[], label = 'Edit'): TextEdit[] {
		const byId = new Map(this.fields.map((f) => [f.id, f]))
		const out: Edit[] = []
		const left: TextEdit[] = []
		for (const e of edits) {
			const f = byId.get(e.field)
			if (!f || f.readOnly) {
				left.push(e)
				continue
			}
			if (!e.text.trim() && f.type !== 'checkbox') out.push({ row: e.row, field: e.field, value: null })
			else {
				const p = typeOf(f, this.kinds).parse(e.text, f)
				if (p.value !== undefined) out.push({ row: e.row, field: e.field, value: p.value })
				else left.push(e)
			}
		}
		this.write(out, label)
		return left
	}

	undo() {
		if (this.#later([], () => this.undo())) return
		const s = this.#undo.pop()
		if (!s) return
		this.#redo.push(s)
		this.#step(s.before, s.after)
	}

	redo() {
		if (this.#later([], () => this.redo())) return
		const s = this.#redo.pop()
		if (!s) return
		this.#undo.push(s)
		this.#step(s.after, s.before)
	}
	/** Writes one side of a step, where the value is still the other side: one changed elsewhere since stays. */
	#step(to: Edit[], from: Edit[]) {
		const now = to.map((e, i) => {
			const row = this.#o.overlay ? this.#o.overlay(e.row, this.#values.get(e.row)) : this.#values.get(e.row)
			return !row || sameJSON(row[e.field] ?? null, shownValue(from[i]))
		})
		this.#send(
			to.filter((_, i) => now[i]),
			from.filter((_, i) => now[i]),
		)
	}
	/** Steps that hold `was` for a value have `now` instead (what the server made of it, or what's there since it said no). A step that then changes nothing goes. */
	#restep(row: string, field: string, was: Value, now: Value) {
		if (sameJSON(was, now)) return
		const swap = (edits: Edit[]) => edits.map((e) => (e.row === row && e.field === field && sameJSON(shownValue(e), was) ? { row, field, value: now } : e))
		const steps = (all: Step[]) =>
			all.flatMap((s) => {
				const [before, after] = [swap(s.before), swap(s.after)]
				const still = after.map((e, i) => !(e.row === row && e.field === field) || !sameJSON(shownValue(e), shownValue(before[i])))
				return still.some(Boolean) ? [{ label: s.label, before: before.filter((_, i) => still[i]), after: after.filter((_, i) => still[i]) }] : []
			})
		this.#undo = steps(this.#undo)
		this.#redo = steps(this.#redo)
		this.canUndo = this.#undo.length > 0
		this.canRedo = this.#redo.length > 0
	}

	/** Shows `edits` now and sends them. `back`: the values before. */
	#send(edits: Edit[], back: Edit[]) {
		this.canUndo = this.#undo.length > 0
		this.canRedo = this.#redo.length > 0
		if (!edits.length) return
		if (this.#o.overlay) {
			// The overlay shows it and the authority's change comes back through applyChanges: the row cache waits for that.
			this.#going(this.#pass(edits)).catch(() => {})
			return
		}
		edits.forEach((edit, i) => {
			let row = this.#edits.get(edit.row)
			if (!row) this.#edits.set(edit.row, (row = new Map()))
			const saved = shownValue(back[i])
			const h = row.get(edit.field)
			if (h) [h.edit, h.at, h.waiting] = [edit, changeTime(), true]
			else row.set(edit.field, { edit, at: changeTime(), saved, had: [saved], waiting: true })
		})
		this.#apply(edits)
		this.#count()
		this.#writing.now()
	}

	/** With an overlay: every edit sent while one is on its way, oldest first, and how many are. */
	#passing = { n: 0, edits: [] as Edit[] }
	/** Hands edits to `write` for an app with an overlay. What it refuses, by itself, is kept as a copy. */
	async #pass(edits: Edit[]): Promise<void> {
		const visit = this.#cleared
		const out = this.#passing
		out.n++
		out.edits.push(...edits)
		const lost = new Map<string, Record<string, Value>>()
		const waits = new Set(edits)
		let no: unknown
		let first = true
		const lose = (e: Edit) => lost.set(e.row, { ...lost.get(e.row), [e.field]: shownValue(e) })
		try {
			await saveInParts(
				edits,
				async (part) => {
					if (visit !== this.#cleared) return
					// Written again since: sent now, the older one would land on the newer.
					const go = first ? part : part.filter((e) => out.edits.findLast((l) => l.row === e.row && l.field === e.field) === e || (waits.delete(e), lose(e), false))
					first = false
					if (go.length) sayNo(await this.#t.write!({ db: this.db, edits: go }))
				},
				(part, _, refused) => {
					for (const e of part) if (waits.delete(e) && refused) lose(e)
					no ??= refused
				},
				(e) => e.row,
			)
		} catch (err) {
			no = err
			for (const e of waits) lose(e)
		}
		if (!--out.n) out.edits = []
		if (visit !== this.#cleared) return
		if (no) this.#fail('values', `Couldn't save: ${errorText(no)}`)
		else this.#settled('values')
		for (const [row, values] of lost) this.#keepCopy(row, 'refused', { values })
	}

	/** The values to send: changed since they were last sent, with none of theirs on its way. */
	#ready(): HeldEdit[] {
		return [...this.#edits.values()].flatMap((row) => [...row.values()].filter((h) => h.waiting && !h.sending))
	}
	async #sendEdits() {
		const behind = this.#behind('values')
		if (behind) await behind
		for (;;) {
			const batch = this.#ready()
			if (!batch.length) return
			batch.forEach((h) => ((h.waiting = false), h.had.push(shownValue(h.edit)), (h.sending = { edit: h.edit, value: shownValue(h.edit), at: h.at })))
			const answer = this.#going(this.#request(batch))
			let slow = false
			let timer: ReturnType<typeof setTimeout> | undefined
			try {
				await Promise.race([answer, new Promise<void>((done) => (timer = setTimeout(() => ((slow = true), done()), NO_ANSWER)))])
			} catch (err) {
				// Typed over meanwhile: the new value hasn't been tried.
				if (batch.some((h) => !sameJSON(shownValue(h.edit), h.had.at(-1)!)) && !batch.some((h) => h.sending)) continue
				throw err
			} finally {
				clearTimeout(timer)
			}
			if (!slow) return
			// Still waited for, but other values go past it.
			this.#fail('values', "Couldn't save: The save hasn’t been answered yet.")
			answer.catch(() => this.#writing.retry())
		}
	}
	/** Sends values, and settles once each is answered: saved, or refused (by itself: the others it was sent with still go). */
	async #request(batch: HeldEdit[]): Promise<void> {
		const visit = this.#cleared
		const waits = new Set(batch)
		let no: unknown
		try {
			await saveInParts(
				batch,
				async (part) => {
					if (visit !== this.#cleared) return
					const t0 = performance.now()
					const a = sayNo(await this.#t.write!({ db: this.db, edits: part.map((h) => h.sending!.edit) }))
					this.#o.onTiming?.({ kind: 'write', db: undefined, trip: performance.now() - t0, windows: 0 })
					return a
				},
				(part, a, refused) => {
					if (visit !== this.#cleared) return
					for (const h of part) waits.delete(h)
					no ??= refused
					this.#answered(part, a, refused)
				},
				(h) => h.edit.row,
			)
		} catch (err) {
			if (visit !== this.#cleared) return
			for (const h of waits) [h.sending, h.waiting] = [undefined, true]
			throw err
		}
		if (no && visit === this.#cleared) this.#fail('values', `Couldn't save: ${errorText(no)}`)
	}
	/** What the answer to a request means for each value in it. */
	#answered(batch: HeldEdit[], a: WriteAnswer | undefined, refused: unknown) {
		const answered = new Map((a?.rows ?? []).map((r) => [r.id, r.values ?? {}]))
		const lost = new Map<string, { values: Record<string, Value>; mine: Change[] }>()
		for (const h of batch) {
			const { row, field } = h.edit
			const { value: sent, at } = h.sending!
			h.sending = undefined
			const here = this.#edits.get(row)
			// (Its row was deleted meanwhile.)
			if (here?.get(field) !== h) continue
			if (refused) {
				this.#restep(row, field, sent, h.saved)
				const was = lost.get(row)
				lost.set(row, { values: { ...was?.values, [field]: sent }, mine: [...(was?.mine ?? []), cellLeft(row, field, { edit: { row, field, value: sent }, at, had: [h.saved] })] })
				h.had = h.had.filter((v) => !sameJSON(v, sent))
			} else {
				const kept = answered.get(row)
				h.saved = kept && Object.hasOwn(kept, field) ? (kept[field] ?? null) : sent
				this.#restep(row, field, sent, h.saved)
				h.had = [h.saved]
				// A request asked before this was saved answers with the value from before.
				if (this.#out.size) this.#patches.set(row, { n: ++this.#patchN, fields: { ...this.#patches.get(row)?.fields, [field]: h.saved } })
			}
			if (h.waiting) continue
			here.delete(field)
			if (!here.size) this.#edits.delete(row)
			const v = this.#values.get(row)
			if (v) this.#values.set(row, { ...v, [field]: h.saved })
		}
		for (const [row, { values, mine }] of lost) this.#keepCopy(row, 'refused', { values }, [], mine)
		this.#version++
		this.#settled('values', refused)
		if (!a) return
		if (a.labels && Object.keys(a.labels).length) this.#o.onLabels?.(a.labels)
		for (const r of a.rows)
			if (this.#values.has(r.id)) {
				for (const k of Object.keys(r.values ?? {})) this.#cut.get(r.id)?.delete(k)
				this.#values.set(r.id, { ...this.#values.get(r.id), ...this.#under(r.id, { ...r.values }) })
			}
		// Other view states' order and counts may have changed: forget them (this one keeps its rows where they are).
		for (const k of [...this.#entries.keys()]) if (k !== this.#cur.key) this.#entries.delete(k)
	}

	#apply(edits: Edit[]) {
		for (const e of edits) {
			const v = this.#values.get(e.row)
			if (!v) continue
			this.#values.set(e.row, { ...v, [e.field]: e.revert ? null : (e.value ?? null) })
			this.#cut.get(e.row)?.delete(e.field)
		}
		this.#version++
	}

	// ---------------------------------------------------------------------------------------------
	// Changes from outside

	/**
	 * Takes changes the authority made (another client's, or this one's own coming back): a row held
	 * gets the fields given in place, a deleted row goes. A change that could move rows in or out of
	 * the view on screen, or change its order or count, asks it again in place (its rows stay on
	 * screen until the answer): a delete, a row that isn't held (it may be new), or a field the view
	 * filters, sorts or searches by. Other remembered view states it could move are asked again when
	 * next shown. Returns whether the view on screen is being asked again.
	 */
	applyChanges(changes: OutsideChange[]): boolean {
		if (!changes.length) return false
		const fields = new Set<string>()
		let membership = false
		for (const c of changes) {
			if (c.op === 'del') {
				// What's typed in it and not saved has nowhere to go: it's kept as a copy.
				const [edits, page] = [this.#edits.get(c.row), this.#pages.get(c.row)]
				if (edits || page) {
					this.#keepCopy(c.row, 'gone', { ...(edits ? { values: Object.fromEntries([...edits].map(([f, h]) => [f, shownValue(h.edit)])) } : {}), ...(page ? { body: page.doc } : {}) }, [], [
						...[...(edits ?? [])].map(([f, h]) => cellLeft(c.row, f, h)),
						...(page ? [pageLeft(c.row, page)] : []),
					])
					page?.line.reset()
					this.#edits.delete(c.row)
					this.#pages.delete(c.row)
					this.#pageRefused.delete(c.row)
					this.#settled(`body:${c.row}`)
				}
				this.#values.delete(c.row)
				this.#cut.delete(c.row)
				this.#gone.add(c.row)
				this.#bodies.delete(c.row)
				this.#swaps.delete(c.row)
				membership = true
				continue
			}
			this.#gone.delete(c.row)
			const held = this.#values.get(c.row)
			if (!held) {
				membership = true
				if (this.#out.size && c.fields) this.#patches.set(c.row, { n: ++this.#patchN, fields: { ...this.#patches.get(c.row)?.fields, ...c.fields } })
				continue
			}
			const f = c.fields ?? {}
			for (const k of Object.keys(f)) (fields.add(k), this.#cut.get(c.row)?.delete(k))
			this.#values.set(c.row, { ...held, ...this.#under(c.row, { ...f }) })
			if (this.#out.size) this.#patches.set(c.row, { n: ++this.#patchN, fields: { ...this.#patches.get(c.row)?.fields, ...f } })
		}
		const filtersOn = (items: FilterItem[]): boolean => items.some((r) => ('rules' in r ? filtersOn(r.rules) : fields.has(r.field)))
		const moves = (q: PageQuery) => membership || (!!q.search && fields.size > 0) || q.sorts.some((s) => fields.has(s.field)) || filtersOn(q.filters)
		for (const e of this.#entries.values()) if (e !== this.#cur && moves(e.query)) e.at = 0
		const now = moves(this.#cur.query)
		if (now) this.#again()
		// An arrangement's groups, counts and calculations may all move: asked again, shown as it was until the answer.
		if (this.#arrange) this.#arrangeNow(this.#arrange.req, this.#arrange.key)
		this.#staleSums()
		this.#version++
		return now || !!this.#arrange
	}

	/** Asks the view state shown again, keeping its rows on screen until the answer: the windows on screen and the count. */
	#again() {
		const e = this.#cur
		if (!this.#started || e.total === null) return
		this.#gen++
		this.#ctl.abort()
		this.#ctl = new AbortController()
		this.#asking.clear()
		this.inFlight = 0
		e.at = Date.now()
		// The windows off screen go (they're asked for again when scrolled to); the ones on screen stay until their answer replaces them.
		const need = new Set(this.#needed())
		for (const p of [...e.pages.keys()]) if (!need.has(p)) e.pages.delete(p)
		void this.#ask([...need].filter((p) => e.pages.has(p) || p * this.pageSize < (e.total ?? 0)), true)
	}

	/**
	 * Asks the pages held open again (all, or `rows`'), after their row changed elsewhere. A page
	 * that comes back the same is left alone; one that differs is swapped in, with `bodyLoaded`
	 * false for a moment so an editor that read the old one draws again. One typed in here and not saved yet
	 * is merged with it, block by block; where both changed one block, what's typed here stays and the other page goes to `copies`.
	 */
	refreshBodies(rows?: string[]) {
		if (!this.#t.records) return
		for (const id of rows ?? [...this.#bodies.keys()]) {
			if (!this.#bodies.has(id) || this.#bodyLoading.has(id)) continue
			this.#bodyLoading.add(id)
			const saves = this.#pageSaves.get(id)
			this.#t.records({ db: this.db, ids: [id], body: true }).then(
				(a) => {
					this.#bodyLoading.delete(id)
					// Saved here meanwhile: the answer may be from before that.
					if (this.#pageSaves.get(id) !== saves) this.refreshBodies([id])
					else this.#arrive(id, a.bodies?.[id] ?? null)
				},
				() => this.#bodyLoading.delete(id),
			)
		}
	}

	/**
	 * Everything held may be out of date (a sync `reset`): the view on screen is asked again in place,
	 * the others when next shown, open rows and pages again. Resolves when the view's answer is in.
	 */
	resync(): Promise<void> {
		for (const e of this.#entries.values()) e.at = 0
		this.#staleSums()
		if (this.#arrange) this.#arrangeNow(this.#arrange.req, this.#arrange.key)
		const opened = [...this.#opened]
		this.#opened.clear()
		for (const id of opened) if (!this.#gone.has(id)) this.#loadRecord(id)
		this.refreshBodies()
		const e = this.#cur
		if (!this.#started || e.total === null) return Promise.resolve()
		this.#gen++
		this.#ctl.abort()
		this.#ctl = new AbortController()
		this.#asking.clear()
		this.inFlight = 0
		e.at = Date.now()
		const need = new Set(this.#needed())
		for (const p of [...e.pages.keys()]) if (!need.has(p)) e.pages.delete(p)
		return this.#ask([...need].filter((p) => e.pages.has(p) || p * this.pageSize < (e.total ?? 0)), true)
	}

	// ---------------------------------------------------------------------------------------------
	// Arranging (supports.group): groups, each group's first rows, calculations

	/**
	 * Asks for a view's arrangement (ArrangeRequest): one request, its answer in `arranged`. The same
	 * request again does nothing; a new one keeps the answer before on screen until its own comes.
	 */
	arrange(req: ArrangeRequest) {
		const key = arrangeKey(req)
		if (this.#arrange?.key === key) return
		this.#arrange = { key, req }
		queueMicrotask(() => {
			if (this.#arrange?.key === key) this.#arrangeNow(req, key)
		})
	}

	/** Stops arranging (the view went back to a flat table or list): nothing is asked again on a change. */
	unarrange() {
		if (!this.#arrange) return
		this.#arrange = null
		this.#arrangeGen++
		this.#arrangeCtl.abort()
	}

	#arrangeNow(r: ArrangeRequest, key: string) {
		// A window holds at most WINDOW_MAX rows (core/sql), so a longer flat arrangement asks for several, one after another.
		const spans = (n: number) => Array.from({ length: Math.max(1, Math.ceil(n / WINDOW_MAX)) }, (_, i) => ({ offset: i * WINDOW_MAX, limit: Math.min(WINDOW_MAX, n - i * WINDOW_MAX) }))
		const gen = ++this.#arrangeGen
		this.#arrangeCtl.abort()
		const ctl = (this.#arrangeCtl = new AbortController())
		this.arrangedFresh = this.arranged?.key === key && this.arrangedFresh
		const req: QueryRequest = {
			db: this.db,
			query: r.query,
			group: r.group,
			cap: this.#cap,
			count: true,
			windows: r.group ? [] : spans(r.limits?.[''] ?? r.limit),
			...(r.group ? { perGroup: { limit: r.limit, ...(r.limits ? { limits: r.limits } : {}), ...(r.skip?.length ? { skip: r.skip } : {}) } } : {}),
			...(r.summaries?.length ? { summaries: r.summaries } : {}),
		}
		const t0 = performance.now()
		const token = this.#start()
		this.inFlight++
		this.#t.query(req, ctl.signal).then(
			(a) => {
				this.inFlight = Math.max(0, this.inFlight - 1)
				if (gen !== this.#arrangeGen) return this.#end(token)
				this.#o.onTiming?.({ kind: 'query', db: a.ms, trip: performance.now() - t0, windows: Object.keys(a.groupRows ?? {}).length || 1 })
				this.#askError = null
				if (a.labels && Object.keys(a.labels).length) this.#o.onLabels?.(a.labels)
				const rows: Record<string, string[]> = {}
				const take = (k: string, list: PageRow[]) => {
					rows[k] = list.map((x) => x.id)
					for (const x of list) if (!this.#gone.has(x.id)) this.#windowed(token, x)
				}
				if (r.group) for (const [k, list] of Object.entries(a.groupRows ?? {})) take(k, list)
				else take('', a.windows.flatMap((w) => w.rows))
				this.#end(token)
				this.arranged = { key, total: a.total, groups: r.group ? (a.groups ?? []) : null, rows, summaries: a.summaries ?? {} }
				this.arrangedFresh = true
				this.#version++
			},
			(err) => {
				this.inFlight = Math.max(0, this.inFlight - 1)
				this.#end(token)
				if (gen !== this.#arrangeGen || ctl.signal.aborted) return
				this.error = err instanceof Error ? err.message : String(err)
			},
		)
	}

	/** Calculations shown go on showing, and are asked again when next read. */
	#staleSums() {
		this.#sumsAsked = ''
		if (this.#sums?.key) this.#sums = { ...this.#sums, key: '' }
	}

	/**
	 * A flat view's calculations (Notion's, under a table) over every row its query matches, by
	 * `field:kind`: undefined until the answer comes (asked when first read), then kept until a
	 * change or another query.
	 */
	summarize(query: PageQuery, list: { field: string; kind: string }[]): Record<string, string> | undefined {
		if (!list.length) return {}
		const key = JSON.stringify([pageQueryKey(query), list])
		const have = this.#sums
		if (this.#sumsAsked !== key)
			untrack(() => {
				this.#sumsAsked = key
				this.#t.query({ db: this.db, query, count: true, windows: [], labels: false, summaries: list }, new AbortController().signal).then(
					(a) => {
						if (this.#sumsAsked === key) this.#sums = { key, value: a.summaries ?? {} }
					},
					() => {},
				)
			})
		return have?.key === key ? have.value : have?.value
	}

	/** Windows held for the view state shown (tests, a status line). */
	get held(): number[] {
		void this.#version
		return [...this.#cur.pages.keys()].sort((a, b) => a - b)
	}

	/** View states remembered (tests). */
	get remembered(): number {
		return this.#entries.size
	}

	/** Rows whose values are held (tests: memory stays the size of what's held). */
	get valuesHeld(): number {
		return this.#values.size
	}
}
