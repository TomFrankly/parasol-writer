/**
 * A query source's protocol (sources/query.svelte.ts): what a view asks a database for and how the
 * answer comes back, as plain TypeScript a server, a desktop shell or a worker can use too. Where
 * core/paged asks for one window of a flat list, this asks for everything one view state needs in
 * one round trip: the total, the groups with their counts, the windows of rows near the screen
 * (in each group), the names of the records their relations point at, and the column summaries.
 *
 *   POST /api/query  { db, query, group, fields, windows: [{ group, offset, limit }] }
 *   → { total, groups: [{ key, label, count }], windows: [{ rows: [{ id, values }] }], labels: { 'move:33': 'Tackle' } }
 *
 * `core/sql.ts` answers it from SQLite; `answerFromSource` answers it from a source that holds every
 * row, as the views would have shown them: the reference a server is tested against.
 */
import { groupLimit } from './group-limit'
import type { Hue } from '@parasolui/tokens/hues'
import type { PictureValue } from './picture'
import type { DataSource, Edit, Field, Value } from './model'
import type { GroupOrder, GroupRule, ViewConfig } from './view'
import { pageQueryOf, type PageQuery, type PageRow, type PagedSupports } from './paged'
import { makeView } from './view'
import { runQuery, rowCount } from './query'
import { NO_GROUP, typeOf } from './types'
import { summarize } from './summary'
import { refInfo } from './refs'

/** How a query source groups its rows: the view's group rule, less what's only the view's (collapsed groups). */
export type QueryGroupRule = {
	field: string
	hideEmpty?: boolean
	keepEmpty?: boolean
	order?: GroupOrder
	noValue?: 'first' | 'last'
	/** A filter or search narrows the rows of a layout that drops the groups it emptied (core/query's makeGroups). */
	narrowed?: boolean
	/** A date property's groups (GroupRule.dateBy) and their week start (GroupRule.mondays). */
	dateBy?: GroupRule['dateBy']
	mondays?: boolean
}

/** One window of rows: `limit` from `offset` in the query's order, in one group (its key) or in the whole query. */
export type QueryWindow = {
	group?: string
	offset: number
	limit: number
	/** Where the window before it ended (QueryAnswer's `next`): the server reads on from there (keyset) instead of skipping `offset` rows. */
	after?: unknown[]
}

export type QueryRequest = {
	/** Which database (table). */
	db: string
	query: PageQuery
	group?: QueryGroupRule | null
	/** The fields whose values to send; left out, every field. */
	fields?: string[]
	/** The most values to send of a field that holds a list (a relation to thousands of rows): the window draws a cell, not the list. Left out, all. */
	cap?: number
	/** Whether to count the rows (true when left out). */
	count?: boolean
	/** Whether to send the groups (true when left out, with a group rule). */
	groups?: boolean
	windows?: QueryWindow[]
	/**
	 * Rows of every group at once, for a view that shows its groups side by side or one under another
	 * (a board, a grouped table): the first `limit` rows of each group in the query's order, or
	 * `limits[key]` of that one; none of a group in `skip` (a folded one). The groups aren't known
	 * before the answer, so `windows` can't name them. Answered in `groupRows`, by group key.
	 */
	perGroup?: { limit: number; limits?: Record<string, number>; skip?: string[] }
	/** Whether to send the names of the records the rows point at (true when left out). */
	labels?: boolean
	/** Column summaries to work out over every row the query matches (Notion's calculations). */
	summaries?: { field: string; kind: string }[]
	/** The viewer's time, ISO: named days ("today") and spans are worked out on it. */
	now?: string
}

export type QueryGroupHead = { key: string; label: string; hue?: Hue; count: number; measure?: string }

export type QueryAnswer = {
	total: number
	groups?: QueryGroupHead[]
	windows: { rows: PageRow[]; next?: unknown[] }[]
	/** With `perGroup`: each group's first rows, by its key. */
	groupRows?: Record<string, PageRow[]>
	/** The names of the records the rows' relations point at, by id. */
	labels: Record<string, string>
	summaries?: Record<string, string>
	/** How long the database took, ms (not counting the trip). */
	ms?: number
}

/** Whole rows by id, every value uncapped (a row's page), with its body when asked. */
export type RecordRequest = { db: string; ids: string[]; body?: boolean }
export type RecordAnswer = { rows: PageRow[]; labels: Record<string, string>; bodies?: Record<string, unknown> }

/** Edits to values, as one step. The answer has each touched row's new values. */
export type WriteRequest = { db: string; edits: Edit[] }
export type WriteAnswer = { rows: PageRow[]; labels: Record<string, string> }

/** A row's page, saved whole. */
export type BodyWrite = { db: string; row: string; doc: unknown }
/** A property's settings changed (`updateField`): the whole field as it is now, and what changed. */
export type FieldWrite = { db: string; field: Field; patch: Partial<Omit<Field, 'id'>> }
/**
 * A picture put in a row (`putImage`): an uploaded file to store, a picture value as it is (one
 * picked or reframed), or null to take it away. The answer is the value the row keeps.
 */
export type ImageWrite = { db: string; row: string; field: string; file: Blob | PictureValue | null }

/** The query a view asks of a query source: its page query, its group rule and the fields it draws. */
export function queryOfView(view: ViewConfig, fields: Field[], supports: PagedSupports = {}, kinds?: Parameters<typeof pageQueryOf>[3], now = new Date()): Pick<QueryRequest, 'query' | 'group'> {
	const query = pageQueryOf(view, fields, supports, kinds, now)
	const g = view.group && view.kind !== 'calendar' && view.kind !== 'graph' ? fields.find((f) => f.id === view.group!.field) : undefined
	const narrowed = (query.filters.length > 0 || !!query.search) && view.kind !== 'board'
	const group: QueryGroupRule | null = g && view.group ? { field: g.id, hideEmpty: view.group.hideEmpty, keepEmpty: view.group.keepEmpty, order: view.group.order, noValue: view.group.noValue, dateBy: view.group.dateBy, mondays: view.group.mondays, narrowed } : null
	return { query, group }
}

/** A key for what a request's rows depend on (not its windows): the same key, the same rows. */
/** The most rows one window (QueryWindow) holds; a longer run of rows is asked for in several. */
export const WINDOW_MAX = 5000

export const requestKey = (r: Pick<QueryRequest, 'db' | 'query' | 'group' | 'fields' | 'cap'>) => JSON.stringify([r.db, r.query.sorts, r.query.filters, r.query.match, r.query.search, r.group ?? null, r.fields ?? null, r.cap ?? null])

const idsOf = (v: Value): string[] => (Array.isArray(v) ? (v as string[]) : typeof v === 'string' && v ? [v] : [])

/**
 * Answers a request from a source that holds every row, as the views show it (runQuery): the
 * reference a server is tested against, and a fake server for a test or a catalog example.
 */
export function answerFromSource(source: DataSource, req: QueryRequest): QueryAnswer {
	const view = makeView(source.fields, { sorts: req.query.sorts, filters: req.query.filters, match: req.query.match, search: req.query.search })
	if (req.group) view.group = { field: req.group.field, collapsed: [], hideEmpty: req.group.hideEmpty, keepEmpty: req.group.keepEmpty, order: req.group.order, noValue: req.group.noValue, dateBy: req.group.dateBy, mondays: req.group.mondays }
	// A board keeps its groups when narrowed; a list drops the ones a filter emptied.
	view.kind = req.group?.narrowed === false && (req.query.filters.length || req.query.search) ? 'board' : 'list'
	const r = runQuery(source, view)
	const fields = req.fields ? source.fields.filter((f) => req.fields!.includes(f.id)) : source.fields
	const labels: Record<string, string> = {}
	const rowOf = (id: string): { id: string; values: Record<string, Value> } => {
		const values: Record<string, Value> = {}
		for (const f of fields) {
			let v = source.cell(id, f.id).value
			if (Array.isArray(v) && req.cap !== undefined && v.length > req.cap) v = v.slice(0, req.cap) as Value
			values[f.id] = v
			if (f.type === 'ref') for (const ref of idsOf(v)) labels[ref] = refInfo(ref).name
		}
		return { id, values }
	}
	const rowsIn = (key?: string) => (key === undefined ? r.rows : (r.groups?.find((g) => g.key === key)?.rows ?? []))
	const windows = (req.windows ?? []).map((w) => ({ rows: rowsIn(w.group).slice(w.offset, w.offset + w.limit).map(rowOf) }))
	const groupRows = req.perGroup && r.groups ? Object.fromEntries(r.groups.filter((g) => !req.perGroup!.skip?.includes(g.key)).map((g) => [g.key, g.rows.slice(0, groupLimit(req.perGroup!, g.key)).map(rowOf)])) : undefined
	const groups = r.groups && req.groups !== false ? r.groups.map((g) => ({ key: g.key, label: g.label, ...(g.hue ? { hue: g.hue } : {}), count: rowCount(g), ...(g.measure ? { measure: g.measure } : {}) })) : undefined
	const summaries = req.summaries?.length
		? Object.fromEntries(
				req.summaries.flatMap((s) => {
					const f = source.fields.find((x) => x.id === s.field)
					return f ? [[`${s.field}:${s.kind}`, summarize(source, r.rows, f, s.kind)]] : []
				}),
			)
		: undefined
	return { total: r.rows.length, ...(groups ? { groups } : {}), windows, ...(groupRows ? { groupRows } : {}), labels, ...(summaries ? { summaries } : {}) }
}

/** Whether a field's values are a list (a multi-choice, a relation to several rows). */
export const isList = (f: Field) => f.type === 'multi' || (f.type === 'ref' && !!f.many)

/** The group key a value falls in, as the views' groups have it ('' for none). */
export const groupKeysOf = (v: Value, f: Field, kinds?: Parameters<typeof typeOf>[1]) => {
	const keys = typeOf(f, kinds).groups(v, f)
	return keys.length ? keys.map((k) => k.key) : [NO_GROUP]
}
