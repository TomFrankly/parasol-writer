// Filter groups nest (a group can hold groups, down to MAX_FILTER_DEPTH levels): the query reads a
// nested group, and remove, ungroup, duplicate, copy and syncFields reach a rule at any depth. A
// filter with no group inside a group reads as it always did.
import { describe, expect, it } from 'vitest'
import { MemorySource } from '../sources/memory.svelte'
import { addFilter, addFilterGroup, copyFilters, duplicateFilter, filterRules, flatRules, isFilterGroup, makeView, MAX_FILTER_DEPTH, removeFilter, runQuery, syncFields, ungroupFilter, type Field, type FilterGroup, type FilterItem, type ViewConfig } from '.'
import { applyViewQuery, viewQuery } from './view-query'

const opt = (id: string, label: string) => ({ id, label, hue: 'gray' as const })
const FIELDS: Field[] = [
	{ id: 'name', name: 'Name', type: 'text', primary: true },
	{ id: 'energy', name: 'Energy', type: 'choice', options: [opt('high', 'High'), opt('low', 'Low')] },
	{ id: 'hours', name: 'Hours', type: 'number' },
	{ id: 'done', name: 'Done', type: 'checkbox' },
]
const ROWS = [
	{ id: 'a', values: { name: 'Fix car', energy: 'high', hours: 4, done: false } },
	{ id: 'b', values: { name: 'Fix sink', energy: 'low', hours: 1, done: false } },
	{ id: 'c', values: { name: 'Walk the dog', energy: 'high', hours: 1, done: true } },
	{ id: 'd', values: { name: 'Read', energy: 'low', hours: 6, done: true } },
]
const src = () => new MemorySource(structuredClone(FIELDS), structuredClone(ROWS))
const view = (more: Partial<ViewConfig> = {}): ViewConfig => ({ ...makeView(FIELDS, { kind: 'table' }), ...more })
const rule = (id: string, field: string, op: string, value?: string | number) => ({ id, field, op, value })
const group = (id: string, match: 'all' | 'any', rules: FilterItem[]): FilterGroup => ({ id, match, rules })
/** not done, and (high energy, or (low energy and under 2 hours)) */
const nested = (): FilterItem[] => [
	rule('r1', 'done', 'unchecked'),
	group('g1', 'any', [rule('r2', 'energy', 'is', 'high'), group('g2', 'all', [rule('r3', 'energy', 'is', 'low'), rule('r4', 'hours', '<', 2)])]),
]
const ids = (items: FilterItem[]): unknown[] => items.map((x) => (isFilterGroup(x) ? [x.id, ids(x.rules)] : x.id))

describe('a group inside a group', () => {
	it('filters: each group matches its own way, whatever its depth', () => {
		const s = src()
		expect(runQuery(s, view({ filters: nested() })).rows).toEqual(['a', 'b'])
		// The inner group the other way round: (low or under 2 hours) lets nothing new past "not done".
		const v = view({ filters: nested() })
		;((v.filters[1] as FilterGroup).rules[1] as FilterGroup).match = 'any'
		expect(runQuery(s, v).rows).toEqual(['a', 'b'])
		;(v.filters[1] as FilterGroup).match = 'all'
		// not done, and high, and (low or under 2 hours): no row is all three.
		expect(runQuery(s, v).rows).toEqual([])
	})

	it('leaves out a nested rule with no value yet, and a nested group with none set', () => {
		const s = src()
		const v = view({ filters: [group('g1', 'all', [rule('r2', 'energy', 'is', 'high'), group('g2', 'any', [{ id: 'r3', field: 'hours', op: '<', value: null }])])] })
		// The empty inner group doesn't count as a match that fails "all".
		expect(runQuery(s, v).rows).toEqual(['a', 'c'])
		;(v.filters[0] as FilterGroup).rules.shift()
		expect(runQuery(s, v).rows).toEqual(['a', 'b', 'c', 'd'])
	})

	it('counts and lists every rule', () => {
		const v = view({ filters: nested() })
		expect(filterRules(v).map((r) => r.id)).toEqual(['r1', 'r2', 'r3', 'r4'])
		expect(flatRules((v.filters[1] as FilterGroup).rules)).toHaveLength(3)
	})

	it('removes a rule at depth, and a group it empties goes too, but not the group above', () => {
		const v = view({ filters: nested() })
		removeFilter(v, 'r4')
		expect(ids(v.filters)).toEqual(['r1', ['g1', ['r2', ['g2', ['r3']]]]])
		removeFilter(v, 'r3')
		expect(ids(v.filters)).toEqual(['r1', ['g1', ['r2']]])
		// A nested group goes by its own id, with everything in it.
		const w = view({ filters: nested() })
		removeFilter(w, 'g2')
		expect(ids(w.filters)).toEqual(['r1', ['g1', ['r2']]])
		// The last rule of the last nested group takes every group that held only it.
		const x = view({ filters: [group('g1', 'any', [group('g2', 'all', [rule('r3', 'hours', '<', 2)])])] })
		removeFilter(x, 'r3')
		expect(x.filters).toEqual([])
	})

	it('ungroups a nested group of one, where it stood', () => {
		const v = view({ filters: nested() })
		ungroupFilter(v, 'g2')
		// Two rules: it stays a group.
		expect(ids(v.filters)).toEqual(['r1', ['g1', ['r2', ['g2', ['r3', 'r4']]]]])
		removeFilter(v, 'r4')
		ungroupFilter(v, 'g2')
		expect(ids(v.filters)).toEqual(['r1', ['g1', ['r2', 'r3']]])
		// A group holding only a group gives way to it.
		const w = view({ filters: [group('g1', 'any', [group('g2', 'all', [rule('r3', 'hours', '<', 2), rule('r4', 'hours', '>', 0)])])] })
		ungroupFilter(w, 'g1')
		expect(ids(w.filters)).toEqual([['g2', ['r3', 'r4']]])
	})

	it('duplicates a rule at depth, beside it in its own group', () => {
		const v = view({ filters: nested() })
		duplicateFilter(v, 'r3')
		const inner = (v.filters[1] as FilterGroup).rules[1] as FilterGroup
		expect(inner.rules).toHaveLength(3)
		expect(inner.rules[1]).toMatchObject({ field: 'energy', op: 'is', value: 'low' })
		expect(inner.rules[1].id).not.toBe('r3')
		expect(v.filters).toHaveLength(2)
	})

	it('adds a group inside a group, matching the other way from the one above', () => {
		const v = view()
		const g = addFilterGroup(v, FIELDS[1])
		expect(g.match).toBe('any')
		const inner = addFilterGroup(v, FIELDS[2], g)
		expect(inner.match).toBe('all')
		expect(g.rules).toHaveLength(2)
		addFilter(v, FIELDS[3], inner)
		expect(filterRules(v)).toHaveLength(3)
		expect(v.filters).toHaveLength(1)
	})

	it('copies to another view with new ids all the way down', () => {
		const from = view({ filters: nested() })
		const to = view()
		copyFilters(to, from)
		const all = (items: FilterItem[]): string[] => items.flatMap((x) => (isFilterGroup(x) ? [x.id, ...all(x.rules)] : [x.id]))
		expect(all(to.filters)).toHaveLength(6)
		expect(all(to.filters).filter((id) => all(from.filters).includes(id))).toEqual([])
		expect(filterRules(to).map((r) => [r.field, r.op, r.value])).toEqual(filterRules(from).map((r) => [r.field, r.op, r.value]))
		;((to.filters[1] as FilterGroup).rules[1] as FilterGroup).rules.pop()
		expect(filterRules(from)).toHaveLength(4)
	})

	it('syncFields prunes a nested rule whose field is gone, and the groups that leaves empty', () => {
		const v = view({ filters: nested() })
		syncFields(v, FIELDS.filter((f) => f.id !== 'hours'))
		expect(ids(v.filters)).toEqual(['r1', ['g1', ['r2', ['g2', ['r3']]]]])
		syncFields(v, FIELDS.filter((f) => f.id !== 'hours' && f.id !== 'energy'))
		expect(ids(v.filters)).toEqual(['r1'])
		// Nothing gone: the filter isn't written.
		const w = view({ filters: nested() })
		const was = w.filters
		syncFields(w, FIELDS)
		expect(w.filters).toBe(was)
	})
})

describe('a nested group in the address', () => {
	it('goes round: written, read into another view, and written the same again', () => {
		const a = view({ filters: nested() })
		const q = viewQuery(a)
		const b = view()
		applyViewQuery(b, q, FIELDS)
		expect(viewQuery(b)).toBe(q)
		expect(runQuery(src(), b).rows).toEqual(['a', 'b'])
		// The same address again leaves the view alone (what saves it isn't woken).
		const was = b.filters
		applyViewQuery(b, q, FIELDS)
		expect(b.filters).toBe(was)
	})

	it('nests no deeper than MAX_FILTER_DEPTH: a deeper group is left out', () => {
		const leaf = ['hours', '<', 2]
		// Level 1 holds a group (level 2) holding a group (level 3) holding a group (level 4).
		const deep = [{ m: 'any', r: [['energy', 'is', 'high'], { m: 'all', r: [['energy', 'is', 'low'], { m: 'any', r: [leaf, { m: 'all', r: [leaf] }] }] }] }]
		const v = view()
		applyViewQuery(v, `filter=${encodeURIComponent(JSON.stringify(deep))}`, FIELDS)
		const depth = (items: FilterItem[]): number => 1 + Math.max(0, ...items.filter(isFilterGroup).map((g) => depth(g.rules)))
		expect(depth(v.filters)).toBe(MAX_FILTER_DEPTH)
		expect(filterRules(v).map((r) => r.field)).toEqual(['energy', 'energy'])
	})

	it('a filter with no nested group reads and writes as before', () => {
		const flat = '[["done","unchecked"],{"m":"any","r":[["energy","is","high"],["hours","<",2]]}]'
		const v = view()
		applyViewQuery(v, `filter=${encodeURIComponent(flat)}`, FIELDS)
		expect(new URLSearchParams(viewQuery(v)).get('filter')).toBe(flat)
		expect(runQuery(src(), v).rows).toEqual(['a', 'b'])
	})
})
