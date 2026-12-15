// ListRows.check: a list draws a property as a checkbox at each row's start, after a nested row's
// toggle. A click ticks it, Option-click opens a choice's options, a checked row is struck through,
// and on a phone the sub-item toggle moves to the row's end.
import '@testing-library/jest-dom/vitest'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/svelte'
import { viewport } from '@parasolui/ui/viewport'
import ViewHost from '../ViewHost.svelte'
import { MemorySource } from '../sources/memory.svelte'
import { makeView, type Field, type ListRows } from '../core'
import { loadAll } from '../load-all'

beforeAll(loadAll)
afterEach(() => {
	cleanup()
	viewport.phone = false
})

const FIELDS: Field[] = [
	{ id: 'name', name: 'Name', type: 'text', primary: true },
	{
		id: 'status',
		name: 'Status',
		type: 'choice',
		defaultOption: 'todo',
		options: [
			{ id: 'todo', label: 'To Do', group: 'open' },
			{ id: 'doing', label: 'Doing', group: 'started' },
			{ id: 'done', label: 'Done', group: 'finished' },
		],
		optionGroups: [
			{ id: 'open', label: 'To-do', counts: 'unchecked' },
			{ id: 'started', label: 'In progress', counts: 'between' },
			{ id: 'finished', label: 'Complete', counts: 'checked' },
		],
	},
	{ id: 'parent', name: 'Parent', type: 'ref' },
]
const ROWS = [
	{ id: 'a', values: { name: 'Alpha', status: 'todo' } },
	{ id: 'b', values: { name: 'Beta', status: 'doing', parent: 'a' } },
	{ id: 'c', values: { name: 'Gamma', status: 'done' } },
]
const show = (list: ListRows, subitems = false) => {
	const s = new MemorySource(structuredClone(FIELDS), structuredClone(ROWS))
	render(ViewHost, { source: s, view: makeView(s.fields, { kind: 'list', fields: [{ id: 'name' }, { id: 'status' }], list, ...(subitems ? { subitems: { field: 'parent' } } : {}) }) })
	return s
}
const row = async (id: string) => (await screen.findAllByTestId('list-item')).find((r) => r.dataset.rowId === id)!
const box = async (id: string) => within(await row(id)).getByTestId('list-check-box')

describe('list checkbox', () => {
	it("draws each row's state, strikes a checked row through, and leaves the status pill out", async () => {
		show({ check: 'status' })
		expect(await box('a')).toHaveAttribute('aria-checked', 'false')
		expect(await box('c')).toHaveAttribute('aria-checked', 'true')
		expect(within(await row('c')).getByRole('gridcell')).toHaveClass('checked')
		expect(within(await row('a')).queryByText('To Do')).toBeNull()
	})

	it('a click checks the row and a second unchecks it, to the default option', async () => {
		const s = show({ check: 'status' })
		await fireEvent.click(await box('a'))
		expect(s.cell('a', 'status').value).toBe('done')
		await fireEvent.click(await box('a'))
		expect(s.cell('a', 'status').value).toBe('todo')
	})

	it("a click on an in-between box opens the options rather than guessing", async () => {
		const s = show({ check: 'status' })
		await fireEvent.click(await box('b'))
		expect(s.cell('b', 'status').value).toBe('doing')
		expect(await screen.findByTestId('bulk-editor')).toBeInTheDocument()
	})

	it("Option-click opens the property's options instead", async () => {
		const s = show({ check: 'status' })
		await fireEvent.click(await box('a'), { altKey: true })
		expect(s.cell('a', 'status').value).toBe('todo')
		expect(await screen.findByTestId('bulk-editor')).toBeInTheDocument()
	})

	it('draws no box for a choice property that has no checked group', async () => {
		const s = new MemorySource(FIELDS.map((f) => (f.id === 'status' ? { ...f, optionGroups: f.optionGroups!.map(({ counts: _, ...g }) => g) } : f)), structuredClone(ROWS))
		render(ViewHost, { source: s, view: makeView(s.fields, { kind: 'list', list: { check: 'status' } }) })
		expect(within(await row('a')).queryByTestId('list-check-box')).toBeNull()
	})

	it("puts a nested row's toggle before its box, and at the row's end on a phone", async () => {
		show({ check: 'status' }, true)
		const main = within(await row('a')).getByRole('gridcell')
		const order = () => [...main.querySelectorAll('[data-testid="subitem-toggle"], [data-testid="list-check-box"]')].map((e) => e.getAttribute('data-testid'))
		expect(order()).toEqual(['subitem-toggle', 'list-check-box'])
		viewport.phone = true
		await new Promise((r) => setTimeout(r))
		expect(order()).toEqual(['list-check-box', 'subitem-toggle'])
		expect(within(main).getByTestId('subitem-end')).toBeInTheDocument()
	})
})
