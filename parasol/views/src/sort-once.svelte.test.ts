// Sort once: rows put in a sort's order as their own order, the view left in its own
// (Manual) order. A page's sub-pages, a group's pages, or the whole view; "sub-pages too" sorts each
// level under them. Rows outside what's sorted keep their places. One undo step each.
import { describe, expect, it } from 'vitest'
import { ViewModel } from './view-model.svelte'
import { MemorySource } from './sources/memory.svelte'
import { makeView, type Field, type ViewConfig } from './core'
import { sortIntoPlace } from './core/sort-once'

const opt = (id: string, label: string) => ({
	id,
	label,
	hue: 'gray' as const,
})
const FIELDS: Field[] = [
	{ id: 'name', name: 'Title', type: 'text', primary: true },
	{ id: 'parent', name: 'Parent', type: 'text' },
	{
		id: 'section',
		name: 'Section',
		type: 'choice',
		options: [opt('start', 'Start'), opt('ref', 'Reference')],
	},
	{ id: 'made', name: 'Created', type: 'date' },
]
const ROWS = [
	{
		id: 'f',
		values: { name: 'Functions', section: 'ref', made: '2024-03-01' },
	},
	{
		id: 'f2',
		values: { name: 'round', parent: 'f', section: 'ref', made: '2024-01-01' },
	},
	{
		id: 'f1',
		values: { name: 'add', parent: 'f', section: 'ref', made: '2024-02-01' },
	},
	{ id: 's2', values: { name: 'Setup', section: 'start', made: '2024-05-01' } },
	{ id: 'd', values: { name: 'Dates', section: 'ref', made: '2024-04-01' } },
	{
		id: 'd1',
		values: { name: 'now', parent: 'd', section: 'ref', made: '2024-06-01' },
	},
	{
		id: 'd2',
		values: {
			name: 'dateAdd',
			parent: 'd',
			section: 'ref',
			made: '2024-07-01',
		},
	},
	{
		id: 's1',
		values: { name: 'Install', section: 'start', made: '2024-08-01' },
	},
]
const AZ = [{ field: 'name', dir: 'asc' as const }]
function model(more: Partial<ViewConfig> = {}) {
	const s = new MemorySource(structuredClone(FIELDS), structuredClone(ROWS))
	const vm = new ViewModel(s, {
		...makeView(s.fields, { kind: 'list' }),
		subitems: { field: 'parent' },
		group: { field: 'section', collapsed: [] },
		...more,
	})
	return { s, vm }
}

describe('sortIntoPlace', () => {
	it('sorts each set into the places its rows hold, and leaves the rest', () => {
		expect(sortIntoPlace(['c', 'x', 'a', 'b', 'y'], [['c', 'a', 'b']], (p, q) => p.localeCompare(q))).toEqual(['a', 'x', 'b', 'c', 'y'])
	})
})

describe('Sort once', () => {
	it("a page's sub-pages: only they move, among their own places", () => {
		const { s, vm } = model()
		expect(vm.sortOnce(AZ, { parent: 'd' })).toBe(2)
		expect(s.rows).toEqual(['f', 'f2', 'f1', 's2', 'd', 'd2', 'd1', 's1'])
		vm.undo()
		expect(s.rows.slice(5, 7)).toEqual(['d1', 'd2'])
	})

	it("a group's pages, without and with their sub-pages", () => {
		const { s, vm } = model()
		vm.sortOnce(AZ, { group: 'ref' })
		expect(s.rows).toEqual(['d', 'f2', 'f1', 's2', 'f', 'd1', 'd2', 's1'])
		const two = model()
		two.vm.sortOnce(AZ, { group: 'ref', subitems: true })
		// Dates, Functions at the top level; each one's sub-pages A → Z in their own places.
		expect(two.s.rows.filter((r) => two.vm.parentOf(r) === 'f')).toEqual(['f1', 'f2'])
		expect(two.s.rows.filter((r) => two.vm.parentOf(r) === 'd')).toEqual(['d2', 'd1'])
		// The Start group didn't move.
		expect(two.s.rows.indexOf('s2')).toBeLessThan(two.s.rows.indexOf('s1'))
	})

	it('by another rule, and says so', () => {
		const { s, vm } = model()
		vm.sortOnce([{ field: 'made', dir: 'desc' }], { group: 'start' })
		expect(s.rows.indexOf('s1')).toBeLessThan(s.rows.indexOf('s2'))
		expect(vm.note).toBe('Sorted 2 items by Created, New → Old')
	})

	it('already in that order: nothing changes and no undo step', () => {
		const { s, vm } = model()
		vm.sortOnce(AZ, { parent: 'd' })
		const before = [...s.rows]
		expect(vm.sortOnce(AZ, { parent: 'd' })).toBe(0)
		expect(s.rows).toEqual(before)
		expect(vm.note).toBe('Already in that order')
	})

	it("the Sort menu's Sort once: the view's sorts become the order, the sorts go, one Undo brings both back", () => {
		const { s, vm } = model({ sorts: [...AZ], group: undefined })
		const before = [...s.rows]
		vm.sortViewOnce()
		expect(vm.view.sorts).toEqual([])
		expect(vm.canMoveRows).toBe(true)
		// Top level A → Z, and every page's sub-pages A → Z.
		const top = s.rows.filter((r) => !vm.parentOf(r)).map((r) => s.cell(r, 'name').value)
		expect(top).toEqual(['Dates', 'Functions', 'Install', 'Setup'])
		expect(s.rows.filter((r) => vm.parentOf(r) === 'f')).toEqual(['f1', 'f2'])
		vm.undo()
		expect(vm.view.sorts).toEqual(AZ)
		expect(s.rows).toEqual(before)
		vm.redo()
		expect(vm.view.sorts).toEqual([])
		expect(s.rows.filter((r) => vm.parentOf(r) === 'f')).toEqual(['f1', 'f2'])
	})
})
