// A source's formula runner (MemorySourceOptions.formulas): the app passes in a formula language, and
// formula cells come from it with its errors. Without one, `{Field}` templates work as before.
import '@testing-library/jest-dom/vitest'
import { flushSync } from 'svelte'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render } from '@testing-library/svelte'
import { MemorySource, type MemoryRow } from './memory.svelte'
import CellValue from '../parts/CellValue.svelte'
import type { Field, FormulaRunner } from '../core/model'

afterEach(cleanup)

const fields = (): Field[] => [
	{ id: 'name', name: 'Name', type: 'text', primary: true },
	{ id: 'n', name: 'N', type: 'number' },
	{ id: 'calc', name: 'Calc', type: 'number', readOnly: true, formula: 'double n' },
]
const rows = (): MemoryRow[] => [{ id: 'a', values: { name: 'A', n: 4 } }]

/** A toy language: `double <field>` doubles a number; anything else is an error. */
const toy: FormulaRunner = {
	run(field, _fields, read) {
		const m = /^double (\w+)$/.exec(field.formula ?? '')
		if (!m) return { value: null, error: "Can't read this formula." }
		return { value: Number(read(m[1])) * 2 }
	},
	resultType: (formula) => (formula.startsWith('double') ? 'number' : 'text'),
}

describe('MemorySource formulas', () => {
	it('computes formula cells with the runner it is given', () => {
		const s = new MemorySource(fields(), rows(), { formulas: toy })
		expect(s.cell('a', 'calc')).toEqual({ value: 8, origin: 'formula' })
	})

	it('passes the runner’s error with the cell', () => {
		const f = fields()
		f[2].formula = 'triple n'
		const s = new MemorySource(f, rows(), { formulas: toy })
		expect(s.cell('a', 'calc')).toMatchObject({ value: null, origin: 'formula', error: "Can't read this formula." })
	})

	it('gives a computed field the type its new formula has', () => {
		const s = new MemorySource(fields(), rows(), { formulas: toy })
		s.setFormula('calc', 'something else')
		expect(s.fields.find((f) => f.id === 'calc')?.type).toBe('text')
	})

	it('keeps {Field} templates without a runner', () => {
		const f = fields()
		f[2] = { id: 'calc', name: 'Calc', type: 'text', formula: '{Name}!' }
		expect(new MemorySource(f, rows()).cell('a', 'calc').value).toBe('A!')
	})
})

describe('CellValue error', () => {
	it('draws a formula error in place of the value', () => {
		const { getByTestId } = render(CellValue, { field: fields()[2], value: null, error: 'Not a number.' })
		const el = getByTestId('formula-error')
		expect(el).toHaveTextContent('Not a number.')
		expect(el).toHaveAttribute('role', 'note')
	})

	describe('a formula that reads something outside the source', () => {
		let rate = 2
		const rated: FormulaRunner = { run: (_field, _fields, read) => ({ value: Number(read('n')) * rate }) }

		for (const raw of [true, false]) {
			it(`recalculate() works it out again, and keeps the rows and the undo steps (${raw ? 'raw' : 'deep'})`, () => {
				rate = 2
				const s = new MemorySource(fields(), rows(), { formulas: rated, raw })
				s.write([{ row: 'a', field: 'n', value: 5 }])
				const events = vi.fn()
				s.subscribe(events)
				const seen: unknown[] = []
				const stop = $effect.root(() => {
					$effect(() => void seen.push([s.cell('a', 'calc').value, ...s.column!('calc')]))
				})
				flushSync()
				const data = s.data
				rate = 3
				expect(s.column!('calc')).toEqual([10])
				s.recalculate()
				flushSync()
				expect(seen).toEqual([[10, 10], [15, 15]])
				expect(s.data).toBe(data)
				expect(events).not.toHaveBeenCalled()
				s.undo()
				expect([s.cell('a', 'n').value, s.cell('a', 'calc').value]).toEqual([4, 12])
				stop()
			})
		}

		it('can be called from an effect that reads what changed', () => {
			let from = $state(2)
			const s = new MemorySource(fields(), rows(), { formulas: rated })
			let ran = 0
			const stop = $effect.root(() => {
				$effect(() => {
					rate = from
					ran++
					s.recalculate()
				})
			})
			flushSync()
			from = 10
			flushSync()
			expect([ran, s.cell('a', 'calc').value]).toEqual([2, 40])
			stop()
		})
	})
})
