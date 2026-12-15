// With ViewHost's `holdRows`, a row never moves or leaves a sorted, filtered
// or grouped view while it is being edited: not on keystrokes, not while its editor or menu is open.
// Once the edit is done (the change kept and its editor shut, or a text field such as the title
// left) the sort and filter apply again and the row may move or leave.
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/svelte'
import { flushSync, tick } from 'svelte'
import ViewHost from './ViewHost.svelte'
import { MemorySource } from './sources/memory.svelte'
import { ViewModel } from './view-model.svelte'
import { makeView, type ViewConfig, type ViewKind } from './core/view'
import type { Field } from './core/model'
import { loadAll } from './load-all'

beforeAll(loadAll)
afterEach(cleanup)

const FIELDS: Field[] = [
	{ id: 'name', name: 'Name', type: 'text', primary: true },
	{ id: 'n', name: 'N', type: 'number' },
	{
		id: 'status',
		name: 'Status',
		type: 'choice',
		options: [
			{ id: 'draft', label: 'Draft' },
			{ id: 'live', label: 'Published' },
		],
	},
]
const ROWS = () => [
	{ id: 'a', values: { name: 'Apple', n: 1, status: 'draft' } },
	{ id: 'b', values: { name: 'Banana', n: 2, status: 'draft' } },
	{ id: 'c', values: { name: 'Cherry', n: 3, status: 'draft' } },
]

function model(opts: Partial<ViewConfig> = {}, hold = true) {
	const s = new MemorySource(structuredClone(FIELDS), ROWS())
	const view = $state({ ...makeView(s.fields, { kind: 'table' }), sorts: [{ field: 'n', dir: 'asc' as const }], ...opts })
	const vm = new ViewModel(s, view)
	vm.holdRows = hold
	flushSync()
	// The layout shows the rows (reads them) before anything is edited.
	void vm.rows
	return { s, vm, view }
}

describe('holdRows in the view model', () => {
	it('a table value being edited keeps its row in place; once kept, the sort applies', () => {
		const { s, vm } = model()
		expect(vm.rows).toEqual(['a', 'b', 'c'])
		vm.sel.edit({ row: 'a', field: 'n' })
		s.write([{ row: 'a', field: 'n', value: 9 }])
		flushSync()
		expect(vm.rows).toEqual(['a', 'b', 'c'])
		s.write([{ row: 'a', field: 'n', value: 10 }])
		flushSync()
		expect(vm.rows).toEqual(['a', 'b', 'c'])
		vm.sel.stopEditing()
		flushSync()
		expect(vm.rows).toEqual(['b', 'c', 'a'])
	})

	it('a row the filter would drop stays while it is edited, and leaves once the edit is done', () => {
		const { s, vm } = model({ filters: [{ id: 'f', field: 'status', op: 'is', value: 'draft' }] })
		vm.sel.edit({ row: 'b', field: 'status' })
		s.write([{ row: 'b', field: 'status', value: 'live' }])
		flushSync()
		expect(vm.rows).toEqual(['a', 'b', 'c'])
		expect(vm.result.filteredOut).toBe(0)
		vm.sel.stopEditing()
		flushSync()
		expect(vm.rows).toEqual(['a', 'c'])
		expect(vm.result.filteredOut).toBe(1)
	})

	it('a row stays in its group while its grouped value is being picked', () => {
		const { s, vm } = model({ group: { field: 'status', collapsed: [] } })
		vm.sel.edit({ row: 'a', field: 'status' })
		s.write([{ row: 'a', field: 'status', value: 'live' }])
		flushSync()
		expect(vm.result.groups?.find((g) => g.key === 'draft')?.rows).toEqual(['a', 'b', 'c'])
		expect(vm.result.groups?.find((g) => g.key === 'live')?.rows ?? []).toEqual([])
		vm.sel.stopEditing()
		flushSync()
		expect(vm.result.groups?.find((g) => g.key === 'live')?.rows).toEqual(['a'])
	})

	it('a title typed in place (a list or card) holds its row until it is kept', () => {
		const { s, vm } = model({ kind: 'list', sorts: [{ field: 'name', dir: 'asc' }] })
		vm.renaming = 'a'
		s.write([{ row: 'a', field: 'name', value: 'Zucchini' }])
		flushSync()
		expect(vm.rows).toEqual(['a', 'b', 'c'])
		vm.renaming = null
		flushSync()
		expect(vm.rows).toEqual(['b', 'c', 'a'])
	})

	it('the open row is held while its page is being edited (vm.pageEditing)', () => {
		const { s, vm } = model()
		vm.open('a')
		vm.pageEditing = true
		s.write([{ row: 'a', field: 'n', value: 9 }])
		flushSync()
		expect(vm.rows).toEqual(['a', 'b', 'c'])
		vm.pageEditing = false
		flushSync()
		expect(vm.rows).toEqual(['b', 'c', 'a'])
	})

	it('a second row edited while the first is held: each holds its own place, and lets go on its own', () => {
		const { s, vm } = model()
		vm.open('a')
		vm.pageEditing = true
		s.write([{ row: 'a', field: 'n', value: 9 }])
		flushSync()
		vm.sel.edit({ row: 'b', field: 'n' })
		s.write([{ row: 'b', field: 'n', value: 0 }])
		flushSync()
		expect(vm.rows).toEqual(['a', 'b', 'c'])
		vm.pageEditing = false
		flushSync()
		// a goes to its place; b, still being edited, stays where it is on screen (second).
		expect(vm.rows).toEqual(['c', 'b', 'a'])
		vm.sel.stopEditing()
		flushSync()
		expect(vm.rows).toEqual(['b', 'c', 'a'])
	})

	it('changing the sort while a row is held is never held', () => {
		const { s, vm, view } = model()
		vm.sel.edit({ row: 'a', field: 'n' })
		s.write([{ row: 'a', field: 'n', value: 9 }])
		flushSync()
		view.sorts = [{ field: 'n', dir: 'desc' }]
		flushSync()
		expect(vm.rows).toEqual(['a', 'c', 'b'])
	})

	it('off (the default): an edit moves the row at once, as before', () => {
		const { s, vm } = model({}, false)
		vm.sel.edit({ row: 'a', field: 'n' })
		s.write([{ row: 'a', field: 'n', value: 9 }])
		flushSync()
		expect(vm.rows).toEqual(['b', 'c', 'a'])
		expect(new ViewModel(s, makeView(s.fields)).holdRows).toBe(false)
	})

	it('the layouts slide the row to its place when it is let go', () => {
		const { s, vm } = model()
		const before = vm.motion
		vm.sel.edit({ row: 'a', field: 'n' })
		s.write([{ row: 'a', field: 'n', value: 9 }])
		flushSync()
		const during = vm.motion
		vm.sel.stopEditing()
		flushSync()
		expect(vm.motion).not.toBe(during)
		expect(vm.motion).toBe(before)
		// The arrangement (what Load more counts under) didn't change.
		expect(vm.arrangement).toBe(JSON.parse(JSON.stringify(vm.arrangement)))
	})
})

function host(kind: ViewKind, opts: Partial<ViewConfig> = {}) {
	const s = new MemorySource(structuredClone(FIELDS), ROWS())
	const view = $state({ ...makeView(s.fields, { kind }), sorts: [{ field: 'name', dir: 'asc' as const }], ...opts })
	render(ViewHost, { source: s, view, holdRows: true, opened: 'a' })
	flushSync()
	return s
}
const shown = (kind: ViewKind) => [...document.querySelectorAll(kind === 'table' ? '.dv-view [data-row-id][role="row"]' : '.dv-view [data-testid="list-item"]')].map((e) => (e as HTMLElement).dataset.rowId)

describe('holdRows with the open row’s page (side peek)', () => {
	it('typing the title in the peek keeps the row in place; leaving the title sorts it', async () => {
		host('list')
		expect(shown('list')).toEqual(['a', 'b', 'c'])
		const title = (await screen.findByTestId('page-title')) as HTMLTextAreaElement
		title.focus()
		await tick()
		await fireEvent.input(title, { target: { value: 'Zucchini' } })
		flushSync()
		await tick()
		expect(shown('list')).toEqual(['a', 'b', 'c'])
		expect(screen.getAllByTestId('list-item')[0].textContent).toContain('Zucchini')
		title.blur()
		await new Promise((r) => setTimeout(r, 10))
		flushSync()
		await tick()
		expect(shown('list')).toEqual(['b', 'c', 'a'])
	})

	it('a property edited in the peek holds its row while its field has focus; done, the filter drops it', async () => {
		const s = host('list', { sorts: [], filters: [{ id: 'f', field: 'status', op: 'is', value: 'draft' }] })
		const page = await screen.findByTestId('item-page')
		// A field of the page with focus is an edit in progress (an input stands for a property's editor).
		const field = document.createElement('input')
		page.append(field)
		field.focus()
		await tick()
		s.write([{ row: 'a', field: 'status', value: 'live' }])
		flushSync()
		await tick()
		expect(shown('list')).toEqual(['a', 'b', 'c'])
		// Its editor shut: focus back on the property's button (not a field).
		const button = document.createElement('button')
		page.append(button)
		button.focus()
		await new Promise((r) => setTimeout(r, 10))
		flushSync()
		await tick()
		expect(shown('list')).toEqual(['b', 'c'])
	})
})
