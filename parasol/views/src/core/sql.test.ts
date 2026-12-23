// @vitest-environment node
/**
 * The SQL layer against the views' own query: the same rows, filtered, searched, sorted and
 * grouped by random views, must come back the same from SQLite (core/sql) as from runQuery over the
 * rows in memory (core/remote-query's answerFromSource), for every filter op of every type.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { DatabaseSync, type StatementSync } from 'node:sqlite'
import type { DataSource, Field, Value } from './model'
import type { FilterItem, FilterRule, SortRule } from './view'
import { groupBy, makeView } from './view'
import { setRefResolver } from './refs'
import { TYPES, groupable } from './types'
import { answerFromSource, queryOfView, type QueryRequest } from './remote-query'
import { addField, answerQuery, answerRecords, createTable, dropField, fillField, refreshSearch, insertRows, namesResolver, rebuildSearch, SHARED_TABLES, sortIndex, explainQuery, planWants, writeEdits, type SqlConn, type SqlTable, type SqlValue } from './sql'

/** A small seeded random, so a failure can be run again. */
function rng(seed: number) {
	let s = seed >>> 0
	return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32)
}

const FIELDS: Field[] = [
	{ id: 'name', name: 'Name', type: 'text', primary: true },
	{ id: 'note', name: 'Note', type: 'text' },
	{ id: 'n', name: 'N', type: 'number' },
	{ id: 'x', name: 'X', type: 'number', unit: 'kg' },
	{ id: 'day', name: 'Day', type: 'date' },
	{ id: 'status', name: 'Status', type: 'choice', optionGroups: [{ id: 'open', label: 'Open' }], options: [{ id: 'todo', label: 'To do', group: 'open' }, { id: 'doing', label: 'Doing', group: 'open' }, { id: 'done', label: 'Done' }] },
	{ id: 'tags', name: 'Tags', type: 'multi', options: [{ id: 'a', label: 'Alpha' }, { id: 'b', label: 'Beta' }, { id: 'g', label: 'Gamma' }, { id: 'd', label: 'Délta' }] },
	{ id: 'ok', name: 'OK', type: 'checkbox' },
	{ id: 'link', name: 'Link', type: 'url' },
	{ id: 'pic', name: 'Picture', type: 'image' },
	{ id: 'owner', name: 'Owner', type: 'ref', refKinds: ['person'] },
	{ id: 'team', name: 'Team', type: 'ref', refKinds: ['person'], many: true },
]

const PEOPLE = ['Ada', 'Bob', 'Çelik', 'dana', 'Émile', 'Fay', 'Gus', 'hal 9', 'Ivy 10', 'Jo 2']
const names = new Map(PEOPLE.map((n, i) => [`person:${i}`, n]))
const WORDS = ['apple', 'Apple', 'banana', 'Ça va', 'éclair', 'Zebra', 'item 2', 'item 10', 'item 1', '', 'x_y%z', 'naïve']

function makeRows(n: number, seed: number) {
	const r = rng(seed)
	const pick = <T,>(xs: T[]) => xs[Math.floor(r() * xs.length)]
	const maybe = <T,>(v: T, p = 0.2): T | null => (r() < p ? null : v)
	const ref = () => (r() < 0.05 ? 'person:99' : `person:${Math.floor(r() * PEOPLE.length)}`)
	return Array.from({ length: n }, (_, i) => {
		const values: Record<string, Value> = {
			name: maybe(`${pick(WORDS)} ${i % 7}`, 0.05),
			note: maybe(pick(WORDS), 0.3),
			n: maybe(Math.floor(r() * 20) - 5, 0.2),
			x: maybe(Math.round(r() * 1000) / 10, 0.3),
			day: maybe(`2026-0${1 + Math.floor(r() * 9)}-1${Math.floor(r() * 9)}`, 0.3),
			status: maybe(pick(['todo', 'doing', 'done']), 0.2),
			tags: r() < 0.25 ? [] : [...new Set([pick(['a', 'b', 'g', 'd']), pick(['a', 'b', 'g', 'd'])])],
			ok: r() < 0.1 ? null : r() < 0.5,
			link: maybe(`https://example.com/${pick(WORDS)}`, 0.4),
			pic: maybe({ src: `./p/${i}.png`, title: 'p' } as Value, 0.5),
			owner: maybe(ref(), 0.2),
			team: r() < 0.3 ? [] : [...new Set([ref(), ref(), ref()])],
		}
		return { id: String(i + 1), values }
	})
}

/** A source over plain rows (what the views query in memory). */
function memorySource(rows: { id: string; values: Record<string, Value> }[], fields = FIELDS): DataSource {
	const byId = new Map(rows.map((r) => [r.id, r.values]))
	return {
		fields,
		rows: rows.map((r) => r.id),
		can: {},
		cell: (row, f) => {
			const v = byId.get(row)?.[f] ?? null
			return { value: v, origin: v === null ? 'none' : 'typed' }
		},
		write: () => {},
		writeText: () => {},
	}
}

/** Rows every `all` has read back: the random views' measure of work (see SLICE). */
let rowsRead = 0

function nodeConn(db: DatabaseSync): SqlConn {
	const cache = new Map<string, StatementSync>()
	const st = (sql: string) => {
		let s = cache.get(sql)
		if (!s) cache.set(sql, (s = db.prepare(sql)))
		return s
	}
	return {
		all: (sql, p = []) => {
			const rows = st(sql).all(...(p as SqlValue[] as never[]))
			rowsRead += rows.length
			return rows as never
		},
		get: (sql, p = []) => st(sql).get(...(p as never[])) as never,
		run: (sql, p = []) => st(sql).run(...(p as never[])),
		exec: (sql) => db.exec(sql),
	}
}

/** The people refs point at, with fields of their own: what a filter through a relation tests. */
const PEOPLE_FIELDS: Field[] = [
	{ id: 'name', name: 'Name', type: 'text', primary: true },
	{ id: 'age', name: 'Age', type: 'number' },
	{ id: 'role', name: 'Role', type: 'choice', options: [{ id: 'dev', label: 'Dev' }, { id: 'pm', label: 'PM' }, { id: 'ops', label: 'Ops' }] },
	{ id: 'active', name: 'Active', type: 'checkbox' },
	{ id: 'since', name: 'Since', type: 'date' },
	{ id: 'skills', name: 'Skills', type: 'multi', options: [{ id: 'go', label: 'Go' }, { id: 'ts', label: 'TS' }] },
]
const PEOPLE_ROWS = PEOPLE.map((name, i) => ({
	id: String(i),
	values: { name, age: i % 4 === 3 ? null : 20 + i * 3, role: i % 5 === 4 ? null : (['dev', 'pm', 'ops'] as const)[i % 3], active: i % 3 === 0 ? null : i % 2 === 0, since: i % 4 === 1 ? null : `2025-0${1 + (i % 9)}-10`, skills: i % 3 === 0 ? [] : i % 3 === 1 ? ['go'] : ['go', 'ts'] } as Record<string, Value>,
}))
const PT: SqlTable = { key: 'people', kind: 'person', fields: PEOPLE_FIELDS }
const T: SqlTable = { key: 'things', kind: 'thing', fields: FIELDS, related: (k) => (k === 'person' ? PT : null) }
const peopleById = new Map(PEOPLE_ROWS.map((r) => [r.id, r.values]))
const PEOPLE_SOURCE = { fields: PEOPLE_FIELDS, cell: (row: string, f: string) => { const p = peopleById.get(row); return p ? { value: p[f] ?? null } : null } }
let db: DatabaseSync
let conn: SqlConn
const ROWS = makeRows(400, 7)
const mem = memorySource(ROWS)

beforeAll(() => {
	db = new DatabaseSync(':memory:')
	conn = nodeConn(db)
	for (const s of SHARED_TABLES) db.exec(s)
	for (const [ref, name] of names) conn.run('INSERT INTO names (ref, kind, name, lname) VALUES (?, ?, ?, ?)', [ref, 'person', name, name.toLowerCase()])
	// One resolver for both sides, over the same names: the server's, as the app's would be.
	setRefResolver({ ...namesResolver(conn), related: (k) => (k === 'person' ? PEOPLE_SOURCE : null) })
	for (const s of createTable(PT)) db.exec(s)
	insertRows(conn, PT, PEOPLE_ROWS)
	for (const s of createTable(T)) db.exec(s)
	db.exec('BEGIN')
	insertRows(conn, T, ROWS)
	rebuildSearch(conn, T)
	db.exec('COMMIT')
})
afterAll(() => {
	setRefResolver(null)
	db.close()
})

/** A random rule on a random field, with a value its op takes (drawn from the data, mostly). */
function randomRule(r: () => number, i: number): FilterRule {
	const pick = <T,>(xs: T[]) => xs[Math.floor(r() * xs.length)]
	if (r() < 0.2) return throughRule(r, i, pick)
	const f = pick(FIELDS)
	const op = pick(TYPES[f.type].ops)
	const row = pick(ROWS).values
	let value: Value = null
	const sub = (s: string) => {
		const a = Math.floor(r() * s.length)
		return s.slice(a, a + 1 + Math.floor(r() * 4))
	}
	if (op.arg === 'text') value = f.type === 'ref' ? (r() < 0.5 ? pick([...names.keys(), 'person:99']) : sub(pick(PEOPLE))) : sub(String(row[f.id] ?? pick(WORDS)) || 'a').toUpperCase()
	else if (op.arg === 'number') value = Math.floor(r() * 20) - 5
	else if (op.arg === 'choice') {
		// One option, a list of them, or a whole group of options.
		const one = () => pick(f.options!.map((o) => o.id))
		const k = r()
		value = k < 0.5 ? one() : k < 0.8 ? [...new Set([one(), one()])] : k < 0.9 && f.optionGroups ? [`group:${f.optionGroups[0].id}`] : []
	} else if (op.arg === 'ref') {
		// Things picked by id, a name typed before refs were picked from a list, or nothing.
		const one = () => (r() < 0.7 ? pick([...names.keys(), 'person:99', 'PERSON:99']) : pick(PEOPLE).toUpperCase())
		const k = r()
		value = k < 0.4 ? one() : k < 0.9 ? [...new Set([one(), one()])] : []
	} else if (op.arg === 'date') value = op.id === 'between' ? pick(['2026-03-01/2026-06-15', '2026-08-15/2026-02-11', 'nope']) : op.id === 'within' ? pick(['past:2:month', 'next:1:week', 'this:month']) : r() < 0.2 ? pick(['today', 'one_week_ago']) : `2026-0${1 + Math.floor(r() * 9)}-15`
	return { id: `r${i}`, field: f.id, op: op.id, value }
}

/** A rule through Owner or Team on one of the people's fields, with a value its op takes. */
function throughRule(r: () => number, i: number, pick: <T>(xs: T[]) => T): FilterRule {
	const ref = pick(['owner', 'team'])
	const f = pick(PEOPLE_FIELDS)
	const op = pick(TYPES[f.type].ops)
	let value: Value = null
	if (op.arg === 'text') value = pick(['a', 'DA', 'émi', 'x', '9'])
	else if (op.arg === 'number') value = pick([20, 29, 35, 41])
	else if (op.arg === 'choice') value = r() < 0.6 ? pick(f.options!.map((o) => o.id)) : f.options!.slice(0, 2).map((o) => o.id)
	else if (op.arg === 'date') value = op.id === 'between' ? '2025-02-01/2025-06-30' : op.id === 'within' ? 'past:1:year' : '2025-04-10'
	return { id: `t${i}`, field: ref, through: f.id, op: op.id, value }
}

function randomFilters(r: () => number, depth = 0): FilterItem[] {
	const n = Math.floor(r() * 3)
	return Array.from({ length: n }, (_, i) => (depth < 2 && r() < 0.25 ? { id: `g${depth}${i}`, match: r() < 0.5 ? ('any' as const) : ('all' as const), rules: randomFilters(r, depth + 1) } : randomRule(r, i)))
}

function randomSorts(r: () => number): SortRule[] {
	const n = Math.floor(r() * 3)
	return Array.from({ length: n }, () => ({ field: FIELDS[Math.floor(r() * FIELDS.length)].id, dir: r() < 0.5 ? ('asc' as const) : ('desc' as const) }))
}

function randomSearch(r: () => number): string {
	if (r() < 0.6) return ''
	const s = ['app', 'a', 'éc', 'ITEM 1', 'ç', 'Ada', 'x_y', '%', 'dél', 'kg', 'yes', '2026', 'no', '1']
	return s[Math.floor(r() * s.length)]
}

const ids = (rows: { id: string }[]) => rows.map((x) => x.id)

/** The 400 random views, drawn up front from one seed, so each test below checks its own slice of them. */
const RANDOM_VIEWS = (() => {
	const r = rng(42)
	return Array.from({ length: 400 }, () => {
		const view = makeView(FIELDS, { filters: randomFilters(r), match: r() < 0.5 ? 'all' : 'any', sorts: randomSorts(r), search: randomSearch(r), kind: r() < 0.2 ? 'board' : 'table' })
		const grouped = r() < 0.5
		if (grouped) {
			const gs = FIELDS.filter(groupable)
			const gf = gs[Math.floor(r() * gs.length)]
			view.group = { field: gf.id, collapsed: [], hideEmpty: r() < 0.3, keepEmpty: r() < 0.3, noValue: r() < 0.3 ? 'first' : undefined, order: r() < 0.5 ? { by: (['default', 'name', 'count', 'summary'] as const)[Math.floor(r() * 4)], dir: r() < 0.5 ? 'desc' : 'asc', field: 'n', kind: (['sum', 'avg', 'min', 'max', 'count', 'filled'] as const)[Math.floor(r() * 6)] } : undefined }
		}
		return view
	})
})()

/**
 * Views per test. Each test stays far under the 5 s timeout on a busy CI runner, which runs this work
 * two to four times slower than a laptop. A slice of 50 reads back 15,000 to 24,000 rows, about 0.2 s
 * on a laptop. WORK_BUDGET caps the rows one slice may read, so a change that makes the views cost
 * more (more rows, more groups, more checks per view) fails here by count, on every run, before it
 * nears the timeout. If it does, make SLICE smaller rather than the budget bigger.
 */
const SLICE = 50
const WORK_BUDGET = 25_000

describe('core/sql answers as runQuery does', () => {
	for (let from = 0; from < RANDOM_VIEWS.length; from += SLICE) it(`random views ${from + 1}–${from + SLICE}: totals, order and groups`, () => {
		const now = new Date('2026-04-10T12:00:00')
		const before = rowsRead
		for (let n = from; n < from + SLICE; n++) {
			const view = RANDOM_VIEWS[n]
			const { query, group } = queryOfView(view, FIELDS, {}, undefined, now)
			const req: QueryRequest = { db: 'things', query, group, now: now.toISOString(), windows: [{ offset: 0, limit: 1000 }] }
			const want = answerFromSource(mem, req)
			const got = answerQuery(conn, T, req)
			const ctx = JSON.stringify({ n, filters: view.filters, match: view.match, sorts: view.sorts, search: view.search, group: view.group })
			expect(got.total, ctx).toBe(want.total)
			if (!group) expect(ids(got.windows[0].rows), ctx).toEqual(ids(want.windows[0].rows))
			else {
				expect(got.groups?.map((g) => [g.key, g.label, g.count]), ctx).toEqual(want.groups?.map((g) => [g.key, g.label, g.count]))
				// Each group's rows, in order.
				const per: QueryRequest = { ...req, windows: want.groups!.map((g) => ({ group: g.key, offset: 0, limit: 1000 })) }
				expect(answerQuery(conn, T, per).windows.map((w) => ids(w.rows)), ctx).toEqual(answerFromSource(mem, per).windows.map((w) => ids(w.rows)))
				// …and every group's first rows at once (perGroup), one group longer and one folded.
				const keys = want.groups!.map((g) => g.key)
				const at: QueryRequest = { ...req, windows: [], perGroup: { limit: 3, limits: keys.length ? { [keys[0]]: 7 } : {}, skip: keys.slice(1, 2) } }
				const rowsOf = (a: { groupRows?: Record<string, { id: string }[]> }) => Object.fromEntries(Object.entries(a.groupRows ?? {}).map(([k, rows]) => [k, ids(rows)]))
				expect(rowsOf(answerQuery(conn, T, at)), ctx).toEqual(rowsOf(answerFromSource(mem, at)))
			}
		}
		expect(rowsRead - before, 'rows this slice read back: see SLICE').toBeLessThanOrEqual(WORK_BUDGET)
	})

	it('groups dates by Relative, Day, Week, Month and Year as runQuery does, and each group holds its rows', () => {
		for (const dateBy of ['relative', 'day', 'week', 'month', 'year'] as const) {
			for (const mondays of [false, true]) {
				const group = { field: 'day', dateBy, mondays }
				const req: QueryRequest = { db: 'things', query: { sorts: [], filters: [] as FilterItem[], match: 'all', search: '' }, group, windows: [{ offset: 0, limit: 1000 }] }
				const want = answerFromSource(mem, req)
				const got = answerQuery(conn, T, req)
				expect(got.groups?.map((g) => [g.key, g.label, g.count]), dateBy).toEqual(want.groups?.map((g) => [g.key, g.label, g.count]))
				const per: QueryRequest = { ...req, windows: want.groups!.map((g) => ({ group: g.key, offset: 0, limit: 1000 })) }
				expect(answerQuery(conn, T, per).windows.map((w) => ids(w.rows)), dateBy).toEqual(answerFromSource(mem, per).windows.map((w) => ids(w.rows)))
			}
		}
	})

	it('values, labels and caps come back as the source holds them', () => {
		const req: QueryRequest = { db: 'things', query: { sorts: [{ field: 'n', dir: 'asc' as const }], filters: [] as FilterItem[], match: 'all', search: '' }, cap: 2, windows: [{ offset: 10, limit: 30 }] }
		const got = answerQuery(conn, T, req)
		const want = answerFromSource(mem, req)
		// Empty text is stored as nothing.
		const norm = (rows: { id: string; values: Record<string, Value> }[]) => rows.map((x) => ({ ...x, values: Object.fromEntries(Object.entries(x.values).map(([k, v]) => [k, v === '' ? null : v])) }))
		expect(norm(got.windows[0].rows)).toEqual(norm(want.windows[0].rows))
		expect(got.labels).toEqual(Object.fromEntries(Object.entries(want.labels).filter(([k]) => names.has(k))))
	})

	it('reads on from the last window (keyset) as from an offset', () => {
		for (const sorts of [[], [{ field: 'n', dir: 'desc' }], [{ field: 'name', dir: 'asc' }, { field: 'x', dir: 'desc' }], [{ field: 'owner', dir: 'asc' }]] as SortRule[][]) {
			const q = { sorts, filters: [] as FilterItem[], match: 'all' as const, search: '' }
			const first = answerQuery(conn, T, { db: 'things', query: q, windows: [{ offset: 0, limit: 50 }] }).windows[0]
			const byOffset = answerQuery(conn, T, { db: 'things', query: q, windows: [{ offset: 50, limit: 50 }] }).windows[0]
			const byKey = answerQuery(conn, T, { db: 'things', query: q, windows: [{ offset: 50, limit: 50, after: first.next }] }).windows[0]
			expect(ids(byKey.rows)).toEqual(ids(byOffset.rows))
		}
	})

	it('summaries match the views’ own', () => {
		const summaries = [
			{ field: 'n', kind: 'sum' }, { field: 'n', kind: 'avg' }, { field: 'x', kind: 'min' }, { field: 'x', kind: 'max' }, { field: 'note', kind: 'filled' }, { field: 'note', kind: 'empty' },
			{ field: 'note', kind: 'filled%' }, { field: 'status', kind: 'unique' }, { field: 'ok', kind: 'checked' }, { field: 'ok', kind: 'checked%' }, { field: 'name', kind: 'count' }, { field: 'day', kind: 'earliest' }, { field: 'day', kind: 'latest' },
		]
		const req: QueryRequest = { db: 'things', query: { sorts: [], filters: [{ id: 'a', field: 'status', op: 'is', value: 'todo' }], match: 'all', search: '' }, summaries }
		expect(answerQuery(conn, T, req).summaries).toEqual(answerFromSource(mem, req).summaries)
	})

	it('a write changes the value, its order and its search text', () => {
		const before = answerRecords(conn, T, { db: 'things', ids: ['5'] }).rows[0]
		db.exec('BEGIN')
		writeEdits(conn, T, { db: 'things', edits: [{ row: '5', field: 'name', value: 'Aardvark zzqq' }, { row: '5', field: 'tags', value: ['g'] }] })
		db.exec('COMMIT')
		const q = (search: string, sorts: SortRule[] = []) => answerQuery(conn, T, { db: 'things', query: { sorts, filters: [], match: 'all', search }, windows: [{ offset: 0, limit: 3 }] })
		expect(ids(q('zzqq').windows[0].rows)).toEqual(['5'])
		expect(q('zzqq').total).toBe(1)
		// Where it now sorts is where the views would put it.
		const edited = memorySource(ROWS.map((x) => (x.id === '5' ? { ...x, values: { ...x.values, name: 'Aardvark zzqq', tags: ['g'] } } : x)))
		const sorted = { db: 'things', query: { sorts: [{ field: 'name', dir: 'asc' as const }], filters: [] as FilterItem[], match: 'all' as const, search: '' }, windows: [{ offset: 0, limit: 400 }] }
		expect(ids(answerQuery(conn, T, sorted).windows[0].rows)).toEqual(ids(answerFromSource(edited, sorted).windows[0].rows))
		expect(answerRecords(conn, T, { db: 'things', ids: ['5'] }).rows[0].values.tags).toEqual(['g'])
		db.exec('BEGIN')
		writeEdits(conn, T, { db: 'things', edits: [{ row: '5', field: 'name', value: before.values.name }, { row: '5', field: 'tags', value: before.values.tags }] })
		db.exec('COMMIT')
		expect(q('zzqq').total).toBe(0)
	})

	it('writes rank new values through the rank index: after many, every sort is still the views’ own', () => {
		const r = rng(7)
		const rows = ROWS.map((x) => ({ id: x.id, values: { ...x.values } }))
		const fresh = ['Aaa', 'zzz', 'item 3', 'item 11', 'Éclair 2', 'banana split', 'apple', 'Mmm', 'item 0', '0', 'ça']
		const edits: { row: string; field: string; value: Value }[] = []
		for (let i = 0; i < 300; i++) {
			const row = rows[Math.floor(r() * rows.length)]
			const pick = r()
			const e =
				pick < 0.4 ? { field: 'name', value: `${fresh[Math.floor(r() * fresh.length)]} ${Math.floor(r() * 1000)}` }
				: pick < 0.6 ? { field: 'note', value: r() < 0.2 ? null : fresh[Math.floor(r() * fresh.length)] }
				: pick < 0.75 ? { field: 'day', value: `2027-0${1 + Math.floor(r() * 9)}-2${Math.floor(r() * 9)}` }
				: pick < 0.9 ? { field: 'owner', value: `person:${Math.floor(r() * PEOPLE.length)}` }
				: { field: 'status', value: ['todo', 'doing', 'done'][Math.floor(r() * 3)] }
			edits.push({ row: row.id, ...e })
			row.values[e.field] = e.value as Value
		}
		db.exec('BEGIN')
		for (const e of edits) writeEdits(conn, T, { db: 'things', edits: [e] })
		db.exec('COMMIT')
		const edited = memorySource(rows)
		for (const field of ['name', 'note', 'day', 'owner', 'status'])
			for (const dir of ['asc', 'desc'] as const) {
				const req = { db: 'things', query: { sorts: [{ field, dir }, { field: 'n', dir: 'asc' as const }], filters: [] as FilterItem[], match: 'all' as const, search: '' }, windows: [{ offset: 0, limit: 400 }] }
				expect(ids(answerQuery(conn, T, req).windows[0].rows), `${field} ${dir}`).toEqual(ids(answerFromSource(edited, req).windows[0].rows))
			}
		expect(db.prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND name = 'r_things_name'").get()).toBeTruthy()
		// Back as they were, for the tests after.
		db.exec('BEGIN')
		for (const x of ROWS) writeEdits(conn, T, { db: 'things', edits: ['name', 'note', 'day', 'owner', 'status'].map((field) => ({ row: x.id, field, value: x.values[field] ?? null })) })
		db.exec('COMMIT')
	})

	it('a filter through a relation tests the related rows’ field, as runQuery does', () => {
		const now = new Date('2026-04-10T12:00:00')
		const cases: FilterRule[] = [
			{ id: 'a', field: 'owner', through: 'role', op: 'is', value: 'dev' },
			{ id: 'b', field: 'team', through: 'age', op: '>', value: 30 },
			{ id: 'c', field: 'team', through: 'active', op: 'checked' },
			{ id: 'd', field: 'owner', through: 'name', op: 'contains', value: 'a' },
			{ id: 'e', field: 'owner', through: 'role', op: 'empty' },
			{ id: 'f', field: 'team', through: 'skills', op: 'is', value: 'ts' },
		]
		for (const rule of cases) {
			const view = makeView(FIELDS, { filters: [rule] })
			const { query } = queryOfView(view, FIELDS, {}, undefined, now)
			const req: QueryRequest = { db: 'things', query, now: now.toISOString(), windows: [{ offset: 0, limit: 1000 }] }
			const want = answerFromSource(mem, req)
			const got = answerQuery(conn, T, req)
			expect(got.total, JSON.stringify(rule)).toBe(want.total)
			expect(got.total, JSON.stringify(rule)).toBeGreaterThan(0)
			expect(got.total, JSON.stringify(rule)).toBeLessThan(ROWS.length)
			expect(ids(got.windows[0].rows)).toEqual(ids(want.windows[0].rows))
		}
		// A field the related rows don't have, or a relation with no related table: the rule doesn't apply.
		const none = { db: 'things', query: { sorts: [] as { field: string; dir: 'asc' | 'desc' }[], filters: [{ id: 'x', field: 'owner', through: 'nope', op: 'is', value: 'dev' }], match: 'all' as const, search: '' }, windows: [{ offset: 0, limit: 1 }] }
		expect(answerQuery(conn, T, none).total).toBe(ROWS.length)
		expect(answerFromSource(mem, none).total).toBe(ROWS.length)
	})

	it('a filter through a relation reads the related table once, through the ref’s index', () => {
		db.exec('CREATE INDEX IF NOT EXISTS i_things_owner ON t_things(c_owner)')
		db.exec('ANALYZE')
		const plans = explainQuery(conn, T, { db: 'things', query: { sorts: [], filters: [{ id: 'a', field: 'owner', through: 'role', op: 'is', value: 'dev' }], match: 'all', search: '' }, count: false, windows: [{ offset: 0, limit: 50 }] })
		const text = plans.flatMap((p) => p.plan).join(' / ')
		expect(text).not.toMatch(/CORRELATED/)
	})

	it('a saved view’s sort walks its index', () => {
		db.exec(sortIndex(T, 'n', 'desc'))
		db.exec('ANALYZE')
		const plans = explainQuery(conn, T, { db: 'things', query: { sorts: [{ field: 'n', dir: 'desc' }], filters: [], match: 'all', search: '' }, count: false, windows: [{ offset: 0, limit: 50 }] })
		expect(plans.flatMap((p) => planWants(p.plan))).toEqual([])
	})

	it('a text "contains" of three letters or more goes through the trigram index, with the same rows', () => {
		for (const value of ['ppl', 'ÇA V', 'item 1', 'naï', 'x_y']) {
			const req = { db: 'things', query: { sorts: [] as never[], filters: [{ id: 'c', field: 'note', op: 'contains', value }], match: 'all' as const, search: '' }, windows: [{ offset: 0, limit: 500 }] }
			const plans = explainQuery(conn, T, { ...req, count: false })
			const text = plans.flatMap((p) => p.plan).join(' / ')
			if (value === 'x_y') expect(text).not.toMatch(/f_things/)
			else expect(text, value).toMatch(/VIRTUAL TABLE INDEX/)
			const got = answerQuery(conn, T, req)
			const want = answerFromSource(mem, req)
			expect(got.total, value).toBe(want.total)
			expect(ids(got.windows[0].rows)).toEqual(ids(want.windows[0].rows))
		}
	})
})

describe('a field added, filled and dropped at run time', () => {
	it('answers as a table built with it, then as one built without it', () => {
		const d = new DatabaseSync(':memory:')
		const c = nodeConn(d)
		for (const s of SHARED_TABLES) d.exec(s)
		for (const [ref, name] of names) c.run('INSERT INTO names (ref, kind, name, lname) VALUES (?, ?, ?, ?)', [ref, 'person', name, name.toLowerCase()])
		const later = ['note', 'tags', 'day']
		const t: SqlTable = { key: 'later', kind: 'later', fields: FIELDS.filter((f) => !later.includes(f.id)), related: T.related }
		for (const s of createTable(PT)) d.exec(s)
		insertRows(c, PT, PEOPLE_ROWS)
		for (const s of createTable(t)) d.exec(s)
		insertRows(c, t, ROWS)
		rebuildSearch(c, t)
		const rowid = new Map(ROWS.map((r, i) => [r.id, i + 1]))
		for (const id of later) {
			const f = FIELDS.find((x) => x.id === id)!
			for (const s of addField(t, f)) d.exec(s)
			t.fields = FIELDS.filter((x) => t.fields.includes(x) || x === f)
			fillField(c, t, f, new Map(ROWS.map((r) => [rowid.get(r.id)!, r.values[id] ?? null])))
		}
		expect(t.fields.map((f) => f.id)).toEqual(FIELDS.map((f) => f.id))
		const r = rng(31)
		for (let i = 0; i < 60; i++) {
			const view = makeView(FIELDS)
			view.filters = randomFilters(r)
			view.sorts = randomSorts(r)
			view.search = randomSearch(r)
			const req: QueryRequest = { ...queryOfView(view, FIELDS), db: 'later' }
			const want = answerFromSource(mem, req)
			const got = answerQuery(c, t, req)
			expect(got.total, JSON.stringify(req)).toBe(want.total)
			expect(ids(got.windows[0]?.rows ?? []), JSON.stringify(req)).toEqual(ids(want.windows[0]?.rows ?? []))
		}
		// Dropped: its indexes and link table go, and search no longer finds its text.
		d.exec(sortIndex(t, 'note', 'asc'))
		const note = t.fields.find((f) => f.id === 'note')!
		const tags = t.fields.find((f) => f.id === 'tags')!
		dropField(c, t, note)
		dropField(c, t, tags)
		t.fields = t.fields.filter((f) => f !== note && f !== tags)
		refreshSearch(c, t)
		const fewer = FIELDS.filter((f) => f !== note && f !== tags)
		const mem2 = memorySource(ROWS, fewer)
		for (const q of ['banana', 'zebra', 'apple', 'Alpha']) {
			const v = makeView(fewer)
			v.search = q
			const req: QueryRequest = { ...queryOfView(v, fewer), db: 'later' }
			expect(answerQuery(c, t, req).total, q).toBe(answerFromSource(mem2, req).total)
		}
		expect(c.all("SELECT name FROM sqlite_master WHERE name LIKE '%note%' OR name LIKE '%tags%'")).toEqual([])
		d.close()
	})
})

describe('values and requests made to break it', () => {
	const HOSTILE: Value[] = ['\u0000j', '\u0000j{', '\u0000j{"src":"x"}', '\u0000', "'; DROP TABLE t_things; --", '"', '%_\\', '{"a":1}', '[', '\ud800', '__proto__', 'constructor', 'toString', '', ['\u0000j', '__proto__'], [], { src: '\u0000j{' } as Value, NaN, Infinity, -0, 1e308, true, false, null]
	const open = () => {
		const d = new DatabaseSync(':memory:')
		const c = nodeConn(d)
		for (const s of SHARED_TABLES) d.exec(s)
		for (const s of createTable(PT)) d.exec(s)
		const t: SqlTable = { ...T, key: 'hostile' }
		for (const s of createTable(t)) d.exec(s)
		return { d, c, t }
	}
	it('text that looks like a stored rich value reads back as the text it is', () => {
		const { d, c, t } = open()
		insertRows(c, t, HOSTILE.map((v, i) => ({ id: String(i + 1), values: { note: v } })))
		rebuildSearch(c, t)
		writeEdits(c, t, { db: 'x', edits: [{ row: '20', field: 'name', value: '\u0000j{' }] })
		const rows = answerQuery(c, t, { db: 'x', query: { sorts: [], filters: [], match: 'all', search: '' }, windows: [{ offset: 0, limit: 100 }] }).windows[0].rows
		const at = (v: Value) => rows[HOSTILE.indexOf(v)].values.note
		for (const v of ['\u0000j', '\u0000j{', '\u0000j{"src":"x"}', '\u0000', '{"a":1}', '['] as Value[]) expect(at(v), JSON.stringify(v)).toBe(v)
		expect(rows[19].values.name).toBe('\u0000j{')
		d.close()
	})
	it('a stored value that can’t be read doesn’t take the other rows with it', () => {
		const { d, c, t } = open()
		insertRows(c, t, [{ id: '1', values: { name: 'one' } }, { id: '2', values: { name: 'two' } }])
		rebuildSearch(c, t)
		d.exec(`UPDATE "t_hostile" SET "c_note" = char(0) || 'j{', "c_tags" = '[', "c_pic" = '{' WHERE id = '1'`)
		const rows = answerQuery(c, t, { db: 'x', query: { sorts: [], filters: [], match: 'all', search: '' }, windows: [{ offset: 0, limit: 9 }] }).windows[0].rows
		expect(rows.map((r) => r.values.name)).toEqual(['one', 'two'])
		expect(rows[0].values).toMatchObject({ tags: [], pic: null })
		d.close()
	})
	it('any value in any column can be kept, sorted, grouped, searched and changed', () => {
		const { d, c, t } = open()
		insertRows(c, t, HOSTILE.map((v, i) => ({ id: String(i + 1), values: Object.fromEntries(FIELDS.map((f) => [f.id, v])) })))
		rebuildSearch(c, t)
		for (const f of FIELDS) for (const [i, value] of HOSTILE.entries()) writeEdits(c, t, { db: 'x', edits: [{ row: String(HOSTILE.length - i), field: f.id, value }] })
		for (const f of FIELDS) {
			const view = makeView(FIELDS)
			view.sorts = [{ field: f.id, dir: 'desc' }]
			if (groupable(f)) groupBy(view, f)
			view.search = `"${f.id}' OR 1=1 --`
			for (const search of ['', view.search]) {
				view.search = search
				const got = answerQuery(c, t, { ...queryOfView(view, FIELDS), db: 'x', perGroup: { limit: 2, limits: {} } })
				// Grouped, a row counts once in each of its groups.
				if (search) expect(got.total, f.id).toBe(0)
				else expect(got.total, f.id).toBeGreaterThanOrEqual(HOSTILE.length)
			}
		}
		expect(Number(c.get('SELECT count(*) AS n FROM "t_hostile"')?.n)).toBe(HOSTILE.length)
		d.close()
	})
	it('groups named like an object’s own parts are groups like any other', () => {
		const { d, c, t } = open()
		const rows = ['constructor', 'toString', '__proto__'].flatMap((note, g) => [0, 1, 2].map((i) => ({ id: String(g * 3 + i + 1), values: { note } })))
		insertRows(c, t, rows)
		rebuildSearch(c, t)
		const view = makeView(FIELDS)
		groupBy(view, FIELDS.find((f) => f.id === 'note')!)
		const req: QueryRequest = { ...queryOfView(view, FIELDS), db: 'x', perGroup: { limit: 2, limits: {} } }
		for (const got of [answerQuery(c, t, req), answerFromSource(memorySource(rows), req)]) {
			const keys = got.groups!.map((g) => g.key)
			expect(keys.length).toBeGreaterThanOrEqual(3)
			for (const k of keys.filter((k) => /constructor|toString|__proto__/.test(k))) expect(Object.getOwnPropertyDescriptor(got.groupRows!, k)?.value, k).toHaveLength(2)
		}
		for (const kind of ['constructor', 'toString', '__proto__']) {
			const by = { ...req, group: { ...req.group, order: { by: 'summary', field: 'n', kind } } } as unknown as QueryRequest
			expect(() => answerQuery(c, t, by), kind).not.toThrow()
		}
		d.close()
	})
})
