// A board's sub-groups in the query (ViewConfig.subgroup): the board's cards split into rows by a
// second property, each sub-group with its own part of every column. Board only: a table, list or
// gallery with the setting is exactly as without it. Unset changes nothing. The sub-group's rule
// works as the group's does (empty ones, "No …" first, the scope), a load limit cuts each
// sub-group's column on its own, and sub-items stay with their parent.
import { describe, expect, it } from 'vitest'
import { MemorySource, type MemoryRow } from '../sources/memory.svelte'
import { holdGroupOrder, makeView, rowCount, runQuery, syncFields, toggleSubgroup, visibleRows, type Field, type GroupRule, type QueryResult, type ViewConfig, type ViewKind } from '.'

const opt = (id: string, label: string) => ({ id, label, hue: 'gray' as const })
const FIELDS: Field[] = [
	{ id: 'name', name: 'Name', type: 'text', primary: true },
	{ id: 'stage', name: 'Stage', type: 'choice', options: [opt('todo', 'To do'), opt('done', 'Done')] },
	{ id: 'team', name: 'Team', type: 'choice', options: [opt('red', 'Red'), opt('blue', 'Blue'), opt('green', 'Green')] },
	{ id: 'parent', name: 'Parent', type: 'text' },
	{ id: 'hours', name: 'Hours', type: 'number' },
]
const ROWS: MemoryRow[] = [
	{ id: 'a', values: { name: 'Alpha', stage: 'todo', team: 'red', hours: 1 } },
	{ id: 'b', values: { name: 'Beta', stage: 'done', team: 'red', hours: 2 } },
	{ id: 'c', values: { name: 'Gamma', stage: 'todo', team: 'blue', hours: 4 } },
	{ id: 'd', values: { name: 'Delta', stage: 'todo', team: 'red', hours: 8 } },
	{ id: 'e', values: { name: 'Epsilon', stage: 'todo', team: null, hours: 16 } },
]
const src = (rows: MemoryRow[] = ROWS) => new MemorySource(structuredClone(FIELDS), structuredClone(rows))
const SUB: GroupRule = { field: 'team', collapsed: [] }
const view = (kind: ViewKind, more: Partial<ViewConfig> = {}): ViewConfig => ({ ...makeView(FIELDS, { kind }), group: { field: 'stage', collapsed: [] }, ...more })
/** Each sub-group as "Label n: column rows | column rows". */
const drawn = (r: QueryResult) => r.subgroups!.map((s) => `${s.label} ${rowCount(s)}: ${s.groups.map((g) => g.rows.join(',')).join(' | ')}`)

describe('a board with sub-groups', () => {
	it('splits each column among the sub-groups, in the sub-group property\'s own order', () => {
		const r = runQuery(src(), view('board', { subgroup: SUB }))
		expect(drawn(r)).toEqual(['Red 3: a,d | b', 'Blue 1: c | ', 'Green 0:  | ', 'No Team 1: e | '])
		// The columns themselves are as without sub-groups.
		const plain = runQuery(src(), view('board'))
		expect(r.groups).toEqual(plain.groups)
		expect(r.rows).toEqual(plain.rows)
		expect(r.subgroups!.every((s) => s.groups.map((g) => g.key).join() === 'todo,done')).toBe(true)
	})

	it('changes nothing when unset, with a property that is gone, or with the property the view groups by', () => {
		const plain = runQuery(src(), view('board'))
		expect('subgroups' in plain).toBe(false)
		expect(runQuery(src(), view('board', { subgroup: undefined }))).toEqual(plain)
		expect(runQuery(src(), view('board', { subgroup: { field: 'gone', collapsed: [] } }))).toEqual(plain)
		expect(runQuery(src(), view('board', { subgroup: { field: 'stage', collapsed: [] } }))).toEqual(plain)
	})

	it('is for a board only: a table, list, gallery or calendar with the setting is as without it', () => {
		for (const kind of ['table', 'list', 'gallery', 'calendar'] as ViewKind[]) {
			for (const more of [{}, { loadLimit: 1 }, { filters: [{ id: 'f', field: 'name', op: 'contains', value: 'a' }] }] as Partial<ViewConfig>[]) {
				const withIt = runQuery(src(), view(kind, { ...more, subgroup: SUB }))
				expect(withIt, kind).toEqual(runQuery(src(), view(kind, more)))
				// No joined keys, no split groups.
				expect(withIt.groups?.map((g) => g.key) ?? []).toEqual(kind === 'calendar' ? [] : ['todo', 'done'])
			}
		}
	})

	it('follows the same rule for empty sub-groups as columns do', () => {
		const labels = (sub: Partial<GroupRule>, more: Partial<ViewConfig> = {}) => runQuery(src(), view('board', { subgroup: { ...SUB, ...sub }, ...more })).subgroups!.map((s) => `${s.label} ${rowCount(s)}`)
		expect(labels({})).toEqual(['Red 3', 'Blue 1', 'Green 0', 'No Team 1'])
		expect(labels({ hideEmpty: false })).toEqual(labels({}))
		expect(labels({ hideEmpty: true })).toEqual(['Red 3', 'Blue 1', 'No Team 1'])
		// A board keeps what a filter emptied, columns and sub-groups alike.
		const filters = [{ id: 'f', field: 'name', op: 'contains', value: 'Gamma' }]
		expect(labels({}, { filters })).toEqual(['Red 0', 'Blue 1', 'Green 0'])
		expect(labels({ keepEmpty: true }, { filters })).toEqual(['Red 0', 'Blue 1', 'Green 0', 'No Team 0'])
		expect(labels({ hideEmpty: true }, { filters })).toEqual(['Blue 1'])
	})

	it('puts "No …" where each rule says: the sub-group\'s for the rows, the group\'s for the columns', () => {
		const rows = [...ROWS, { id: 'f', values: { name: 'Zeta', stage: null, team: 'blue', hours: 1 } }]
		const r = runQuery(src(rows), view('board', { group: { field: 'stage', collapsed: [], noValue: 'first' }, subgroup: { ...SUB, noValue: 'first' } }))
		expect(r.subgroups!.map((s) => s.label)).toEqual(['No Team', 'Red', 'Blue', 'Green'])
		expect(r.groups!.map((g) => g.label)).toEqual(['No Stage', 'To do', 'Done'])
		expect(r.subgroups![2].groups.map((g) => `${g.label}: ${g.rows.join()}`)).toEqual(['No Stage: f', 'To do: c', 'Done: '])
		const last = runQuery(src(rows), view('board', { subgroup: SUB }))
		expect(last.subgroups!.map((s) => s.label)).toEqual(['Red', 'Blue', 'Green', 'No Team'])
		expect(last.groups!.map((g) => g.label)).toEqual(['To do', 'Done', 'No Stage'])
	})

	it('orders sub-groups by the rule\'s own order, with its summary', () => {
		const r = runQuery(src(), view('board', { subgroup: { ...SUB, order: { by: 'summary', kind: 'sum', field: 'hours', dir: 'desc' } } }))
		expect(r.subgroups!.map((s) => `${s.label} ${s.measure}`)).toEqual(['Red Sum 11', 'Blue Sum 4', 'Green Sum 0', 'No Team Sum 16'])
	})

	it('keeps to the sub-group a scope fixes, with the columns the scope leaves', () => {
		const scope = [{ id: 's', field: 'team', op: 'is', value: 'blue' }]
		const r = runQuery(src(), view('board', { subgroup: SUB, scope }))
		expect(drawn(r)).toEqual(['Blue 1: c | '])
		const both = runQuery(src(), view('board', { subgroup: SUB, scope: [...scope, { id: 's2', field: 'stage', op: 'is', value: 'todo' }] }))
		expect(both.groups!.map((g) => g.label)).toEqual(['To do'])
		expect(drawn(both)).toEqual(['Blue 1: c'])
	})

	it('marks folded sub-groups and leaves their cards out of what the keys walk', () => {
		const v = view('board', { subgroup: { ...SUB } })
		toggleSubgroup(v, 'red')
		expect(v.subgroup!.collapsed).toEqual(['red'])
		const r = runQuery(src(), v)
		expect(r.subgroups!.map((s) => s.collapsed)).toEqual([true, false, false, false])
		expect(visibleRows(r)).toEqual(['c', 'e'])
		toggleSubgroup(v, 'red')
		expect(v.subgroup!.collapsed).toEqual([])
		// Sub-group by sub-group, each one column by column; a folded column is left out too.
		expect(visibleRows(runQuery(src(), v))).toEqual(['a', 'd', 'b', 'c', 'e'])
		expect(visibleRows(runQuery(src(), { ...v, group: { field: 'stage', collapsed: ['done'] } }))).toEqual(['a', 'd', 'c', 'e'])
	})

	it('puts a card with several values of the sub-group property in each of them, counted once in each', () => {
		const fields = FIELDS.map((f) => (f.id === 'team' ? { ...f, type: 'multi' as const } : f))
		const s = new MemorySource(structuredClone(fields), [{ id: 'x', values: { name: 'Both', stage: 'todo', team: ['red', 'blue'] } }])
		const r = runQuery(s, { ...makeView(fields, { kind: 'board' }), group: { field: 'stage', collapsed: [] }, subgroup: SUB })
		expect(drawn(r)).toEqual(['Red 1: x | ', 'Blue 1: x | ', 'Green 0:  | '])
		expect(visibleRows(r)).toEqual(['x'])
	})
})

describe('a load limit on a board with sub-groups', () => {
	const many = Array.from({ length: 7 }, (_, i) => ({ id: `r${i}`, values: { name: `Card ${i}`, stage: 'todo', team: i < 5 ? 'red' : 'blue', hours: 1 } }))
	const v = view('board', { subgroup: SUB, loadLimit: 2 })

	it('cuts each sub-group\'s column on its own, and counts every card', () => {
		const r = runQuery(src(many), v)
		const [red, blue] = r.subgroups!
		expect(red.groups[0]).toMatchObject({ rows: ['r0', 'r1'], more: 3, total: 5 })
		expect(blue.groups[0].rows).toEqual(['r5', 'r6'])
		expect(blue.groups[0].more).toBeUndefined()
		expect([rowCount(red), red.more, rowCount(blue), blue.more]).toEqual([5, 3, 2, undefined])
		// The column counts all seven, draws the four its sub-groups draw, and has no Load more of its own.
		expect(r.groups![0]).toMatchObject({ rows: ['r0', 'r1', 'r5', 'r6'], total: 7 })
		expect(r.groups![0].more).toBeUndefined()
		expect(r.more).toBe(3)
		expect(r.rows).toEqual(['r0', 'r1', 'r5', 'r6'])
		expect(r.all).toHaveLength(7)
	})

	it('Load more adds to the one sub-group\'s column it was pressed in', () => {
		const loaded = (group: string | null, subgroup?: string) => (group === 'todo' && subgroup === 'red' ? 2 : 0)
		const r = runQuery(src(many), v, { loaded })
		expect(r.subgroups![0].groups[0]).toMatchObject({ rows: ['r0', 'r1', 'r2', 'r3'], more: 1, total: 5 })
		// A count for the column alone (no sub-group) is not the sub-group's.
		const column = runQuery(src(many), v, { loaded: (group, subgroup) => (group === 'todo' && subgroup === undefined ? 2 : 0) })
		expect(column.subgroups![0].groups[0].rows).toEqual(['r0', 'r1'])
	})

	it('leaves a board that fits its limit as it is', () => {
		const r = runQuery(src(), view('board', { subgroup: SUB, loadLimit: 10 }))
		expect(r).toEqual(runQuery(src(), view('board', { subgroup: SUB })))
	})
})

describe('sub-items on a board with sub-groups', () => {
	const rows: MemoryRow[] = [
		{ id: 'p', values: { name: 'Parent', stage: 'todo', team: 'red' } },
		{ id: 'p1', values: { name: 'Child one', stage: 'todo', team: 'blue', parent: 'p' } },
		{ id: 'p2', values: { name: 'Child two', stage: 'done', team: 'red', parent: 'p' } },
		{ id: 'q', values: { name: 'Other', stage: 'todo', team: 'blue' } },
	]
	it('each sub-item is its own card in its own sub-group unless the view nests them on cards', () => {
		const r = runQuery(src(rows), view('board', { subgroup: SUB, subitems: { field: 'parent' } }))
		expect(drawn(r).slice(0, 2)).toEqual(['Red 2: p | p2', 'Blue 2: p1,q | '])
	})

	it('nested on cards, a parent keeps its count and its sub-items stay in its sub-group', () => {
		const v = view('board', { subgroup: SUB, subitems: { field: 'parent', onCards: 'nested' } })
		const shut = runQuery(src(rows), v)
		expect(shut.subitems).toEqual({ p: { shown: 2, total: 2 } })
		expect(drawn(shut).slice(0, 2)).toEqual(['Red 3: p | ', 'Blue 1: q | '])
		const open = runQuery(src(rows), v, { open: (row) => row === 'p' })
		expect(drawn(open).slice(0, 2)).toEqual(['Red 3: p,p1,p2 | ', 'Blue 1: q | '])
	})
})

describe('the view keeps its sub-group in step', () => {
	it('syncFields drops a sub-group whose property is gone, and an order by a property that is gone', () => {
		const v = view('board', { subgroup: { ...SUB, order: { by: 'summary', kind: 'sum', field: 'hours' } } })
		syncFields(v, FIELDS.filter((f) => f.id !== 'hours'))
		expect(v.subgroup).toEqual({ field: 'team', collapsed: [], order: undefined })
		syncFields(v, FIELDS.filter((f) => f.id !== 'team'))
		expect('subgroup' in v).toBe(false)
		expect(v.group).toEqual({ field: 'stage', collapsed: [] })
	})

	it('holding the group order holds every sub-group\'s columns too', () => {
		const r = holdGroupOrder(runQuery(src(), view('board', { subgroup: SUB })), ['done', 'todo'])
		expect(r.groups!.map((g) => g.key)).toEqual(['done', 'todo'])
		expect(r.subgroups!.every((s) => s.groups.map((g) => g.key).join() === 'done,todo')).toBe(true)
	})
})
