// A table cell's copy button (Notion's): on the cell under the pointer and on the focused cell, out of
// the Tab order, copying the value as it reads. Not on the title (it has Open), a tick box or an empty value.
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render } from '@testing-library/svelte'
import { tick } from 'svelte'
import ViewHost from '../ViewHost.svelte'
import { MemorySource } from '../sources/memory.svelte'
import { makeView } from '../core'
import type { Field } from '../core/model'
import { loadAll } from '../load-all'
import { resetKitHost, setKitHost } from '@parasolui/ui/host'

beforeAll(loadAll)

let copied: string[]
beforeEach(() => {
	copied = []
	Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: (t: string): Promise<void> => (copied.push(t), Promise.resolve()) } })
})
afterEach(() => (cleanup(), resetKitHost()))

const FIELDS: Field[] = [
	{ id: 'name', name: 'Name', type: 'text', primary: true },
	{ id: 'effort', name: 'Effort', type: 'number', unit: 'h' },
	{ id: 'tags', name: 'Tags', type: 'multi', options: [{ id: 'x', label: 'Red' }, { id: 'y', label: 'Blue' }] },
	{ id: 'done', name: 'Done', type: 'checkbox' },
	{ id: 'note', name: 'Note', type: 'text' },
]
function host() {
	const source = new MemorySource(structuredClone(FIELDS), [{ id: 'a', values: { name: 'Alpha', effort: 3, tags: ['x', 'y'], done: true, note: '' } }])
	const view = $state(makeView(source.fields, { kind: 'table' }))
	render(ViewHost, { source, view })
}
const cell = (field: string) => document.querySelector<HTMLElement>(`[data-cell][data-row="a"][data-field="${field}"]`)!
const button = (field: string) => cell(field).querySelector<HTMLElement>('[data-testid="copy-cell"]')
async function point(field: string) {
	await fireEvent.pointerOver(cell(field))
	await tick()
}

describe("a table cell's copy button", () => {
	it('shows on the cell under the pointer only, and copies the value as it reads', async () => {
		host()
		expect(document.querySelectorAll('[data-testid="copy-cell"]').length).toBe(0)
		await point('effort')
		expect(button('effort')).not.toBeNull()
		expect(button('effort')?.getAttribute('aria-label')).toBe('Copy Effort')
		expect(button('effort')?.tabIndex).toBe(-1)
		await fireEvent.click(button('effort')!)
		await point('tags')
		expect(button('effort')).toBeNull()
		await fireEvent.click(button('tags')!)
		await tick()
		expect(copied).toEqual(['3 h', 'Red, Blue'])
	})

	it('follows the pointer from row to row, and goes when the pointer leaves the table', async () => {
		const source = new MemorySource(structuredClone(FIELDS), [
			{ id: 'a', values: { name: 'Alpha', effort: 3 } },
			{ id: 'b', values: { name: 'Beta', effort: 5 } },
		])
		const view = $state(makeView(source.fields, { kind: 'table' }))
		render(ViewHost, { source, view })
		const at = (row: string) => document.querySelector<HTMLElement>(`[data-cell][data-row="${row}"][data-field="effort"]`)!
		const copies = () => [...document.querySelectorAll('[data-testid="copy-cell"]')].map((b) => b.closest<HTMLElement>('[data-cell]')!.dataset.row)
		await fireEvent.pointerOver(at('a'))
		await tick()
		expect(copies()).toEqual(['a'])
		await fireEvent.pointerOver(at('b'))
		await tick()
		expect(copies()).toEqual(['b'])
		await fireEvent.pointerLeave(document.querySelector('.dv-scroll')!)
		await tick()
		expect(copies()).toEqual([])
	})

	it('leaves out the title, a tick box and an empty value', async () => {
		host()
		for (const f of ['name', 'done', 'note']) {
			await point(f)
			expect(button(f), f).toBeNull()
		}
	})

	it("doesn't take the press: the selection stays as it was", async () => {
		host()
		await point('effort')
		// fireEvent says false when the event's default was prevented.
		expect(await fireEvent.pointerDown(button('effort')!)).toBe(false)
	})

	it('shows on the focused cell too, so the keyboard finds it (⌘C copies there)', async () => {
		host()
		const grid = document.querySelector<HTMLElement>('[role="grid"]')!
		grid.focus()
		// The first arrow selects the first value (the title, which has Open, not Copy); the next moves right.
		await fireEvent.keyDown(grid, { key: 'ArrowDown' })
		await tick()
		expect(cell('name').classList.contains('focus')).toBe(true)
		expect(button('name')).toBeNull()
		await fireEvent.keyDown(grid, { key: 'ArrowRight' })
		await tick()
		expect(cell('effort').classList.contains('focus')).toBe(true)
		expect(button('effort')?.closest('.dv-copy')?.classList.contains('focus')).toBe(true)
		await fireEvent.keyDown(grid, { key: 'ArrowRight' })
		await tick()
		expect(button('effort')).toBeNull()
		expect(button('tags')).not.toBeNull()
	})

	it('is off when the kit host says so', async () => {
		setKitHost({ copyButtons: () => false })
		host()
		await point('effort')
		expect(button('effort')).toBeNull()
	})

	it("is on a row's page as well: each property with text to copy, as it reads", async () => {
		host()
		await fireEvent.click(document.querySelector<HTMLElement>('[data-row-id="a"] [data-testid="open-row"]')!)
		await tick()
		const props = document.querySelector<HTMLElement>('[data-testid="page-properties"]')!
		expect(props).not.toBeNull()
		const copy = (f: string) => props.querySelector<HTMLElement>(`dd[data-field="${f}"] [data-copy-button]`)
		expect(copy('done')).toBeNull()
		expect(copy('note')).toBeNull()
		await fireEvent.click(copy('effort')!)
		await fireEvent.click(copy('tags')!)
		await tick()
		expect(copied).toEqual(['3 h', 'Red, Blue'])
	})
})
