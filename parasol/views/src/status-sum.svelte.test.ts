// A range of numbers shows its sum in the status line, as Sheets does ("Sum: 30"), in the
// column's format when it's one column; a range with no numbers still says how many values.
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/svelte'
import { flushSync } from 'svelte'
import StatusBar from './StatusBar.svelte'
import { ViewModel } from './view-model.svelte'
import { MemorySource } from './sources/memory.svelte'
import { makeView, type Field } from './core'

afterEach(cleanup)

const FIELDS: Field[] = [
	{ id: 'name', name: 'Name', type: 'text', primary: true },
	{ id: 'qty', name: 'Count', type: 'number' },
	{ id: 'price', name: 'Price', type: 'number', unit: '$' },
]
const ROWS = [
	{ id: 'a', values: { name: 'Apple', qty: 10, price: 1.5 } },
	{ id: 'b', values: { name: 'Pear', qty: 20, price: 2 } },
	{ id: 'c', values: { name: 'Plum', qty: null, price: 3 } },
]

function status() {
	const s = new MemorySource(structuredClone(FIELDS), structuredClone(ROWS))
	const vm = new ViewModel(s, makeView(s.fields, { kind: 'table' }))
	render(StatusBar, { vm })
	const range = (a: [string, string], b: [string, string]) => {
		vm.sel.pick({ row: a[0], field: a[1] })
		vm.sel.pick({ row: b[0], field: b[1] }, true)
		flushSync()
		return screen.getByTestId('status-selection').textContent
	}
	return range
}

describe('the status line under a range', () => {
	it('sums the numbers, leaving out empty values', () => {
		expect(status()(['a', 'qty'], ['c', 'qty'])).toBe('Sum: 30')
	})
	it('shows the sum in the column format', () => {
		expect(status()(['a', 'price'], ['c', 'price'])).toBe('Sum: $6.5')
	})
	it('sums across number columns, and counts a range with no numbers', () => {
		const range = status()
		expect(range(['a', 'qty'], ['b', 'price'])).toBe('Sum: 33.5')
		expect(range(['a', 'name'], ['c', 'name'])).toBe('3 values')
	})
})
