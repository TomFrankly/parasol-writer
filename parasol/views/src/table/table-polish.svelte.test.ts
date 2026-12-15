// The table's paper cuts. The grip while sorted, row numbers a column already has, a
// number's unit while it's typed into, and the selection bar over the toolbar (not the headers).
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/svelte'
import { flushSync, tick } from 'svelte'
import ViewHost from '../ViewHost.svelte'
import CellEditor from '../parts/CellEditor.svelte'
import { MemorySource } from '../sources/memory.svelte'
import { makeView } from '../core'
import type { Field } from '../core/model'
import { loadAll } from '../load-all'

// The layouts, the page's editor and the rich text field load on first use; these tests draw them at once.
beforeAll(loadAll)

afterEach(cleanup)

const FIELDS: Field[] = [
	{ id: 'name', name: 'Name', type: 'text', primary: true },
	{ id: 'no', name: 'No.', type: 'number' },
	{ id: 'effort', name: 'Effort', type: 'number', unit: 'h' },
]
function host(fields: Field[] = FIELDS, opts: Parameters<typeof makeView>[1] = {}) {
	const source = new MemorySource(
		structuredClone(fields),
		['a', 'b', 'c'].map((id, i) => ({ id, values: { name: id.toUpperCase(), no: i + 1, effort: i } })),
	)
	const view = $state(makeView(source.fields, { kind: 'table', ...opts }))
	render(ViewHost, { source, view })
	return view
}
const gutters = () => [...document.querySelectorAll('.dv-gutter')]

describe('the row grip while the view is sorted', () => {
	it('shows when rows can be put in order by hand', () => {
		host()
		expect(gutters().length).toBe(3)
		expect(gutters().every((g) => !g.classList.contains('nogrip'))).toBe(true)
	})

	it('hides when a sort decides the order', async () => {
		const view = host()
		view.sorts = [{ field: 'no', dir: 'desc' }]
		flushSync()
		await tick()
		expect(gutters().every((g) => g.classList.contains('nogrip'))).toBe(true)
	})
})

describe("the gutter's row numbers", () => {
	it('show when no column numbers the rows', () => {
		host()
		expect(document.querySelectorAll('.dv-n').length).toBe(3)
	})

	it('leave off while a property that numbers the rows shows', async () => {
		const fields = FIELDS.map((f) => (f.id === 'no' ? { ...f, numbersRows: true } : f))
		const view = host(fields)
		expect(document.querySelectorAll('.dv-n').length).toBe(0)
		view.fields = view.fields.map((p) => (p.id === 'no' ? { ...p, hidden: true } : p))
		flushSync()
		await tick()
		expect(document.querySelectorAll('.dv-n').length).toBe(3)
	})
})

describe("a number's unit while it's typed into", () => {
	it('stays beside the field, which holds the number alone', () => {
		render(CellEditor, { field: FIELDS[2], value: 1, oncommit: vi.fn(), oncancel: vi.fn() })
		expect(screen.getByTestId('editor-unit').textContent).toBe('h')
		expect((screen.getByRole('textbox') as HTMLInputElement).value).toBe('1')
	})

	it('sits before a currency', () => {
		const price: Field = { id: 'p', name: 'Price', type: 'number', unit: '$' }
		render(CellEditor, { field: price, value: 12, oncommit: vi.fn(), oncancel: vi.fn() })
		const box = screen.getByTestId('unit-editor')
		expect(box.firstElementChild?.textContent).toBe('$')
	})

	it('has no unit box for a number without one', () => {
		render(CellEditor, { field: FIELDS[1], value: 1, oncommit: vi.fn(), oncancel: vi.fn() })
		expect(screen.queryByTestId('unit-editor')).toBeNull()
	})
})

describe('the selection bar', () => {
	it('takes the place of the toolbar tools, which step aside', async () => {
		// jsdom has no hit testing; the gutter's drag-to-select asks for it.
		document.elementFromPoint ??= () => null
		host()
		const toolbar = screen.getByTestId('toolbar')
		expect(toolbar.hasAttribute('data-bulk')).toBe(false)
		const picks = [...document.querySelectorAll<HTMLElement>('[data-testid="row-pick"]')]
		picks[0].dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 }))
		flushSync()
		await tick()
		// One ticked row is not a bulk selection: no bar (its actions are in its menu).
		expect(screen.queryByTestId('bulk-bar')).toBeNull()
		picks[1].dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 }))
		flushSync()
		await tick()
		expect(screen.getByTestId('bulk-bar')).toBeTruthy()
		expect(toolbar.hasAttribute('data-bulk')).toBe(true)
	})
})
