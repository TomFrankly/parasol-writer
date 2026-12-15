// Sub-items (ViewConfig.subitems, as Notion's): rows nested under the row a property points at.
// Nested, a sub-item shows under its parent while the parent is open; a parent the filters leave
// out shows greyed above a sub-item that passes; grouped, a sub-item sits under its parent in the
// parent's group only. Flattened changes nothing, hidden leaves sub-items out, and a view without
// the setting gets the result it always did.
import { describe, expect, it } from 'vitest'
import { MemorySource } from '../sources/memory.svelte'
import { allRows, makeView, nestResult, parentId, rowCount, runQuery, subitemDisplay, syncFields, type DataSource, type Field, type QueryResult, type ViewConfig } from '.'

const opt = (id: string, label: string) => ({ id, label, hue: 'gray' as const })
const FIELDS: Field[] = [
	{ id: 'name', name: 'Name', type: 'text', primary: true },
	{ id: 'parent', name: 'Parent', type: 'text' },
	{ id: 'status', name: 'Status', type: 'choice', options: [opt('todo', 'To do'), opt('done', 'Done')] },
	{ id: 'hours', name: 'Hours', type: 'number' },
]
type Row = { id: string; values: Record<string, unknown> }
const ROWS: Row[] = [
	{ id: 'a', values: { name: 'Alpha', status: 'done', hours: 1 } },
	{ id: 'a1', values: { name: 'Alpha one', parent: 'a', status: 'todo', hours: 2 } },
	{ id: 'a2', values: { name: 'Alpha two', parent: ['tasks:a'], status: 'done', hours: 4 } },
	{ id: 'b', values: { name: 'Beta', status: 'todo', hours: 8 } },
	{ id: 'c', values: { name: 'Gamma', status: 'todo', hours: 16 } },
]
const src = (rows: Row[] = ROWS) => new MemorySource(structuredClone(FIELDS), structuredClone(rows) as never)
const view = (more: Partial<ViewConfig> = {}): ViewConfig => ({ ...makeView(FIELDS, { kind: 'table' }), ...more })
const SUB = { subitems: { field: 'parent' } }
const all = () => true
const groups = (r: QueryResult) => Object.fromEntries(r.groups!.map((g) => [g.label, g.rows]))
const contains = (text: string) => [{ id: 'f', field: 'name', op: 'contains', value: text }]

describe('sub-items, in the query', () => {
	it('changes nothing when the view has no setting, whatever the query is told', () => {
		const s = src()
		for (const more of [{}, { group: { field: 'status', collapsed: [] } }, { filters: contains('Alpha') }, { kind: 'board' as const, group: { field: 'status', collapsed: [] } }]) {
			const plain = runQuery(s, view(more))
			expect(runQuery(s, view(more), { open: all })).toEqual(plain)
			expect(Object.keys(plain).sort()).toEqual(['filteredOut', 'groups', 'hidden', 'rows'])
			for (const g of plain.groups ?? []) expect(Object.keys(g).sort()).toEqual(expect.arrayContaining(['collapsed', 'key', 'label', 'rows']))
			for (const g of plain.groups ?? []) expect('all' in g || 'total' in g).toBe(false)
		}
		// A setting whose property isn't in the source is no setting.
		expect(runQuery(s, view({ subitems: { field: 'gone' } }))).toEqual(runQuery(s, view()))
	})

	it('nests sub-items under their parent, shown while the parent is open', () => {
		const s = src()
		const shut = runQuery(s, view(SUB))
		expect(shut.rows).toEqual(['a', 'b', 'c'])
		expect(shut.subitems).toEqual({ a: { shown: 2, total: 2 } })
		// What isn't drawn is still the view's: counts, summaries and an export read every row.
		expect(allRows(shut)).toEqual(['a', 'a1', 'a2', 'b', 'c'])
		const open = runQuery(s, view(SUB), { open: (r) => r === 'a' })
		expect(open.rows).toEqual(['a', 'a1', 'a2', 'b', 'c'])
		expect(open.depth).toEqual({ a1: 1, a2: 1 })
		expect(open.all).toBeUndefined()
	})

	it('nests more than one level, each under its own parent, and closing a parent hides all under it', () => {
		const s = src([...ROWS, { id: 'a1x', values: { name: 'Alpha one x', parent: 'a1' } }])
		const r = runQuery(s, view(SUB), { open: all })
		expect(r.rows).toEqual(['a', 'a1', 'a1x', 'a2', 'b', 'c'])
		expect(r.depth).toEqual({ a1: 1, a1x: 2, a2: 1 })
		expect(runQuery(s, view(SUB), { open: (row) => row === 'a1' }).rows).toEqual(['a', 'b', 'c'])
		expect(runQuery(s, view(SUB), { open: (row) => row === 'a' }).rows).toEqual(['a', 'a1', 'a2', 'b', 'c'])
	})

	it('keeps the view\'s sort inside each parent', () => {
		const s = src()
		const r = runQuery(s, view({ ...SUB, sorts: [{ field: 'hours', dir: 'desc' }] }), { open: all })
		expect(r.rows).toEqual(['c', 'b', 'a', 'a2', 'a1'])
	})

	it('grays a parent the filter leaves out above a sub-item that passes, and only that row', () => {
		const s = src([...ROWS, { id: 'a1x', values: { name: 'Deep two', parent: 'a1' } }])
		const r = runQuery(s, view({ ...SUB, filters: contains('two') }))
		// Alpha and Alpha one don't pass; they show for Deep two, open without being asked, each
		// just above its first sub-item that passes.
		expect(r.rows).toEqual(['a', 'a2', 'a1', 'a1x'])
		expect(r.dim).toEqual({ a: true, a1: true })
		expect(r.depth).toEqual({ a1: 1, a1x: 2, a2: 1 })
		// Greyed parents aren't the view's rows: nothing counts or sums them.
		expect(allRows(r)).toEqual(['a2', 'a1x'])
		expect(r.filteredOut).toBe(4)
	})

	it('doesn\'t bring in a parent that is hidden by hand or outside the view\'s scope', () => {
		const s = src()
		expect(runQuery(s, view({ ...SUB, filters: contains('one'), hiddenRows: ['a'] }))).toMatchObject({ rows: ['a1'], dim: {} })
		const scope = [{ id: 's', field: 'status', op: 'is', value: 'todo' }]
		expect(runQuery(s, view({ ...SUB, scope }), { open: all })).toMatchObject({ rows: ['a1', 'b', 'c'], dim: {} })
	})

	it('counts all of a parent\'s sub-items in the view, and how many of them pass the filter', () => {
		const s = src()
		// Alpha and Alpha one pass; Alpha two doesn't.
		const filters = [{ id: 'g', match: 'any' as const, rules: [{ id: 'f1', field: 'name', op: 'is', value: 'Alpha' }, { id: 'f2', field: 'name', op: 'contains', value: 'one' }] }]
		expect(runQuery(s, view({ ...SUB, filters })).subitems).toEqual({ a: { shown: 1, total: 2 } })
		// None passes: the parent still says how many it has, with none to show.
		expect(runQuery(s, view({ ...SUB, filters: [{ id: 'f', field: 'name', op: 'is', value: 'Alpha' }] })).subitems).toEqual({ a: { shown: 0, total: 2 } })
		// A sub-item hidden by hand, or outside the scope, isn't in the view at all.
		expect(runQuery(s, view({ ...SUB, hiddenRows: ['a2'] })).subitems).toEqual({ a: { shown: 1, total: 1 } })
	})

	it('flattened shows every row at the top level; hidden leaves sub-items out', () => {
		const s = src()
		expect(runQuery(s, view({ subitems: { field: 'parent', display: 'flattened' } }))).toEqual(runQuery(s, view()))
		const hidden = runQuery(s, view({ subitems: { field: 'parent', display: 'hidden' } }), { open: all })
		expect(hidden.rows).toEqual(['a', 'b', 'c'])
		expect(hidden.subitems).toBeUndefined()
		const grouped = runQuery(s, view({ subitems: { field: 'parent', display: 'hidden' }, group: { field: 'status', collapsed: [] } }))
		expect(groups(grouped)).toEqual({ 'To do': ['b', 'c'], Done: ['a'] })
	})

	it('a row whose parent names no row is a top-level row, also when sub-items are hidden', () => {
		const s = src([...ROWS, { id: 'd', values: { name: 'Delta', parent: 'nobody' } }])
		expect(runQuery(s, view(SUB)).rows).toEqual(['a', 'b', 'c', 'd'])
		expect(runQuery(s, view({ subitems: { field: 'parent', display: 'hidden' } })).rows).toEqual(['a', 'b', 'c', 'd'])
	})
})

describe('sub-items in a grouped view', () => {
	const group = { field: 'status', collapsed: [] as string[] }

	it('a sub-item sits under its parent in the parent\'s group, and nowhere else', () => {
		const s = src()
		const open = runQuery(s, view({ ...SUB, group }), { open: all })
		// Alpha one is To do, but its parent is Done: it shows under Alpha there, not in To do.
		expect(groups(open)).toEqual({ 'To do': ['b', 'c'], Done: ['a', 'a1', 'a2'] })
		expect(open.dim).toEqual({})
		expect(open.depth).toEqual({ a1: 1, a2: 1 })
		const shut = runQuery(s, view({ ...SUB, group }))
		expect(groups(shut)).toEqual({ 'To do': ['b', 'c'], Done: ['a'] })
		// A group counts what it holds, open or not.
		expect(shut.groups!.map(rowCount)).toEqual([2, 3])
		expect(open.groups!.map(rowCount)).toEqual([2, 3])
		expect(allRows(shut)).toEqual(['b', 'c', 'a', 'a1', 'a2'])
	})

	it('a sub-item whose parent the filter leaves out shows on its own, in its own group, with no parent brought in', () => {
		const s = src()
		const r = runQuery(s, view({ ...SUB, group, filters: contains('Alpha o') }), { open: all })
		expect(groups(r)).toEqual({ 'To do': ['a1'] })
		expect(r.dim).toEqual({})
		expect(r.depth).toEqual({})
	})

	it('a parent in two groups (a multi-choice) keeps its sub-items in both; none of them moves a parent', () => {
		const fields: Field[] = [...FIELDS, { id: 'tags', name: 'Tags', type: 'multi', options: [opt('x', 'X'), opt('y', 'Y')] }]
		const s = new MemorySource(structuredClone(fields), [
			{ id: 'p', values: { name: 'P', tags: ['x', 'y'] } },
			{ id: 'k', values: { name: 'K', parent: 'p', tags: ['y'] } },
			{ id: 'q', values: { name: 'Q', tags: ['y'] } },
		])
		const r = runQuery(s, { ...makeView(fields, { kind: 'table' }), ...SUB, group: { field: 'tags', collapsed: [] } }, { open: all })
		expect(groups(r)).toEqual({ X: ['p', 'k'], Y: ['p', 'k', 'q'] })
	})

	it('a group whose rows all sit under parents elsewhere stays only where the view shows empty groups', () => {
		const rows = [
			{ id: 'a', values: { name: 'Alpha', status: 'done' } },
			{ id: 'a1', values: { name: 'Alpha one', parent: 'a', status: 'todo' } },
		]
		const s = src(rows)
		expect(runQuery(s, view({ ...SUB, group })).groups!.map((g) => [g.label, g.rows])).toEqual([['To do', []], ['Done', ['a']]])
		expect(runQuery(s, view({ ...SUB, group: { ...group, hideEmpty: true } })).groups!.map((g) => g.label)).toEqual(['Done'])
		// Grouped by a property with no set groups, an empty group never shows.
		expect(runQuery(s, view({ ...SUB, group: { field: 'name', collapsed: [] } })).groups!.map((g) => g.label)).toEqual(['Alpha'])
	})

	it('on a board each sub-item is its own card unless the view says; nested, a card\'s count opens them in its column', () => {
		const s = src()
		const board = (subitems: ViewConfig['subitems'], open = false) => groups(runQuery(s, view({ kind: 'board', group, subitems }), { open: () => open }))
		expect(board({ field: 'parent' })).toEqual({ 'To do': ['a1', 'b', 'c'], Done: ['a', 'a2'] })
		expect(board({ field: 'parent', display: 'hidden' })).toEqual({ 'To do': ['b', 'c'], Done: ['a'] })
		expect(board({ field: 'parent', onCards: 'nested' })).toEqual({ 'To do': ['b', 'c'], Done: ['a'] })
		expect(board({ field: 'parent', onCards: 'nested' }, true)).toEqual({ 'To do': ['b', 'c'], Done: ['a', 'a1', 'a2'] })
		// A gallery's cards never show a greyed parent: a sub-item whose parent is filtered out is its own card.
		expect(runQuery(s, view({ kind: 'gallery', subitems: { field: 'parent', onCards: 'nested' }, filters: contains('one') }))).toMatchObject({ rows: ['a1'], dim: {} })
	})
})

describe('sub-items: ids, loops and other layouts', () => {
	it('reads a parent by row id, with or without a kind before it, also when the row id holds a colon', () => {
		const ids = new Set(['a', 'task:1', 'x:y:z'])
		const isRow = (id: string) => ids.has(id)
		expect(parentId('a', isRow)).toBe('a')
		expect(parentId('tasks:a', isRow)).toBe('a')
		expect(parentId(['tasks:a', 'tasks:b'], isRow)).toBe('a')
		expect(parentId('task:1', isRow)).toBe('task:1')
		expect(parentId('tasks:task:1', isRow)).toBe('task:1')
		expect(parentId('x:y:z', isRow)).toBe('x:y:z')
		const none: unknown[] = [null, undefined, '', [], 7, 'nobody', 'tasks:nobody', 'task:2']
		for (const v of none) expect(parentId(v, isRow)).toBeNull()
	})

	it('nests rows whose ids hold a colon', () => {
		const s = src([
			{ id: 'task:1', values: { name: 'One' } },
			{ id: 'task:2', values: { name: 'Two', parent: 'task:1' } },
			{ id: 'task:3', values: { name: 'Three', parent: 'tasks:task:1' } },
		])
		const r = runQuery(s, view(SUB), { open: all })
		expect(r.rows).toEqual(['task:1', 'task:2', 'task:3'])
		expect(r.depth).toEqual({ 'task:2': 1, 'task:3': 1 })
		expect(r.subitems).toEqual({ 'task:1': { shown: 2, total: 2 } })
	})

	it('a row that is its own ancestor neither hangs the query nor vanishes', () => {
		const loop = [
			{ id: 'a', values: { name: 'A', parent: 'b' } },
			{ id: 'b', values: { name: 'B', parent: 'c' } },
			{ id: 'c', values: { name: 'C', parent: 'a' } },
			{ id: 'd', values: { name: 'D', parent: 'c' } },
			{ id: 'self', values: { name: 'Self', parent: 'self' } },
		]
		const s = src(loop)
		// The first of the loop goes to the top level; the rest hang under it.
		const open = runQuery(s, view(SUB), { open: all })
		expect(open.rows).toEqual(['a', 'c', 'b', 'd', 'self'])
		expect(open.depth).toEqual({ c: 1, b: 2, d: 2 })
		expect(runQuery(s, view(SUB)).rows).toEqual(['a', 'self'])
		expect([...allRows(runQuery(s, view(SUB)))].sort()).toEqual(['a', 'b', 'c', 'd', 'self'])
		// Grouped, filtered (a greyed loop above a row that passes) and hidden, every row is still there once.
		const grouped = runQuery(s, view({ ...SUB, group: { field: 'status', collapsed: [] } }), { open: all })
		expect([...grouped.rows].sort()).toEqual(['a', 'b', 'c', 'd', 'self'])
		const filtered = runQuery(s, view({ ...SUB, filters: [{ id: 'f', field: 'name', op: 'is', value: 'D' }] }))
		expect(filtered.rows.at(-1)).toBe('d')
		expect([...filtered.rows].sort()).toEqual(['a', 'b', 'c', 'd'])
		expect(filtered.dim).toEqual({ a: true, b: true, c: true })
		expect(runQuery(s, view({ subitems: { field: 'parent', display: 'hidden' } })).rows).toEqual(['self'])
	})

	it('a long chain of parents nests without running out of stack', () => {
		const n = 20_000
		const rows = Array.from({ length: n }, (_, i) => ({ id: `r${i}`, values: { name: `Row ${i}`, parent: i ? `r${i - 1}` : '' } as Record<string, unknown> }))
		// A source that only reads: the query needs no more.
		const by = new Map(rows.map((r) => [r.id, r.values]))
		const s = { fields: FIELDS, rows: rows.map((r) => r.id), cell: (row: string, field: string) => ({ value: by.get(row)?.[field] ?? null, origin: 'typed' }) } as unknown as DataSource
		const r = runQuery(s, view(SUB), { open: all })
		expect(r.rows).toHaveLength(n)
		expect(r.depth![`r${n - 1}`]).toBe(n - 1)
		expect(runQuery(s, view({ ...SUB, filters: [{ id: 'f', field: 'name', op: 'is', value: `Row ${n - 1}` }] })).rows).toHaveLength(n)
	})

	it('a calendar and a graph never nest: they show sub-items as their own, or leave them out', () => {
		const s = src()
		for (const kind of ['calendar', 'graph'] as const) {
			expect(subitemDisplay({ field: 'parent' }, kind)).toBe('flattened')
			expect(subitemDisplay({ field: 'parent', onCards: 'nested' }, kind)).toBe('flattened')
			expect(subitemDisplay({ field: 'parent', display: 'hidden' }, kind)).toBe('hidden')
			expect(runQuery(s, view({ kind, ...SUB }))).toEqual(runQuery(s, view({ kind })))
			expect(runQuery(s, view({ kind, subitems: { field: 'parent', display: 'hidden' } })).rows).toEqual(['a', 'b', 'c'])
		}
		expect(subitemDisplay({ field: 'parent' }, 'table')).toBe('nested')
		expect(subitemDisplay({ field: 'parent' }, 'list')).toBe('nested')
		expect(subitemDisplay({ field: 'parent' }, 'board')).toBe('flattened')
		expect(subitemDisplay({ field: 'parent', onCards: 'nested' }, 'gallery')).toBe('nested')
	})

	it('nestResult flattened hands the result back as it is', () => {
		const r = runQuery(src(), view())
		expect(nestResult(r, { display: 'flattened', parentOf: () => null, open: all, matched: r.rows, inView: r.rows, parents: true, keepEmpty: false })).toBe(r)
	})

	it('syncFields drops the setting when its property is gone, and writes nothing otherwise', () => {
		const v = view(SUB)
		const before = v.subitems
		syncFields(v, FIELDS)
		expect(v.subitems).toBe(before)
		syncFields(v, FIELDS.filter((f) => f.id !== 'parent'))
		expect('subitems' in v).toBe(false)
	})
})
