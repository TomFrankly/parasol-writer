// A board's collapsed column, its new cards and its words, and the Group panel's
// "Order groups by" as sort orders (not summary maths).
import '@testing-library/jest-dom/vitest'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/svelte'
import { flushSync, tick } from 'svelte'
import ViewHost from '../ViewHost.svelte'
import GroupPanel from '../toolbar/GroupPanel.svelte'
import { MemorySource } from '../sources/memory.svelte'
import { ViewModel } from '../view-model.svelte'
import { makeView, rowsSaid, type Field } from '../core'
import { runQuery } from '../core/query'
import { loadAll } from '../load-all'

// The layouts, the page's editor and the rich text field load on first use; these tests draw them at once.
beforeAll(loadAll)

afterEach(cleanup)

const FIELDS: Field[] = [
	{ id: 'name', name: 'Name', type: 'text', primary: true },
	{
		id: 'status',
		name: 'Status',
		type: 'choice',
		options: [
			{ id: 'todo', label: 'To do', hue: 'blue' },
			{ id: 'doing', label: 'Doing', hue: 'orange' },
			{ id: 'done', label: 'Done', hue: 'green' },
		],
	},
	{ id: 'when', name: 'When', type: 'date' },
]
const ROWS = [
	{ id: 'a', values: { name: 'Alpha', status: 'todo', when: '2026-01-05' } },
	{ id: 'b', values: { name: 'Beta', status: 'todo', when: '2026-03-05' } },
	{ id: 'c', values: { name: 'Gamma', status: 'doing', when: '2026-02-05' } },
]
function model(kind: 'board' | 'table' | 'list' = 'board') {
	const s = new MemorySource(structuredClone(FIELDS), structuredClone(ROWS))
	const view = $state(makeView(s.fields, { kind }))
	view.group = { field: 'status', collapsed: [] }
	return { s, view, vm: new ViewModel(s, view) }
}

describe('words', () => {
	it('a board says card, a table row, a list or gallery item', () => {
		expect(rowsSaid('board', 1)).toBe('a card')
		expect(rowsSaid('board', 3)).toBe('3 cards')
		expect(rowsSaid('table', 2)).toBe('2 rows')
		expect(rowsSaid('list', 1)).toBe('an item')
		expect(rowsSaid('gallery', 4)).toBe('4 items')
	})

	it('a delete on a board says "Deleted a card"; in a table, "row"', () => {
		const board = model('board')
		board.vm.removeRows(['a', 'b'])
		expect(board.vm.note).toBe('Deleted 2 cards')
		const table = model('table')
		table.vm.hide(['a'])
		expect(table.vm.note).toBe('Hid a row')
	})

	it("an app's deleteWords reword the delete's note and its toast", () => {
		const { vm } = model('table')
		vm.deleteWords = { label: 'Move to Trash', done: (what) => `Moved ${what} to the Trash` }
		vm.removeRows(['a', 'b'])
		expect(vm.note).toBe('Moved 2 rows to the Trash')
		const shown: string[] = []
		vm.toaster = { show: (t: { title: string }) => (shown.push(t.title), 't1'), dismiss: () => {} } as unknown as typeof vm.toaster
		vm.removeRows(['c'])
		expect(shown).toEqual(['Moved Gamma to the Trash'])
	})

	it('a move says "Moved a card" with Undo, and Undo puts it back', () => {
		const { s, vm } = model()
		vm.moveRowsBefore(['a'], null, { from: 'todo', to: 'done' })
		expect(s.cell('a', 'status').value).toBe('done')
		expect(vm.note).toBe('Moved a card')
		expect(vm.noteOffers).toBe('undo')
		vm.undo()
		expect(s.cell('a', 'status').value).toBe('todo')
		expect(vm.note).toBe('Undone')
	})
})

describe('a new card', () => {
	it('Esc with nothing typed drops it, leaving no step behind', () => {
		const { s, vm } = model()
		const id = vm.addRowIn('doing')!
		expect(s.rows).toContain(id)
		expect(vm.discardNew(id)).toBe(true)
		expect(s.rows).not.toContain(id)
		expect(s.rows).toEqual(['a', 'b', 'c'])
		expect(vm.canUndo).toBe(false)
	})

	it('stays once its title is kept or typed', () => {
		const { s, vm } = model()
		const kept = vm.addRowIn('doing')!
		vm.keepNew(kept)
		expect(vm.discardNew(kept)).toBe(false)
		expect(s.rows).toContain(kept)
		const typed = vm.addRowIn('doing')!
		vm.setTitle(typed, 'Something')
		expect(vm.discardNew(typed)).toBe(false)
		expect(s.rows).toContain(typed)
	})

	it('Esc in the board’s title field drops the card', async () => {
		const s = new MemorySource(structuredClone(FIELDS), structuredClone(ROWS))
		const view = $state(makeView(s.fields, { kind: 'board' }))
		view.group = { field: 'status', collapsed: [] }
		render(ViewHost, { source: s, view })
		const column = screen.getAllByTestId('board-column').find((c) => c.dataset.key === 'done')!
		await fireEvent.click(within(column).getByTestId('board-new'))
		await tick()
		expect(s.rows).toHaveLength(4)
		const input = within(column).getByTestId('title-input')
		await fireEvent.keyDown(input, { key: 'Escape' })
		flushSync()
		expect(s.rows).toHaveLength(3)
		expect(within(column).queryAllByTestId('card')).toHaveLength(0)
	})
})

describe('a collapsed column', () => {
	it('keeps the option’s pill and shows the bare count, as an open column does', () => {
		const s = new MemorySource(structuredClone(FIELDS), structuredClone(ROWS))
		const view = $state(makeView(s.fields, { kind: 'board' }))
		view.group = { field: 'status', collapsed: ['todo'] }
		render(ViewHost, { source: s, view })
		const strip = screen.getByTestId('board-strip')
		expect(strip.querySelector('.parasol-tag')).toHaveTextContent('To do')
		expect(within(strip).getByTestId('board-strip-count')).toHaveTextContent(/^2$/)
		expect(strip).toHaveAccessibleName('Expand To do, 2 cards')
		const doing = screen.getAllByTestId('board-column').find((c) => c.dataset.key === 'doing')!
		expect(doing.querySelector('.dv-count')).toHaveTextContent(/^1$/)
		expect(within(doing).getByRole('button', { name: 'Collapse Doing' })).toBeInTheDocument()
	})

	it('a selected card adds no status line under the board', async () => {
		const s = new MemorySource(structuredClone(FIELDS), structuredClone(ROWS))
		const view = $state(makeView(s.fields, { kind: 'board' }))
		view.group = { field: 'status', collapsed: [] }
		render(ViewHost, { source: s, view })
		await fireEvent.keyDown(screen.getByTestId('board'), { key: 'a', metaKey: true })
		flushSync()
		expect(screen.getAllByTestId('card')[0]).toHaveAttribute('aria-selected', 'true')
		expect(screen.queryByTestId('status')).toBeNull()
	})
})

describe('Order groups by', () => {
	it('lists sort orders, not summaries', async () => {
		const { vm } = model()
		render(GroupPanel, { vm })
		await fireEvent.click(screen.getByTestId('group-order-by'))
		await tick()
		const names = screen.getAllByRole('option').map((o) => o.textContent?.trim())
		expect(names).toEqual(['Option order', 'A → Z', 'Z → A', 'Manual', 'Count, Low → High', 'Count, High → Low'])
	})

	it('a date property offers Old → New and New → Old, and New → Old turns the groups around', async () => {
		const { vm, view, s } = model()
		view.group = { field: 'when', collapsed: [] }
		render(GroupPanel, { vm })
		expect(screen.getByTestId('group-order-by')).toHaveTextContent('Old → New')
		await fireEvent.click(screen.getByTestId('group-order-by'))
		await tick()
		await fireEvent.click(screen.getByTestId('group-order-default-desc'))
		expect(view.group.order).toEqual({ by: 'default', dir: 'desc' })
		const keys = runQuery(s, view).groups!.map((g) => g.key)
		const up = runQuery(s, { ...view, group: { ...view.group, order: undefined } }).groups!.map((g) => g.key)
		expect(keys).toEqual([...up].reverse())
	})
})
