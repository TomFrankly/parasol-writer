// The open page (a side or center peek) follows the selection as the arrows move it, and
// closing it leaves the row it showed selected, so you can see where you were.
import { describe, expect, it } from 'vitest'
import { ViewModel } from './view-model.svelte'
import { MemorySource } from './sources/memory.svelte'
import { FIELDS, sampleRows } from './sample/features'
import { makeView } from './core/view'
import { itemKey } from './parts/items'
import { tableKey } from './table/keys'

const model = (kind: 'list' | 'table') => new ViewModel(new MemorySource(structuredClone(FIELDS), sampleRows()), makeView(structuredClone(FIELDS), { kind }))
const key = (k: string, shiftKey = false) => new KeyboardEvent('keydown', { key: k, shiftKey })

describe('the peek follows the arrows', () => {
	it('in a list, ↓ selects the next row and opens it', () => {
		const vm = model('list')
		const [a, b, c] = vm.rows
		vm.open(a)
		itemKey(key('ArrowDown'), vm)
		expect(vm.sel.rows).toEqual([b])
		expect(vm.opened).toBe(b)
		itemKey(key('ArrowDown'), vm)
		expect(vm.opened).toBe(c)
		itemKey(key('ArrowUp'), vm)
		expect(vm.opened).toBe(b)
	})

	it('in a list, Shift+↓ stretches the selection and leaves the page where it is', () => {
		const vm = model('list')
		const [a, b] = vm.rows
		vm.open(a)
		itemKey(key('ArrowDown'), vm)
		itemKey(key('ArrowDown', true), vm)
		expect(vm.sel.rows.length).toBe(2)
		expect(vm.opened).toBe(b)
	})

	it('in a table, ↓ goes on from the open row (not the first) and opens the next', () => {
		const vm = model('table')
		const [, b, c, d] = vm.rows
		vm.open(b)
		tableKey(key('ArrowDown'), vm)
		expect(vm.sel.focus?.row).toBe(c)
		expect(vm.opened).toBe(c)
		tableKey(key('ArrowDown'), vm)
		expect(vm.opened).toBe(d)
		// Across the row: same page.
		tableKey(key('ArrowRight'), vm)
		expect(vm.opened).toBe(d)
	})

	it('in a table, opening the row the arrows already showed keeps the selected value', () => {
		const vm = model('table')
		const [, b, c, d] = vm.rows
		vm.open(b)
		tableKey(key('ArrowDown'), vm)
		const at = vm.sel.focus
		expect(at?.row).toBe(c)
		// ⌘↵ on it (the table's key, or its Open button): already open, so nothing moves.
		vm.open(c)
		expect(vm.opened).toBe(c)
		expect(vm.sel.focus).toEqual(at)
		tableKey(key('ArrowDown'), vm)
		expect(vm.sel.focus).toEqual({ ...at, row: d })
		expect(vm.opened).toBe(d)
	})

	it('without an open page the arrows only select', () => {
		const vm = model('list')
		itemKey(key('ArrowDown'), vm)
		expect(vm.sel.rows).toEqual([vm.rows[0]])
		expect(vm.opened).toBeNull()
	})
})

describe('closing the peek keeps your place', () => {
	it('leaves the row it showed selected in a list', () => {
		const vm = model('list')
		const b = vm.rows[1]
		vm.open(b)
		expect(vm.sel.rows).toEqual([])
		vm.close()
		expect(vm.sel.rows).toEqual([b])
		itemKey(key('ArrowDown'), vm)
		expect(vm.sel.rows).toEqual([vm.rows[2]])
	})

	it('leaves a value in its row selected in a table', () => {
		const vm = model('table')
		const b = vm.rows[1]
		vm.open(b)
		vm.close()
		expect(vm.sel.rows).toEqual([])
		expect(vm.sel.focus).toEqual({ row: b, field: vm.fieldIds[0] })
	})

	it('leaves a selection of several rows alone', () => {
		const vm = model('list')
		const [a, b, c] = vm.rows
		vm.sel.pickRow(a)
		vm.sel.pickRow(b, 'extend')
		vm.open(c)
		vm.close()
		expect(vm.sel.rows).toEqual([a, b])
	})
})
