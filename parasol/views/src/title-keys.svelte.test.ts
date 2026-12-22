// Keys that end typing a title: Enter keeps it and moves down; Shift+Enter keeps it and starts a
// new row below, in the same group, title ready; ⌘Enter keeps it and opens the row's page. A new
// row from any New is brought into view with its title ready to type, in every layout.
import '@testing-library/jest-dom/vitest'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/svelte'
import { tick } from 'svelte'
import { MemorySource } from './sources/memory.svelte'
import { ViewModel } from './view-model.svelte'
import { makeView } from './core/view'
import type { Field } from './core/model'
import CellEditor from './parts/CellEditor.svelte'
import { loadAll } from './load-all'

// The layouts, the page's editor and the rich text field load on first use; these tests draw them at once.
beforeAll(loadAll)

afterEach(cleanup)

const FIELDS: Field[] = [
	{ id: 'name', name: 'Name', type: 'text', primary: true },
	{ id: 'kind', name: 'Kind', type: 'text' },
]
function make() {
	const s = new MemorySource(structuredClone(FIELDS), [
		{ id: 'a', values: { name: 'A', kind: 'x' } },
		{ id: 'b', values: { name: 'B', kind: 'y' } },
	])
	const view = $state(makeView(s.fields))
	view.group = { field: 'kind', collapsed: [] }
	return { s, vm: new ViewModel(s, view) }
}

describe('title keys', () => {
	it('CellEditor hands back new on Shift+Enter and open on ⌘Enter, in a title only', async () => {
		const oncommit = vi.fn()
		const field = FIELDS[0]
		const first = render(CellEditor, { field, value: 'A', title: true, oncommit, oncancel: () => {} })
		await fireEvent.keyDown(screen.getByRole('textbox'), { key: 'Enter', shiftKey: true })
		expect(oncommit).toHaveBeenLastCalledWith('A', 'new')
		first.unmount()
		render(CellEditor, { field, value: 'A', title: true, oncommit, oncancel: () => {} })
		await fireEvent.keyDown(screen.getByRole('textbox'), { key: 'Enter', metaKey: true })
		expect(oncommit).toHaveBeenLastCalledWith('A', 'open')
		cleanup()
		render(CellEditor, { field: FIELDS[1], value: 'x', oncommit, oncancel: () => {} })
		await fireEvent.keyDown(screen.getByRole('textbox'), { key: 'Enter', shiftKey: true })
		expect(oncommit).toHaveBeenLastCalledWith('x', 'up')
	})

	it('Shift+Enter in a title starts a new row below, in its group', async () => {
		const { s, vm } = make()
		vm.startEdit({ row: 'a', field: 'name' })
		vm.commitEdit('A2', 'new')
		expect(s.cell('a', 'name').value).toBe('A2')
		const made = s.rows[1]
		expect(made).not.toBe('b')
		expect(s.cell(made, 'kind').value).toBe('x')
		expect(vm.sel.rows).toEqual([made])
	})

	it('⌘Enter in a title opens the row', () => {
		const { vm } = make()
		vm.startEdit({ row: 'b', field: 'name' })
		vm.commitEdit('B', 'open')
		expect(vm.opened).toBe('b')
	})
})

describe('a new row', () => {
	const LAYOUTS = ['table', 'list', 'gallery', 'board'] as const
	const NEWS = {
		'New (addRow)': (vm: ViewModel) => vm.addRow(),
		'New in a group (addRowIn)': (vm: ViewModel) => vm.addRowIn('x'),
		'Shift+Enter (insertBeside)': (vm: ViewModel) => vm.insertBeside('a', 'below'),
	}
	for (const layout of LAYOUTS)
		for (const [how, add] of Object.entries(NEWS))
			it(`${how} in a ${layout}: is selected, brought into view and its title is ready to type`, async () => {
				const { vm } = make()
				vm.view.kind = layout
				const reveal = vi.fn()
				vm.reveal = reveal
				const id = add(vm)!
				expect(id).toBeTruthy()
				expect(vm.sel.rows).toEqual([id])
				// Once the layout has drawn its update (tick), as the CSV import's new rows are.
				await tick()
				expect(reveal).toHaveBeenCalledWith(id)
				if (layout === 'table') expect(vm.sel.editing).toEqual({ row: id, field: 'name' })
				else expect(vm.renaming).toBe(id)
			})

	for (const layout of LAYOUTS)
		it(`addRow with rename off in a ${layout}: selected and brought into view, its title not opened`, async () => {
			const { vm } = make()
			vm.view.kind = layout
			const reveal = vi.fn()
			vm.reveal = reveal
			const id = vm.addRow(undefined, undefined, { rename: false })!
			expect(id).toBeTruthy()
			expect(vm.sel.rows).toEqual([id])
			await tick()
			expect(reveal).toHaveBeenCalledWith(id)
			expect(vm.sel.editing).toBeNull()
			expect(vm.renaming).toBeNull()
		})

	it('waits for a layout that scrolls to draw the row before opening its title', async () => {
		const { vm } = make()
		vm.view.kind = 'board'
		let drawn!: () => void
		vm.reveal = () => new Promise<void>((r) => (drawn = r))
		const id = vm.addRow()!
		await tick()
		expect(vm.renaming).toBeNull()
		drawn()
		await tick()
		expect(vm.renaming).toBe(id)
	})
})
