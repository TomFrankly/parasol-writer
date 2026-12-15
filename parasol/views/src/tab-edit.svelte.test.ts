// Tab out of a value's editor keeps you typing in the next one, as Notion and Google Sheets do:
// it steps over values that can't be typed into, and past the row's end only selects.
import { describe, expect, it } from 'vitest'
import { MemorySource } from './sources/memory.svelte'
import { ViewModel } from './view-model.svelte'
import { makeView } from './core/view'
import type { Field } from './core/model'

const FIELDS: Field[] = [
	{ id: 'name', name: 'Name', type: 'text', primary: true },
	{ id: 'made', name: 'Made', type: 'text', readOnly: true },
	{ id: 'kind', name: 'Kind', type: 'text' },
]
function make() {
	const s = new MemorySource(structuredClone(FIELDS), [
		{ id: 'a', values: { name: 'A', made: 'm', kind: 'x' } },
		{ id: 'b', values: { name: 'B', made: 'n', kind: 'y' } },
	])
	const view = $state(makeView(s.fields))
	return { s, vm: new ViewModel(s, view) }
}

describe('Tab while editing', () => {
	it('keeps the value and opens the next editable value in the row', () => {
		const { s, vm } = make()
		vm.startEdit({ row: 'a', field: 'name' })
		vm.commitEdit('A2', 'right')
		expect(s.cell('a', 'name').value).toBe('A2')
		expect(vm.sel.editing).toEqual({ row: 'a', field: 'kind' })
		expect(vm.sel.focus).toEqual({ row: 'a', field: 'kind' })
	})

	it('Shift+Tab goes back the same way', () => {
		const { vm } = make()
		vm.startEdit({ row: 'b', field: 'kind' })
		vm.commitEdit('y', 'left')
		expect(vm.sel.editing).toEqual({ row: 'b', field: 'name' })
	})

	it('past the last editable value it only selects', () => {
		const { vm } = make()
		vm.startEdit({ row: 'a', field: 'kind' })
		vm.commitEdit('x', 'right')
		expect(vm.sel.editing).toBeNull()
		expect(vm.sel.focus).toEqual({ row: 'a', field: 'kind' })
	})
})
