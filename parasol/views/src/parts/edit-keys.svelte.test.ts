// While a value is edited, the view acts on none of its keys (⌘A, Delete, arrows), but an app's
// own ⌘ shortcut (⌘K for its command palette, handled on the window) still reaches the app. A
// rich text value's own ⌘K makes a link, so that one stays in the field.
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render } from '@testing-library/svelte'
import { tick } from 'svelte'
import Table from '../table/Table.svelte'
import { MemorySource } from '../sources/memory.svelte'
import { ViewModel } from '../view-model.svelte'
import { makeView } from '../core/view'
import type { Field } from '../core/model'
import { loadAll } from '../load-all'

beforeAll(loadAll)

const FIELDS: Field[] = [
	{ id: 'name', name: 'Name', type: 'text', primary: true },
	{ id: 'note', name: 'Note', type: 'text', plain: true },
	{ id: 'n', name: 'N', type: 'number' },
	{ id: 'body', name: 'Body', type: 'text' },
]
function model() {
	const s = new MemorySource(structuredClone(FIELDS), [
		{ id: 'a', values: { name: 'Alpha', note: 'x', n: 3, body: 'Some text' } },
		{ id: 'b', values: { name: 'Beta', note: 'y', n: 4, body: 'More' } },
	])
	const view = $state(makeView(s.fields, { kind: 'table' }))
	return { s, vm: new ViewModel(s, view) }
}

let heard: string[] = []
const listen = (e: KeyboardEvent) => heard.push(`${e.metaKey ? '⌘' : ''}${e.ctrlKey ? '^' : ''}${e.key}`)
afterEach(() => {
	window.removeEventListener('keydown', listen)
	heard = []
	cleanup()
})

async function editing(field: string) {
	const m = model()
	const { container } = render(Table, { vm: m.vm })
	m.vm.startEdit({ row: 'a', field })
	await tick()
	await tick()
	window.addEventListener('keydown', listen)
	const cell = container.querySelector<HTMLElement>(`[data-cell][data-row="a"][data-field="${field}"]`)!
	const typed = cell.querySelector<HTMLElement>('textarea, input, [contenteditable="true"]')
	expect(typed, `an editor in ${field}`).toBeTruthy()
	return { ...m, typed: typed! }
}

describe('keys while a value is edited', () => {
	for (const [what, field] of [
		['a title', 'name'],
		['a text value', 'note'],
		['a number', 'n'],
		['a rich text value', 'body'],
	] as const)
		it(`in ${what}, a ⌘ key the field doesn't use reaches the window and the view does nothing with it`, async () => {
			const { vm, typed } = await editing(field)
			await fireEvent.keyDown(typed, { key: 'j', metaKey: true })
			await fireEvent.keyDown(typed, { key: 'p', ctrlKey: true, metaKey: true })
			expect(heard).toEqual(['⌘j', '⌘^p'])
			expect(vm.sel.editing).toEqual({ row: 'a', field })
		})

	for (const [what, field] of [
		['a title', 'name'],
		['a text value', 'note'],
		['a number', 'n'],
	] as const)
		it(`in ${what}, ⌘K reaches the window (an app's command palette)`, async () => {
			const { typed } = await editing(field)
			await fireEvent.keyDown(typed, { key: 'k', metaKey: true })
			expect(heard).toEqual(['⌘k'])
		})

	it("in a rich text value, ⌘K is the field's own (a link) and goes no further", async () => {
		const { typed } = await editing('body')
		// The test's browser isn't a Mac, so the field's Mod-k is Ctrl+K.
		await fireEvent.keyDown(typed, { key: 'k', ctrlKey: true })
		expect(heard).toEqual([])
	})

	for (const field of ['name', 'note', 'n', 'body'])
		it(`in ${field}, the view ignores ⌘A, ⌘D, Delete, Backspace, arrows and letters`, async () => {
			const { s, vm, typed } = await editing(field)
			const before = s.cell('b', field).value
			// ⌘D fills down in the table; the field doesn't use it, so it's the app's, never the view's.
			await fireEvent.keyDown(typed, { key: 'd', metaKey: true })
			expect(heard).toEqual(['⌘d'])
			heard = []
			// The field's own keys and the view's go no further than the field.
			for (const init of [
				{ key: 'a', metaKey: true },
				{ key: 'z', metaKey: true },
				{ key: 'Delete' },
				{ key: 'Backspace' },
				{ key: 'ArrowDown' },
				{ key: 'ArrowRight', metaKey: true },
				{ key: 'q' },
			])
				await fireEvent.keyDown(typed, init)
			expect(heard).toEqual([])
			expect(vm.sel.editing).toEqual({ row: 'a', field })
			expect(vm.sel.size).toBeLessThanOrEqual(1)
			expect(s.cell('b', field).value).toEqual(before)
		})
})
