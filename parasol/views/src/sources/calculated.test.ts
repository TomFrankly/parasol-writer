import { describe, expect, it } from 'vitest'
import { CalculatedSource } from './calculated.svelte'
import { ViewModel } from '../view-model.svelte'
import { makeView } from '../core/view'
import type { Field } from '../core/model'

const FIELDS: Field[] = [
	{ id: 'name', name: 'Name', type: 'text', primary: true },
	{ id: 'total', name: 'Total', type: 'number', computed: 'Sum of the parts' },
]

describe('CalculatedSource (rule 79)', () => {
	it('is read-only: no edits, rows, fields or pages', () => {
		const s = new CalculatedSource(FIELDS, [{ id: 'r1', values: { name: 'One', total: 3 } }])
		expect(s.can).toEqual({ edit: false, moveRows: false, editFields: false, undo: false, open: false })
		expect(s.fields.every((f) => f.readOnly)).toBe(true)
		expect(s.addRow).toBeUndefined()
		expect(s.removeRows).toBeUndefined()
		expect(s.addField).toBeUndefined()
		expect(s.body).toBeUndefined()
		expect(s.cell('r1', 'total').value).toBe(3)
	})
	it('takes recalculated rows, with its fields kept read-only', () => {
		const s = new CalculatedSource(FIELDS)
		s.load([{ id: 'r2', values: { name: 'Two', total: 5 } }], [...FIELDS, { id: 'extra', name: 'Extra', type: 'text' }])
		expect(s.rows).toEqual(['r2'])
		expect(s.fields.every((f) => f.readOnly)).toBe(true)
	})
	it("doesn't open a row", () => {
		const s = new CalculatedSource(FIELDS, [{ id: 'r1', values: { name: 'One', total: 3 } }])
		const vm = new ViewModel(s, makeView(FIELDS))
		expect(vm.canOpen).toBe(false)
		vm.open('r1')
		expect(vm.opened).toBe(null)
	})
})
