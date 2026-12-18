import { describe, expect, it } from 'vitest'
import { MemorySource } from '@parasolui/views'
import type { Field } from '@parasolui/views/core'
import '../index'
import { formulaRunner, formulaValueOfCell } from './runner'

const fields: Field[] = [
	{ id: 'name', name: 'Name', type: 'text' },
	{ id: 'hp', name: 'HP', type: 'number' },
	{ id: 'kind', name: 'Kind', type: 'choice', options: [{ id: 'k1', label: 'Paintings' }] },
	{ id: 'bulk', name: 'Bulk', type: 'number', readOnly: true, formula: '{{ref:hp}} * 2' },
	{ id: 'tag', name: 'Tag', type: 'text', readOnly: true, formula: '{{ref:name}} + " " + {{ref:kind}}' },
]
const rows = [{ id: 'r1', values: { name: 'Water Lilies', hp: 45, kind: 'k1' } }]

describe('formulaRunner', () => {
	it('reads choices by their labels', () => {
		expect(formulaValueOfCell('k1', fields[2])).toEqual({ type: 'text', value: 'Paintings' })
		expect(formulaValueOfCell(null, fields[1])).toEqual({ type: 'empty' })
	})

	it('computes formula cells in a MemorySource', () => {
		const source = new MemorySource(fields, rows, { formulas: formulaRunner() })
		expect(source.cell('r1', 'bulk')).toMatchObject({ value: 90, origin: 'formula' })
		expect(source.cell('r1', 'tag')).toMatchObject({ value: 'Water Lilies Paintings', origin: 'formula' })
	})

	it('shows an error when the result does not fit the field', () => {
		const bad = fields.map((f) => (f.id === 'bulk' ? { ...f, formula: '"forty" * 2' } : f))
		const cell = new MemorySource(bad, rows, { formulas: formulaRunner() }).cell('r1', 'bulk')
		expect(cell.error).toMatch(/number/)
		const wrong = fields.map((f) => (f.id === 'bulk' ? { ...f, formula: '"forty"' } : f))
		expect(new MemorySource(wrong, rows, { formulas: formulaRunner() }).cell('r1', 'bulk').error).toBe(
			'This formula gives text here, not a number.',
		)
	})

	it('gives the field its formula type when the formula changes', () => {
		const source = new MemorySource(fields, rows, { formulas: formulaRunner() })
		source.setFormula!('bulk', '{{ref:hp}} > 10')
		expect(source.fields.find((f) => f.id === 'bulk')?.type).toBe('checkbox')
		expect(source.cell('r1', 'bulk').value).toBe(true)
	})
})
