import { describe, expect, it } from 'vitest'
import { UNIT_GROUPS, isPresetUnit, unitAt, unitPatch, unitSpaced } from './units'
import { TYPES } from './types'
import { MemorySource } from '../sources/memory.svelte'
import type { Field } from './model'

describe('number units', () => {
	it('offers the presets grouped, currency first', () => {
		expect(UNIT_GROUPS.map((g) => g.label)).toEqual(['Currency', 'Time', 'Percent', 'Size'])
		expect(isPresetUnit('€')).toBe(true)
		expect(isPresetUnit('kg')).toBe(false)
	})

	it('puts a currency before the number and anything else after, unless unitAt says', () => {
		expect(unitAt({ unit: '$' })).toBe('before')
		expect(unitAt({ unit: 'h' })).toBe('after')
		expect(unitAt({ unit: 'kg' })).toBe('after')
		expect(unitAt({ unit: 'pts', unitAt: 'before' })).toBe('before')
		expect(unitAt({ unit: '$', unitAt: 'after' })).toBe('after')
	})

	it('spaces a word unit, hugs a symbol', () => {
		expect(unitSpaced({ unit: 'h' })).toBe(true)
		expect(unitSpaced({ unit: '%' })).toBe(false)
		expect(unitSpaced({ unit: '$' })).toBe(false)
		expect(unitSpaced({})).toBe(false)
	})

	it('a patch trims, and empty takes the unit away', () => {
		expect(unitPatch(' kg ')).toEqual({ unit: 'kg', unitAt: undefined })
		expect(unitPatch('')).toEqual({ unit: undefined, unitAt: undefined })
		expect(unitPatch(undefined)).toEqual({ unit: undefined, unitAt: undefined })
	})

	it('goes through the source: one undo step each, and kept with the fields', () => {
		const fields: Field[] = [
			{ id: 'name', name: 'Name', type: 'text', primary: true },
			{ id: 'cost', name: 'Cost', type: 'number', unit: 'h' },
		]
		const s = new MemorySource(fields, [{ id: 'a', values: { name: 'A', cost: 3 } }])
		s.updateField('cost', unitPatch('€'))
		expect(s.fields[1].unit).toBe('€')
		s.updateField('cost', unitPatch(undefined))
		expect(s.fields[1].unit).toBeUndefined()
		s.undo()
		expect(s.fields[1].unit).toBe('€')
		s.undo()
		expect(s.fields[1].unit).toBe('h')
		s.redo()
		expect(s.fields[1].unit).toBe('€')
		// The value never changes with its unit.
		expect(s.cell('a', 'cost').value).toBe(3)
	})
})

// A number typed or pasted with its field's own unit ("1 h", "$12") still reads as the number.
describe('a number read with its unit', () => {
	it("leaves the field's own unit off, before or after", () => {
		expect(TYPES.number.parse('1 h', { id: 'e', name: 'Effort', type: 'number', unit: 'h' }).value).toBe(1)
		expect(TYPES.number.parse('$1,200', { id: 'p', name: 'Price', type: 'number', unit: '$' }).value).toBe(1200)
		expect(TYPES.number.parse('50%', { id: 'd', name: 'Done', type: 'number', unit: '%' }).value).toBe(50)
	})

	it("still turns down another unit, and reads a bare number as before", () => {
		expect(TYPES.number.parse('1 kg', { id: 'e', name: 'Effort', type: 'number', unit: 'h' }).value).toBeUndefined()
		expect(TYPES.number.parse('3', { id: 'e', name: 'Effort', type: 'number', unit: 'h' }).value).toBe(3)
		expect(TYPES.number.parse('', { id: 'e', name: 'Effort', type: 'number', unit: 'h' }).value).toBeNull()
	})
})
