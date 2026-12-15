// Quick filters (ViewConfig.quickFilters, as Notion's): rules the app pins to the filter bar,
// applied on top of the view's filter, always together, whatever its match; one without a value
// doesn't filter. Clear empties them and keeps them; copying filters carries them; a quick filter
// on a field that's gone is pruned.
import { describe, expect, it } from 'vitest'
import { MemorySource } from '../sources/memory.svelte'
import { canClearFilters, clearFilters, copyFilters, filterCount, filterRules, isQueried, makeView, removeFilter, runQuery, syncFields, type Field, type FilterRule, type ViewConfig } from '.'
import { viewQuery } from './view-query'

const opt = (id: string, label: string) => ({ id, label, hue: 'gray' as const })
const FIELDS: Field[] = [
	{ id: 'name', name: 'Name', type: 'text', primary: true },
	{ id: 'energy', name: 'Energy', type: 'choice', options: [opt('high', 'High'), opt('low', 'Low')] },
	{ id: 'done', name: 'Done', type: 'checkbox' },
]
const ROWS = [
	{ id: 'a', values: { name: 'Fix car', energy: 'high' } },
	{ id: 'b', values: { name: 'Fix sink', energy: 'low' } },
	{ id: 'c', values: { name: 'Walk the dog', energy: 'high' } },
]
const src = () => new MemorySource(structuredClone(FIELDS), structuredClone(ROWS))
const view = (s: MemorySource, more: Partial<ViewConfig>): ViewConfig => ({ ...makeView(s.fields, { kind: 'table' }), ...more })
const quick = (): FilterRule[] => [{ id: 'q', field: 'energy', op: 'is', value: 'high' }]

describe('quick filters', () => {
	it('apply on top of the filter, even when it matches any', () => {
		const s = src()
		expect(runQuery(s, view(s, { quickFilters: quick() })).rows).toEqual(['a', 'c'])
		const filters = [
			{ id: 'f1', field: 'name', op: 'contains', value: 'sink' },
			{ id: 'f2', field: 'name', op: 'contains', value: 'car' },
		]
		expect(runQuery(s, view(s, { filters, match: 'any', quickFilters: quick() })).rows).toEqual(['a'])
	})

	it('all of them together, and inside the view\'s scope', () => {
		const s = src()
		const both = [...quick(), { id: 'q2', field: 'name', op: 'contains', value: 'Fix' }]
		expect(runQuery(s, view(s, { quickFilters: both })).rows).toEqual(['a'])
		const scope = [{ id: 's', field: 'name', op: 'contains', value: 'dog' }]
		expect(runQuery(s, view(s, { quickFilters: quick(), scope }))).toMatchObject({ rows: ['c'], inScope: 1, filteredOut: 0 })
	})

	it('a quick filter with no value yet lets every row through, and isn\'t counted', () => {
		const s = src()
		const v = view(s, { quickFilters: [{ id: 'q', field: 'energy', op: 'is', value: null }] })
		expect(runQuery(s, v).rows).toEqual(['a', 'b', 'c'])
		expect(filterCount(v, s.fields)).toBe(0)
		expect(isQueried(v)).toBe(false)
		expect(canClearFilters(v)).toBe(false)
		v.quickFilters![0].value = 'low'
		expect(filterCount(v, s.fields)).toBe(1)
		expect(isQueried(v)).toBe(true)
		expect(filterRules(v).map((r) => r.id)).toEqual(['q'])
	})

	it('leaves out the groups one empties in a table, as a filter does', () => {
		const s = src()
		const group = { field: 'energy', collapsed: [] as string[] }
		expect(runQuery(s, view(s, { group })).groups!.map((g) => g.label)).toEqual(['High', 'Low'])
		expect(runQuery(s, view(s, { group, quickFilters: quick() })).groups!.map((g) => g.label)).toEqual(['High'])
	})

	it('Clear empties each one and keeps it, with the filter gone', () => {
		const s = src()
		const v = view(s, { quickFilters: [...quick(), { id: 'q2', field: 'name', op: 'contains', value: 'Fix' }], filters: [{ id: 'f', field: 'name', op: 'contains', value: 'car' }] })
		expect(canClearFilters(v)).toBe(true)
		clearFilters(v)
		expect(v.filters).toEqual([])
		expect(v.quickFilters).toEqual([
			{ id: 'q', field: 'energy', op: 'is', value: null },
			{ id: 'q2', field: 'name', op: 'contains', value: null },
		])
		expect(runQuery(s, v).rows).toEqual(['a', 'b', 'c'])
		expect(canClearFilters(v)).toBe(false)
		// Nothing to clear: nothing is written.
		const was = v.filters
		clearFilters(v)
		expect(v.filters).toBe(was)
	})

	it('a quick filter whose test takes no value has nothing to clear, and goes on filtering', () => {
		const s = src()
		const v = view(s, { quickFilters: [{ id: 'q', field: 'done', op: 'unchecked' }] })
		expect(filterCount(v, s.fields)).toBe(1)
		expect(canClearFilters(v)).toBe(false)
		clearFilters(v)
		expect(v.quickFilters).toEqual([{ id: 'q', field: 'done', op: 'unchecked' }])
	})

	it('removeFilter takes one away by id, for the app', () => {
		const s = src()
		const v = view(s, { quickFilters: [...quick(), { id: 'q2', field: 'name', op: 'contains', value: 'Fix' }] })
		removeFilter(v, 'q')
		expect(v.quickFilters!.map((r) => r.id)).toEqual(['q2'])
	})

	it('copying filters carries them, with new ids, and takes them away when the other view has none', () => {
		const s = src()
		const from = view(s, { quickFilters: quick() })
		const to = view(s, {})
		copyFilters(to, from)
		expect(to.quickFilters).toMatchObject([{ field: 'energy', op: 'is', value: 'high' }])
		expect(to.quickFilters![0].id).not.toBe('q')
		to.quickFilters![0].value = 'low'
		expect(from.quickFilters![0].value).toBe('high')
		copyFilters(to, view(s, {}))
		expect(to.quickFilters).toBeUndefined()
	})

	it('syncFields prunes one whose field is gone, and writes nothing otherwise', () => {
		const s = src()
		const v = view(s, { quickFilters: [...quick(), { id: 'q2', field: 'name', op: 'contains', value: 'Fix' }] })
		const was = v.quickFilters
		syncFields(v, FIELDS)
		expect(v.quickFilters).toBe(was)
		syncFields(v, FIELDS.filter((f) => f.id !== 'energy'))
		expect(v.quickFilters!.map((r) => r.id)).toEqual(['q2'])
	})

	it('stay out of the address', () => {
		const s = src()
		expect(viewQuery(view(s, { quickFilters: quick() }))).toBe('')
	})

	it('a view with none reads as it always did', () => {
		const s = src()
		const v = view(s, { filters: [{ id: 'f', field: 'name', op: 'contains', value: 'Fix' }] })
		expect(filterRules(v).map((r) => r.id)).toEqual(['f'])
		expect(filterCount(v, s.fields)).toBe(1)
		clearFilters(v)
		expect(v.filters).toEqual([])
		expect('quickFilters' in v).toBe(false)
	})
})
