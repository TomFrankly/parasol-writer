// A load limit (ViewConfig.loadLimit, as Notion's): a table, a list and a board show that many rows,
// in each group, and say how many wait (`more`); what Load more added comes in through the query's
// options, group by group. Counts and summaries stay those of every row (`all`, `total`). With
// nested sub-items the limit counts top-level rows and keeps a parent with what's open under it. A
// view without the setting gets the result it always did.
import { describe, expect, it } from 'vitest'
import { MemorySource, type MemoryRow } from '../sources/memory.svelte'
import { allRows, holdGroupOrder, limitRows, limitsRows, makeView, rowCount, runQuery, summarize, type Field, type QueryResult, type ViewConfig } from '.'

const opt = (id: string, label: string) => ({ id, label, hue: 'gray' as const })
const FIELDS: Field[] = [
	{ id: 'name', name: 'Name', type: 'text', primary: true },
	{ id: 'parent', name: 'Parent', type: 'text' },
	{ id: 'status', name: 'Status', type: 'choice', options: [opt('todo', 'To do'), opt('done', 'Done')] },
	{ id: 'hours', name: 'Hours', type: 'number' },
]
// Seven rows: five To do (t1…t5), two Done (d1, d2).
const ROWS: MemoryRow[] = [
	{ id: 't1', values: { name: 'T one', status: 'todo', hours: 1 } },
	{ id: 't2', values: { name: 'T two', status: 'todo', hours: 2 } },
	{ id: 'd1', values: { name: 'D one', status: 'done', hours: 4 } },
	{ id: 't3', values: { name: 'T three', status: 'todo', hours: 8 } },
	{ id: 't4', values: { name: 'T four', status: 'todo', hours: 16 } },
	{ id: 'd2', values: { name: 'D two', status: 'done', hours: 32 } },
	{ id: 't5', values: { name: 'T five', status: 'todo', hours: 64 } },
]
const src = (rows: MemoryRow[] = ROWS) => new MemorySource(structuredClone(FIELDS), structuredClone(rows))
const view = (more: Partial<ViewConfig> = {}): ViewConfig => ({ ...makeView(FIELDS, { kind: 'table' }), ...more })
const group = { field: 'status', collapsed: [] as string[] }
const groups = (r: QueryResult) => Object.fromEntries(r.groups!.map((g) => [g.label, g.rows]))
const ids = ROWS.map((r) => r.id)

describe('a load limit, in the query', () => {
	it('changes nothing when the view has no limit, or one that isn\'t a count', () => {
		const s = src()
		for (const more of [{}, { group }]) {
			const plain = runQuery(s, view(more))
			expect(Object.keys(plain).sort()).toEqual(['filteredOut', 'groups', 'hidden', 'rows'])
			expect(runQuery(s, view(more), { loaded: () => 5 })).toEqual(plain)
			for (const loadLimit of [0, -3, NaN, 0.5]) expect(runQuery(s, view({ ...more, loadLimit }))).toEqual(plain)
			// A limit the rows fit in cuts nothing and adds nothing.
			expect(runQuery(s, view({ ...more, loadLimit: 7 }))).toEqual(plain)
		}
	})

	it('shows the first rows and says how many wait; the rest stay the view\'s rows', () => {
		const s = src()
		const r = runQuery(s, view({ loadLimit: 3 }))
		expect(r.rows).toEqual(['t1', 't2', 'd1'])
		expect(r.more).toBe(4)
		expect(allRows(r)).toEqual(ids)
		// No function in the result: it's plain data.
		expect(JSON.parse(JSON.stringify(r))).toEqual(r)
		// A summary reads every row, not the loaded ones.
		expect(summarize(s, allRows(r), FIELDS[3], 'sum')).toBe('127')
		expect(summarize(s, allRows(r), FIELDS[3], 'count')).toBe('7')
	})

	it('cuts after the sort and the filter', () => {
		const s = src()
		const r = runQuery(s, view({ loadLimit: 2, sorts: [{ field: 'hours', dir: 'desc' }], filters: [{ id: 'f', field: 'status', op: 'is', value: 'todo' }] }))
		expect(r.rows).toEqual(['t5', 't4'])
		expect(r.more).toBe(3)
		expect(r.filteredOut).toBe(2)
	})

	it('Load more adds rows to the view, as many as it was told were loaded', () => {
		const s = src()
		const v = view({ loadLimit: 3 })
		expect(runQuery(s, v, { loaded: () => 3 })).toMatchObject({ rows: ids.slice(0, 6), more: 1 })
		const all = runQuery(s, v, { loaded: () => 6 })
		expect(all).toEqual(runQuery(s, view()))
	})

	it('grouped, cuts each group at the limit and keeps each group\'s own count', () => {
		const s = src()
		const r = runQuery(s, view({ loadLimit: 2, group }))
		expect(groups(r)).toEqual({ 'To do': ['t1', 't2'], Done: ['d1', 'd2'] })
		const [todo, done] = r.groups!
		expect([todo.more, rowCount(todo), allRows(todo)]).toEqual([3, 5, ['t1', 't2', 't3', 't4', 't5']])
		// A group the limit doesn't cut is as it was.
		expect('more' in done || 'all' in done || 'total' in done).toBe(false)
		expect(rowCount(done)).toBe(2)
		expect(r.more).toBe(3)
		expect(r.rows).toEqual(['t1', 't2', 'd1', 'd2'])
		expect(allRows(r)).toEqual(['t1', 't2', 't3', 't4', 't5', 'd1', 'd2'])
	})

	it('grouped, Load more in one group leaves the others at the limit', () => {
		const s = src([...ROWS, { id: 'd3', values: { name: 'D three', status: 'done', hours: 0 } }])
		const v = view({ loadLimit: 2, group })
		const r = runQuery(s, v, { loaded: (g) => (g === 'todo' ? 2 : 0) })
		expect(groups(r)).toEqual({ 'To do': ['t1', 't2', 't3', 't4'], Done: ['d1', 'd2'] })
		expect(r.groups!.map((g) => g.more)).toEqual([1, 1])
		// What a view without groups loaded says nothing about a group.
		expect(groups(runQuery(s, v, { loaded: (g) => (g === null ? 10 : 0) }))).toEqual({ 'To do': ['t1', 't2'], Done: ['d1', 'd2'] })
	})

	it('a group ordered by its count or a summary is ordered by all its rows', () => {
		const s = src()
		const byCount = runQuery(s, view({ loadLimit: 1, group: { ...group, order: { by: 'count', dir: 'desc' } } }))
		expect(byCount.groups!.map((g) => [g.label, g.rows.length, rowCount(g)])).toEqual([['To do', 1, 5], ['Done', 1, 2]])
		const bySum = runQuery(s, view({ loadLimit: 1, group: { ...group, order: { by: 'summary', dir: 'asc', field: 'hours', kind: 'sum' } } }))
		expect(bySum.groups!.map((g) => [g.label, g.measure])).toEqual([['Done', 'Sum 36'], ['To do', 'Sum 91']])
		// Holding the groups still keeps what each one holds.
		expect(allRows(holdGroupOrder(bySum, ['todo', 'done']))).toEqual(['t1', 't2', 't3', 't4', 't5', 'd1', 'd2'])
	})

	it('a board is cut in each column; a gallery, a calendar and a graph show every row', () => {
		const s = src()
		expect(groups(runQuery(s, view({ kind: 'board', loadLimit: 1, group })))).toEqual({ 'To do': ['t1'], Done: ['d1'] })
		expect(runQuery(s, view({ kind: 'list', loadLimit: 1 })).rows).toEqual(['t1'])
		for (const kind of ['gallery', 'calendar', 'graph'] as const) {
			expect(limitsRows(kind)).toBe(false)
			expect(runQuery(s, view({ kind, loadLimit: 1 }))).toEqual(runQuery(s, view({ kind })))
		}
	})
})

describe('a load limit with nested sub-items', () => {
	// p1 has two sub-items, p2 one; p3 and p4 none.
	const NESTED: MemoryRow[] = [
		{ id: 'p1', values: { name: 'P one', status: 'todo' } },
		{ id: 'k1', values: { name: 'K one', parent: 'p1', status: 'done' } },
		{ id: 'k2', values: { name: 'K two', parent: 'p1', status: 'todo' } },
		{ id: 'p2', values: { name: 'P two', status: 'todo' } },
		{ id: 'k3', values: { name: 'K three', parent: 'p2', status: 'todo' } },
		{ id: 'p3', values: { name: 'P three', status: 'todo' } },
		{ id: 'p4', values: { name: 'P four', status: 'done' } },
	]
	const sub = { subitems: { field: 'parent' } }

	it('counts top-level rows, and a parent keeps the sub-items open under it', () => {
		const s = src(NESTED)
		const open = runQuery(s, view({ ...sub, loadLimit: 2 }), { open: () => true })
		// Two parents, with all three of their sub-items: five rows drawn under a limit of two.
		expect(open.rows).toEqual(['p1', 'k1', 'k2', 'p2', 'k3'])
		expect(open.more).toBe(2)
		expect(allRows(open)).toEqual(NESTED.map((r) => r.id))
		const shut = runQuery(s, view({ ...sub, loadLimit: 2 }))
		expect(shut.rows).toEqual(['p1', 'p2'])
		expect(shut.more).toBe(2)
		expect(shut.subitems).toEqual({ p1: { shown: 2, total: 2 }, p2: { shown: 1, total: 1 } })
		// A limit of one never ends between a parent and its sub-items.
		expect(runQuery(s, view({ ...sub, loadLimit: 1 }), { open: () => true }).rows).toEqual(['p1', 'k1', 'k2'])
		expect(runQuery(s, view({ ...sub, loadLimit: 1 }), { open: () => true, loaded: () => 1 }).rows).toEqual(['p1', 'k1', 'k2', 'p2', 'k3'])
	})

	it('grouped, counts each group\'s top-level rows, and the heading counts all the group holds', () => {
		const s = src(NESTED)
		const r = runQuery(s, view({ ...sub, loadLimit: 1, group }), { open: () => true })
		expect(groups(r)).toEqual({ 'To do': ['p1', 'k1', 'k2'], Done: ['p4'] })
		expect(r.groups!.map((g) => [g.more, rowCount(g)])).toEqual([[2, 6], [undefined, 1]])
	})

	it('limitRows leaves a result alone when nothing is cut', () => {
		const r = runQuery(src(NESTED), view(sub), { open: () => true })
		expect(limitRows(r, 4)).toBe(r)
		expect(limitRows(r, 3)).toMatchObject({ rows: ['p1', 'k1', 'k2', 'p2', 'k3', 'p3'], more: 1 })
	})
})
