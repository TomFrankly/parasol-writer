/**
 * Server-paged data (PagedSource, sources/paged.svelte.ts): what a view asks a server for and how
 * the answer comes back, as plain TypeScript a server can use too.
 *
 * A view over a PagedSource doesn't hold every row. It hands the source its query (sorts, filter,
 * search) and the source asks the server for a window of rows at a time, with the total count:
 *
 *   GET /links?offset=200&limit=100&sort=-checked,url&filter=[["status","is","broken"]]&q=example
 *   → { "total": 17715, "rows": [{ "id": "l123", "values": { "url": "…", "status": "broken" } }, …] }
 *
 * - `offset`, `limit`: the window, counted in the query's order (0 is the first row).
 * - `sort`: field ids, comma-separated; `-` before one sorts it descending. Later ones break ties
 *   in earlier ones; an empty value sorts last either way. Rows still tied keep the server's order.
 * - `filter`: JSON, a list of items that rows match all of (or any of, with `match=any`). An item
 *   is a rule `[field, op, value?]` or a group `{ "m": "all" | "any", "r": [items] }`. The ops are
 *   the field type's (core/types): text and link `contains`, `not-contains`, `is`, `is-not`,
 *   `starts-with`, `ends-with` (none of them minding case); number `=`, `≠`, `>`, `<`, `≥`, `≤`;
 *   date `is`, `before`, `after`; choice and multi-choice `is`, `is-not` (a multi-choice "is"
 *   when it holds the option); checkbox `checked`, `unchecked`; any type `empty`, `filled`.
 *   A choice rule's value is always one option's id. A rule that picked several options, or a
 *   group of them (Field.optionGroups), is sent as a group: "any" of `is` each, or "all" of
 *   `is-not` each (`onePerRule`). A ref's `is` and `is-not` the same, by the thing's id.
 *   A date's value is always a day (`YYYY-MM-DD`) or a timestamp. The view works out the rest
 *   before it asks, on the viewer's own calendar: a day by name ("today", "one_week_ago") becomes
 *   the day it is now, "is on or before" a day becomes "before" the next, and "is relative to today" a span
 *   ("past_week") a group of "after" and "before" (`fixedDates`). A server only ever compares days.
 * - `q`: the search; rows any of whose shown values contain it (case-insensitive).
 *
 * `pageParams` writes these, `readPageParams` reads them back (on a JavaScript server), and
 * `answerPage` answers one from a source in memory: the catalog's fake server and the tests use it,
 * and it is the reference for what a real server should return.
 */
import type { DataSource, Field, Value } from './model'
import { placeOf } from './query'
import { runQuery } from './query'
import { isFilterGroup, makeView, newId, ruleApplies, throughField, viewForPage, type FilterItem, type FilterRule, type SortRule, type ViewConfig } from './view'
import type { KindDefs } from './kinds'
import { choiceArgs, dayOf, isEmpty, TYPES, typeOf } from './types'
import { addDays, dateRange, relativeDay, relativeSpan } from './relative-dates'

/** What a view asks of a server-paged source: the rows' order, which rows, and the search. */
export type PageQuery = {
	sorts: SortRule[]
	/** Rows match all of these (or any, with `match: 'any'`). The view's scope and quick filters are folded in. */
	filters: FilterItem[]
	match: 'all' | 'any'
	search: string
}

/** One window of a query: `limit` rows from `offset`. */
export type PageRequest = PageQuery & { offset: number; limit: number }

/** A row as the server sends it: its id and its values by field id (a value not sent is empty). */
export type PageRow = { id: string; values: Record<string, Value> }

/** The server's answer: how many rows the whole query matches, and the window's rows. */
export type PageAnswer = { total: number; rows: PageRow[] }

/**
 * What the server can do with the query. Left out, everything: every field sorts and filters by
 * every op, and search is on. A view offers only what's here (Sort and Filter list the fields the
 * server takes, and Search hides without `search`).
 */
export type PagedSupports = {
	/** Whether rows can be sorted by this field. */
	sort?: (field: Field) => boolean
	/** Whether rows can be filtered on this field with this op (core/types' op ids). */
	filter?: (field: Field, op: string) => boolean
	/** Whether the server searches (`q`). */
	search?: boolean
	/**
	 * Whether the server groups and calculates (a query source over core/sql: `QueryRequest.group`,
	 * `perGroup` and `summaries`). With it every layout shows, grouping and calculations are on, each
	 * group holding its first rows with Load more (QuerySource's `arrange`).
	 */
	group?: boolean
}

/** The view kinds a server-paged source draws: those that show rows in one long order. */
export const PAGED_LAYOUTS = ['table', 'list'] as const

/**
 * The query a view asks of a server-paged source, with only what applies and what the server
 * takes: a rule still waiting for its value, on a field that's gone or that the server can't
 * filter, and a sort it can't do are left out. The view's scope and quick filters come first,
 * each a rule rows must match whatever `match` says; with either, the view's own filter becomes
 * one group among them.
 */
export function pageQueryOf(asked: Pick<ViewConfig, 'sorts' | 'filters' | 'match' | 'search' | 'scope' | 'quickFilters' | 'page'>, fields: Field[], supports: PagedSupports = {}, kinds?: KindDefs, now = new Date()): PageQuery {
	// This Page as the view's page: the server is asked for that page's rows (core/view THIS_PAGE).
	const view = viewForPage(asked as ViewConfig)
	const byId = new Map(fields.map((f) => [f.id, f]))
	const fixed = (items: FilterItem[]) => onePerRule(fixedDates(items, fields, kinds, now), fields, kinds)
	const keep = (r: FilterRule) => {
		const f = byId.get(r.field)
		return !!f && ruleApplies(r, fields, kinds) && (supports.filter?.(f, r.op) ?? true)
	}
	const prune = (items: FilterItem[]): FilterItem[] =>
		items.flatMap((x): FilterItem[] => {
			if (!isFilterGroup(x)) return keep(x) ? [x] : []
			const rules = prune(x.rules)
			return rules.length ? [{ ...x, rules }] : []
		})
	const own = prune(fixed(view.filters))
	const must = [...prune(fixed(view.scope ?? [])), ...prune(fixed((view.quickFilters ?? []) as FilterItem[]))]
	const filters = must.length ? [...must, ...(own.length ? [{ id: 'view', match: view.match, rules: own }] : [])] : own
	// With one item or none, all and any ask the same: kept as `all`, so the two don't fetch again.
	const match = must.length || filters.length < 2 ? 'all' : view.match
	const sorts = view.sorts.filter((s) => {
		const f = byId.get(s.field)
		return !!f && (supports.sort?.(f) ?? true)
	})
	const search = supports.search === false ? '' : view.search.trim()
	return { sorts: sorts.map(({ field, dir }) => ({ field, dir })), filters: strip(filters), match, search }
}

const DAY_TESTS = new Set(['is', 'before', 'after', 'on-or-before', 'on-or-after'])
/**
 * A filter with its date rules in fixed days, as a server takes them (the `filter` notes at the top
 * of this file): a day by name becomes the day it is on `now`'s local calendar, "is on or before" X
 * becomes "before" the day after X (and "on or after" "after" the day before), and "is relative to
 * today" (`within`) a span, like "is between" two days, becomes a group of "after" the day before
 * it starts and "before" the day after it ends.
 * Only the date type's own tests are touched (a field kind that spreads them in has them too); a
 * rule on a fixed date with "is", "is before" or "is after" is sent as it was.
 */
export function fixedDates(items: FilterItem[], fields: Field[], kinds?: KindDefs, now = new Date()): FilterItem[] {
	return items.map((x): FilterItem => {
		if (isFilterGroup(x)) return { ...x, rules: fixedDates(x.rules, fields, kinds, now) }
		const ff = fields.find((g) => g.id === x.field)
		const t = ff && x.through ? throughField(ff, x.through) : null
		const f = t ? t.field : x.through ? undefined : ff
		const op = f && typeOf(f, t ? t.kinds : kinds).ops.find((o) => o.id === x.op)
		if (!op || !TYPES.date.ops.includes(op)) return x
		const through = x.through ? { through: x.through } : {}
		const value = x.value ?? null
		if (op.id === 'within' || op.id === 'between') {
			const span = op.id === 'within' ? relativeSpan(value, now) : dateRange(value)
			if (!span) return x
			return { id: x.id, match: 'all', rules: [{ id: `${x.id}-from`, field: x.field, ...through, op: 'after', value: addDays(span[0], -1) }, { id: `${x.id}-to`, field: x.field, ...through, op: 'before', value: addDays(span[1], 1) }] }
		}
		if (!DAY_TESTS.has(op.id)) return x
		const named = relativeDay(value, now)
		const day = named ?? dayOf(value)
		if (!day) return x
		if (op.id === 'on-or-before') return { ...x, op: 'before', value: addDays(day, 1) }
		if (op.id === 'on-or-after') return { ...x, op: 'after', value: addDays(day, -1) }
		return named ? { ...x, value: named } : x
	})
}

/**
 * A filter with each choice or ref rule holding one value, as a server takes them (the `filter`
 * notes at the top of this file): a rule on several options (or a group of them, core/types'
 * choiceArgs) becomes a group, "any" of an "is" for each, or "all" of an "is not" for each. A rule
 * on one is sent with that one as its value.
 */
export function onePerRule(items: FilterItem[], fields: Field[], kinds?: KindDefs): FilterItem[] {
	return items.map((x): FilterItem => {
		if (isFilterGroup(x)) return { ...x, rules: onePerRule(x.rules, fields, kinds) }
		const ff = fields.find((g) => g.id === x.field)
		const t = ff && x.through ? throughField(ff, x.through) : null
		const f = t ? t.field : x.through ? undefined : ff
		const op = f && typeOf(f, t ? t.kinds : kinds).ops.find((o) => o.id === x.op)
		if (!f || !op || (op.arg !== 'choice' && op.arg !== 'ref') || isEmpty(x.value ?? null)) return x
		const picked = op.arg === 'choice' ? [...choiceArgs(f, x.value ?? null)] : Array.isArray(x.value) ? x.value : [String(x.value)]
		if (picked.length === 1) return { ...x, value: picked[0] }
		// A group of no options: nothing is in it.
		if (!picked.length) return { ...x, value: null }
		return { id: x.id, match: x.op === 'is-not' ? 'all' : 'any', rules: picked.map((value, i) => ({ id: `${x.id}-${i}`, field: x.field, ...(x.through ? { through: x.through } : {}), op: x.op, value })) }
	})
}

/** The filter without the view's own ids, so two queries that ask the same thing compare equal. */
function strip(items: FilterItem[]): FilterItem[] {
	return items.map((x, i): FilterItem => (isFilterGroup(x) ? { id: `g${i}`, match: x.match, rules: strip(x.rules) } : { id: `r${i}`, field: x.field, ...(x.through ? { through: x.through } : {}), op: x.op, ...(x.value == null ? {} : { value: x.value }) }))
}

/** A key for a query: the same key, the same rows. */
export const pageQueryKey = (q: PageQuery) => JSON.stringify([q.sorts, q.filters, q.match, q.search])

type RuleJSON = [field: string, op: string, value?: Value, through?: string]
type ItemJSON = RuleJSON | { m: 'all' | 'any'; r: ItemJSON[] }
const itemJSON = (x: FilterItem): ItemJSON => (isFilterGroup(x) ? { m: x.match, r: x.rules.map(itemJSON) } : x.through ? [x.field, x.op, x.value ?? null, x.through] : x.value == null ? [x.field, x.op] : [x.field, x.op, x.value])

/** A window of a query as the address's query string (the format at the top of this file). */
export function pageParams(req: PageRequest): URLSearchParams {
	const q = new URLSearchParams()
	q.set('offset', String(req.offset))
	q.set('limit', String(req.limit))
	if (req.sorts.length) q.set('sort', req.sorts.map((s) => (s.dir === 'desc' ? '-' : '') + s.field).join(','))
	if (req.filters.length) {
		q.set('filter', JSON.stringify(req.filters.map(itemJSON)))
		if (req.match === 'any') q.set('match', 'any')
	}
	if (req.search) q.set('q', req.search)
	return q
}

/** How deep a filter read from an address may nest; deeper groups are left out. */
const MAX_DEPTH = 6

/**
 * Reads a window back from its query string (a JavaScript server's side of `pageParams`). With
 * `fields`, sorts and rules on fields it doesn't have are left out. `maxLimit` caps the window.
 */
export function readPageParams(params: URLSearchParams | string, opts: { fields?: Field[]; maxLimit?: number } = {}): PageRequest {
	const q = typeof params === 'string' ? new URLSearchParams(params) : params
	const has = (id: string) => !opts.fields || opts.fields.some((f) => f.id === id)
	const int = (s: string | null, d: number) => {
		const n = Math.floor(Number(s))
		return Number.isFinite(n) && n >= 0 ? n : d
	}
	const max = opts.maxLimit ?? 500
	const sorts: SortRule[] = (q.get('sort') ?? '')
		.split(',')
		.filter(Boolean)
		.map((s) => ({ field: s.replace(/^-/, ''), dir: s.startsWith('-') ? ('desc' as const) : ('asc' as const) }))
		.filter((s) => has(s.field))
	let raw: unknown = []
	try {
		raw = JSON.parse(q.get('filter') ?? '[]')
	} catch {
		raw = []
	}
	const item = (x: unknown, level: number): FilterItem[] => {
		if (Array.isArray(x)) {
			if (typeof x[0] !== 'string' || typeof x[1] !== 'string' || !has(x[0])) return []
			return [{ id: newId('filter'), field: x[0], op: x[1], value: (x[2] as Value) ?? null }]
		}
		if (!x || typeof x !== 'object' || level >= MAX_DEPTH) return []
		const g = x as { m?: unknown; r?: unknown }
		const rules = (Array.isArray(g.r) ? g.r : []).flatMap((y) => item(y, level + 1))
		return rules.length ? [{ id: newId('group'), match: g.m === 'any' ? 'any' : 'all', rules }] : []
	}
	return {
		offset: int(q.get('offset'), 0),
		limit: Math.min(max, Math.max(1, int(q.get('limit'), 100))),
		sorts,
		filters: (Array.isArray(raw) ? raw : []).flatMap((x) => item(x, 1)),
		match: q.get('match') === 'any' ? 'any' : 'all',
		search: (q.get('q') ?? '').trim(),
	}
}

/**
 * Answers a window from a source that holds every row, as the views would have shown them: the
 * reference for a server (and the catalog's fake one). Each row carries every field's value.
 */
export function answerPage(source: DataSource, req: PageRequest): PageAnswer {
	const view = makeView(source.fields, { sorts: req.sorts, filters: req.filters, match: req.match, search: req.search })
	const { rows } = runQuery(source, view)
	const window = rows.slice(req.offset, req.offset + req.limit)
	return {
		total: rows.length,
		rows: window.map((id) => ({ id, values: Object.fromEntries(source.fields.map((f) => [f.id, source.cell(id, f.id).value])) })),
	}
}

// -------------------------------------------------------------------------------------------------
// Positional rows (DataSource.total, rowAt, positionOf): what a paged source holds, by position.

/** A stand-in row's id starts with this, then its position in the query. */
export const PENDING_ROW = '\u0001row:'
/** The stand-in id for position `i` (made when asked: only the drawn ones ever are). */
export const pendingRowId = (i: number) => PENDING_ROW + i
/** Whether an id is a stand-in's. */
export const isPendingRow = (id: string) => id.startsWith(PENDING_ROW)
/** The position a stand-in id stands at, or -1 for any other id. */
export const pendingRowAt = (id: string): number => (isPendingRow(id) ? Number(id.slice(PENDING_ROW.length)) : -1)

/**
 * Where each held row sits, from the windows held (page number → its rows): `pageSize` rows a
 * page. A row the server moved between two windows' answers shows once, at the first place met
 * in page order; its other place is a stand-in. Costs the rows held, never the query's length.
 */
export class HeldIndex {
	readonly pos = new Map<string, number>()
	readonly order: string[] = []
	constructor(pages: Iterable<[number, readonly { id: string }[]]>, pageSize: number, total: number) {
		const sorted = [...pages].sort((a, b) => a[0] - b[0])
		for (const [p, rows] of sorted)
			for (let j = 0; j < rows.length; j++) {
				const i = p * pageSize + j
				if (i >= total) break
				const id = rows[j].id
				if (this.pos.has(id)) continue
				this.pos.set(id, i)
				this.order.push(id)
			}
	}
}

/**
 * A positional source's rows as a RowOrder (core/model): `total` long, a held row's id where it's
 * held and a stand-in's elsewhere. Made once a source; reads through to it, so it's always current.
 */
export function positionalOrder(s: { readonly total?: number | null; rowAt(i: number): string | undefined; positionOf(id: string): number }) {
	return {
		get length() {
			return s.total ?? 0
		},
		at: (i: number) => s.rowAt(i) ?? pendingRowId(i),
		indexOf(id: string) {
			const p = pendingRowAt(id)
			if (p < 0) return s.positionOf(id)
			return p < (s.total ?? 0) && s.rowAt(p) === undefined ? p : -1
		},
		/** Marks it as positional: the selection's select all means every row the query matches. */
		positional: true as const,
	}
}

/**
 * A view's rows and then `toCome` stand-ins, for rows still on their way to a source filling in
 * parts (DataSource `loading`, `total`), as a RowOrder: the same stand-ins a positional source
 * draws where it holds no row, so the count and the scrollbar are the whole load's from the start.
 * Marked positional, for the views to draw it from the count; `held` is its rows, which select all
 * takes (rows that come after aren't selected, as with any list of rows).
 */
export function comingOrder(rows: readonly string[], toCome: number) {
	const n = rows.length
	let place: ((id: string) => number) | null = null
	return {
		length: n + toCome,
		at: (i: number) => (i < n ? rows[i] : pendingRowId(i)),
		indexOf(id: string) {
			const p = pendingRowAt(id)
			if (p < 0) return (place ??= placeOf(rows))(id)
			return p >= n && p < n + toCome ? p : -1
		},
		positional: true as const,
		held: rows,
	}
}
