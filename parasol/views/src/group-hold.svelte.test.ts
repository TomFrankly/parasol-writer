// Groups ordered by their count hold still while rows change (the "Re-sort" toast), until the view's
// arrangement changes or Re-sort is pressed. A change to the view's look (a column's width, a folded
// group) is not a change to its arrangement: the groups keep holding, and the result isn't worked out again.
import { describe, expect, it } from 'vitest'
import { flushSync } from 'svelte'
import { MemorySource } from './sources/memory.svelte'
import { ViewModel } from './view-model.svelte'
import { makeView, setWidth } from './core/view'
import type { Field } from './core/model'

const FIELDS: Field[] = [
	{ id: 'name', name: 'Name', type: 'text', primary: true },
	{ id: 'kind', name: 'Kind', type: 'choice', options: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }] },
]

describe('groups by count holding still', () => {
	it('holds through a width or a fold, and re-sorts for a filter or Re-sort', () => {
		const s = new MemorySource(structuredClone(FIELDS), [
			{ id: '1', values: { name: 'One', kind: 'a' } },
			{ id: '2', values: { name: 'Two', kind: 'a' } },
			{ id: '3', values: { name: 'Three', kind: 'b' } },
		])
		const view = $state(makeView(s.fields, { kind: 'table' }))
		view.group = { field: 'kind', collapsed: [], order: { by: 'count', dir: 'desc' } }
		const vm = new ViewModel(s, view)
		let runs = 0
		const stop = $effect.root(() => {
			$effect(() => {
				void vm.result
				runs++
			})
		})
		flushSync()
		const keys = () => vm.result.groups?.map((g) => g.key)
		expect(keys()).toEqual(['a', 'b'])
		// B now has more rows, but the groups hold where they were.
		s.write([{ row: '1', field: 'kind', value: 'b' }])
		flushSync()
		expect(keys()).toEqual(['a', 'b'])
		expect(vm.groupsStale).toBe(true)
		// A width is the view's look: still held, and nothing worked out again.
		const before = runs
		setWidth(view, 'name', 300)
		flushSync()
		expect(runs).toBe(before)
		expect(keys()).toEqual(['a', 'b'])
		// Folding a group isn't a change to the arrangement either.
		view.group.collapsed = ['a']
		flushSync()
		expect(keys()).toEqual(['a', 'b'])
		// Re-sort puts them in order.
		vm.resortGroups()
		flushSync()
		expect(keys()).toEqual(['b', 'a'])
		expect(vm.groupsStale).toBe(false)
		// A filter is a new arrangement: the order is worked out afresh.
		s.write([{ row: '3', field: 'kind', value: 'a' }, { row: '1', field: 'kind', value: 'a' }])
		flushSync()
		expect(keys()).toEqual(['b', 'a'])
		view.filters = [{ id: 'f', field: 'name', op: 'contains', value: '' }]
		flushSync()
		expect(keys()).toEqual(['a', 'b'])
		stop()
	})
})
