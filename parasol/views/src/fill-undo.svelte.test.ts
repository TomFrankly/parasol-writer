// Undoing a fill-handle fill selects the values it was filled from again (as Sheets does),
// not the range the drag stretched to; redoing it selects all it filled.
import { describe, expect, it } from 'vitest'
import { ViewModel } from './view-model.svelte'
import { MemorySource } from './sources/memory.svelte'
import { makeView, type Field } from './core'

const FIELDS: Field[] = [
	{ id: 'name', name: 'Name', type: 'text', primary: true },
	{ id: 'qty', name: 'Count', type: 'number' },
]
const ROWS = ['a', 'b', 'c', 'd', 'e'].map((id, i) => ({ id, values: { name: id, qty: i === 0 ? 7 : null } }))

function fill(to: string, start = 'a') {
	const vm = new ViewModel(new MemorySource(structuredClone(FIELDS), structuredClone(ROWS)), makeView(structuredClone(FIELDS), { kind: 'table' }))
	vm.sel.pick({ row: start, field: 'qty' })
	vm.sel.beginStretch()
	vm.sel.stretchTo(to)
	vm.fillStretch(vm.sel.endStretch()!)
	return vm
}
const block = (vm: ViewModel) => vm.sel.block

describe('undoing a fill', () => {
	it('selects the value it was filled from again', () => {
		const vm = fill('d')
		expect(block(vm).rows).toEqual(['a', 'b', 'c', 'd'])
		vm.undo()
		expect(vm.cell('c', 'qty').value).toBe(null)
		expect(block(vm)).toEqual({ rows: ['a'], fields: ['qty'] })
	})

	it('and redoing it selects all it filled', () => {
		const vm = fill('d')
		vm.undo()
		vm.redo()
		expect(vm.cell('c', 'qty').value).toBe(7)
		expect(block(vm)).toEqual({ rows: ['a', 'b', 'c', 'd'], fields: ['qty'] })
	})
})
