// Nesting by dragging (ViewConfig.subitems, a list): a row dropped onto another becomes its
// sub-item, last under it; dropped before a row it takes that row's parent, so it moves under
// another parent or out to the top level; a parent's sub-items go with it, into the group it goes
// to; a drop under one of the moved rows is refused. Each move is one undo step.
import { describe, expect, it } from 'vitest'
import { ViewModel } from './view-model.svelte'
import { MemorySource } from './sources/memory.svelte'
import { makeView, type Field, type ViewConfig } from './core'

const opt = (id: string, label: string) => ({
	id,
	label,
	hue: 'gray' as const,
})
const FIELDS: Field[] = [
	{ id: 'name', name: 'Name', type: 'text', primary: true },
	{ id: 'parent', name: 'Parent', type: 'text' },
	{
		id: 'section',
		name: 'Section',
		type: 'choice',
		options: [opt('start', 'Start'), opt('ref', 'Reference')],
	},
]
const ROWS = [
	{ id: 'a', values: { name: 'Alpha', section: 'start' } },
	{ id: 'a1', values: { name: 'Alpha one', parent: 'a', section: 'start' } },
	{ id: 'a2', values: { name: 'Alpha two', parent: 'a', section: 'start' } },
	{ id: 'b', values: { name: 'Beta', section: 'start' } },
	{ id: 'c', values: { name: 'Gamma', section: 'ref' } },
]
function model(more: Partial<ViewConfig> = {}) {
	const s = new MemorySource(structuredClone(FIELDS), structuredClone(ROWS))
	const vm = new ViewModel(s, {
		...makeView(s.fields, { kind: 'list' }),
		subitems: { field: 'parent' },
		...more,
	})
	return { s, vm }
}
const parents = (s: MemorySource) => Object.fromEntries(s.rows.map((r) => [r, s.cell(r, 'parent').value ?? null]))

describe('nesting rows by dragging', () => {
	it('is on in a list that nests sub-items, and off without the setting or when shown flattened', () => {
		expect(model().vm.canNest).toBe(true)
		expect(model({ subitems: undefined }).vm.canNest).toBe(false)
		expect(model({ subitems: { field: 'parent', display: 'flattened' } }).vm.canNest).toBe(false)
	})

	it('a row dropped onto another goes last under it, after its sub-items, and the parent opens', () => {
		const { s, vm } = model()
		vm.moveRowsBefore(['b'], null, undefined, undefined, { parent: 'a' })
		expect(s.cell('b', 'parent').value).toBe('a')
		expect(s.rows).toEqual(['a', 'a1', 'a2', 'b', 'c'])
		expect(vm.openRows.has('a')).toBe(true)
		vm.undo()
		expect(parents(s).b).toBe(null)
	})

	it("dropped before a row, it takes that row's parent: into another parent, or out to the top level", () => {
		const { s, vm } = model()
		vm.moveRowsBefore(['c'], 'a2', undefined, undefined, {
			parent: vm.parentOf('a2'),
		})
		expect(s.cell('c', 'parent').value).toBe('a')
		expect(s.rows).toEqual(['a', 'a1', 'c', 'a2', 'b'])
		vm.moveRowsBefore(['a1'], 'b', undefined, undefined, {
			parent: vm.parentOf('b'),
		})
		expect(s.cell('a1', 'parent').value).toBe(null)
		expect(s.rows).toEqual(['a', 'c', 'a2', 'a1', 'b'])
	})

	it("a parent's sub-items go with it, and into the group it's dragged to", () => {
		const { s, vm } = model({ group: { field: 'section', collapsed: [] } })
		vm.moveRowsBefore(['a'], null, { from: 'start', to: 'ref' }, undefined, {
			parent: null,
		})
		expect(s.rows).toEqual(['b', 'c', 'a', 'a1', 'a2'])
		expect(['a', 'a1', 'a2'].map((r) => s.cell(r, 'section').value)).toEqual(['ref', 'ref', 'ref'])
		expect(s.cell('a1', 'parent').value).toBe('a')
		// One step: Undo puts the rows, their section and order back.
		vm.undo()
		expect(s.rows).toEqual(['a', 'a1', 'a2', 'b', 'c'])
		expect(s.cell('a1', 'section').value).toBe('start')
	})

	it('refuses a drop under one of the moved rows or their sub-items', () => {
		const { s, vm } = model()
		vm.moveRowsBefore(['a'], null, undefined, undefined, { parent: 'a1' })
		expect(parents(s).a).toBe(null)
		expect(s.rows).toEqual(['a', 'a1', 'a2', 'b', 'c'])
		expect(vm.subtreeOf(['a'])).toEqual(['a1', 'a2'])
	})

	it('nests in a sorted view too, writing only the parent', () => {
		const { s, vm } = model({ sorts: [{ field: 'name', dir: 'desc' }] })
		expect(vm.canMoveRows).toBe(false)
		expect(vm.canDragRows).toBe(true)
		vm.moveRowsBefore(['c'], null, undefined, undefined, { parent: 'b' })
		expect(s.cell('c', 'parent').value).toBe('b')
		expect(s.rows).toEqual(['a', 'a1', 'a2', 'b', 'c'])
	})
})

describe('New group', () => {
	it('adds an option to the grouping choice: an empty group to drag rows into, last in a manual order', () => {
		const { s, vm } = model({
			group: {
				field: 'section',
				collapsed: [],
				order: { by: 'manual', keys: ['ref', 'start'] },
			},
		})
		expect(vm.canAddGroup).toBe(true)
		const key = vm.addGroup('  Guides ')!
		expect(s.fields.find((f) => f.id === 'section')!.options!.map((o) => o.label)).toEqual(['Start', 'Reference', 'Guides'])
		expect(vm.view.group!.order!.keys).toEqual(['ref', 'start', key])
		expect(vm.result.groups!.map((g) => g.label)).toEqual(['Reference', 'Start', 'Guides'])
		vm.moveRowsBefore(['b'], null, { from: 'start', to: key })
		expect(s.cell('b', 'section').value).toBe(key)
		// The same name again: that group, not a second one.
		expect(vm.addGroup('guides')).toBe(key)
		expect(s.fields.find((f) => f.id === 'section')!.options!.length).toBe(3)
	})

	it('goes after every group showing when the manual order lists none of them yet', () => {
		const { vm } = model({
			group: { field: 'section', collapsed: [], order: { by: 'manual', keys: [] } },
		})
		const key = vm.addGroup('Guides')!
		const order = vm.result.groups!.map((g) => g.key)
		expect(order.indexOf(key)).toBeGreaterThan(order.indexOf('ref'))
		expect(order.indexOf(key)).toBeGreaterThan(order.indexOf('start'))
	})

	it('is off when the view groups by something that takes no new options', () => {
		expect(model({ group: { field: 'parent', collapsed: [] } }).vm.canAddGroup).toBe(false)
		expect(model().vm.canAddGroup).toBe(false)
	})
})
