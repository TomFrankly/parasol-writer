// Numbers in a table: even-width digits, the copy button on the start side of a value aligned to the
// end, and a formula aligned (and formatted) like what it gives.
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render } from '@testing-library/svelte'
import { tick } from 'svelte'
import ViewHost from '../ViewHost.svelte'
import { MemorySource } from '../sources/memory.svelte'
import { makeView } from '../core'
import { fieldKinds } from '../parts/field-kinds'
import type { Field, Value } from '../core/model'
import { loadAll } from '../load-all'
import { resetKitHost } from '@parasolui/ui/host'

beforeAll(loadAll)
afterEach(() => (cleanup(), resetKitHost()))

// A runner that gives a number for `double n` and text for anything else, whatever the field's type.
const runner = {
	run(field: Field, _fields: readonly Field[], read: (id: string) => Value) {
		const n = read('n')
		return { value: field.formula === 'double n' && typeof n === 'number' ? n * 2000 : `n is ${n}` }
	},
}
const FIELDS: Field[] = [
	{ id: 'name', name: 'Name', type: 'text', primary: true },
	{ id: 'n', name: 'N', type: 'number' },
	{ id: 'calc', name: 'Calc', type: 'text', readOnly: true, formula: 'double n' },
	{ id: 'said', name: 'Said', type: 'text', readOnly: true, formula: 'say n' },
]
function host() {
	const source = new MemorySource(structuredClone(FIELDS), [{ id: 'a', values: { name: 'Alpha', n: 1936 } }], { formulas: runner })
	const view = $state(makeView(source.fields, { kind: 'table' }))
	render(ViewHost, { source, view })
}
const cell = (field: string) => document.querySelector<HTMLElement>(`[data-cell][data-row="a"][data-field="${field}"]`)!

// The light row the table copies for rows still waiting to draw full: its cells carry the columns' classes.
const light = (i: number) => document.querySelectorAll<HTMLElement>('[aria-hidden="true"].dv-light > .dv-light-cell')[i]

describe('numbers in a table', () => {
	it('draws every value aligned to the end with even-width digits, whatever its kind', () => {
		const kinds = fieldKinds([{ id: 'score', type: 'text', label: 'Score', def: { align: 'end' } }])
		const source = new MemorySource([{ id: 'name', name: 'Name', type: 'text', primary: true }, { id: 'score', name: 'Score', type: 'text', kind: 'score' }], [{ id: 'a', values: { name: 'Alpha', score: '1936' } }], { kinds })
		const view = $state(makeView(source.fields, { kind: 'table' }))
		render(ViewHost, { source, view })
		expect(cell('score').querySelector('.dv-text')?.classList.contains('num')).toBe(true)
	})

	it("puts a value's copy button on the start side when the value is aligned to the end", async () => {
		host()
		await fireEvent.pointerOver(cell('n'))
		await tick()
		expect(cell('n').querySelector('.dv-copy')?.classList.contains('end')).toBe(true)
		await fireEvent.pointerOver(cell('said'))
		await tick()
		expect(cell('said').querySelector('.dv-copy')?.classList.contains('end')).toBe(false)
	})

	it('aligns a formula like what it gives, in a full row and a light one', () => {
		// A long table draws light rows, copied from one hidden row whose cells carry the columns' classes.
		const rows = Array.from({ length: 2000 }, (_, i) => ({ id: i ? `r${i}` : 'a', values: { name: `Row ${i}`, n: 1936 + i } }))
		const source = new MemorySource(structuredClone(FIELDS), rows, { formulas: runner })
		const view = $state(makeView(source.fields, { kind: 'table' }))
		render(ViewHost, { source, view })
		expect(cell('calc').classList.contains('end')).toBe(true)
		expect(cell('calc').querySelector('.dv-text')?.classList.contains('num')).toBe(true)
		expect(cell('calc').textContent).toContain('3,872,000')
		expect(cell('said').classList.contains('end')).toBe(false)
		expect(cell('said').querySelector('.dv-text')?.classList.contains('num')).toBe(false)
		// Columns: Name, N, Calc, Said.
		expect([1, 2, 3].map((i) => light(i).classList.contains('end'))).toEqual([true, true, false])
	})
})
