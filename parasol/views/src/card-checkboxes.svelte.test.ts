// A checkbox property on a card or a list row draws the table's tick box, ticked or empty, in
// every view: never the property's icon for a ticked one, never nothing for an unticked one. Where
// the view edits it, a click ticks or clears it (as the table's does) and the box is named by the
// value around it; in a read-only view it only shows (aria-disabled) and takes no focus.
import '@testing-library/jest-dom/vitest'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/svelte'
import ViewHost from './ViewHost.svelte'
import { MemorySource } from './sources/memory.svelte'
import { groupBy, makeView, type Field, type ViewKind } from './core'
import { loadAll } from './load-all'

beforeAll(loadAll)
afterEach(cleanup)

const FIELDS: Field[] = [
	{ id: 'name', name: 'Name', type: 'text', primary: true },
	{ id: 'stage', name: 'Stage', type: 'choice', options: [{ id: 'todo', label: 'To do' }] },
	{ id: 'done', name: 'Done', type: 'checkbox' },
]
const ROWS = [
	{ id: 'a', values: { name: 'Alpha', stage: 'todo', done: true } },
	{ id: 'b', values: { name: 'Beta', stage: 'todo', done: false } },
	{ id: 'c', values: { name: 'Gamma', stage: 'todo' } },
]
const KINDS = ['list', 'board', 'gallery'] as const

function show(kind: ViewKind, readOnly = false) {
	const source = new MemorySource(structuredClone(FIELDS), structuredClone(ROWS))
	const view = makeView(source.fields, { kind })
	if (kind === 'board') groupBy(view, source.fields.find((f) => f.id === 'stage')!)
	render(ViewHost, { source, view, readOnly })
	return source
}
const item = async (id: string) => (await screen.findAllByTestId(/^(list-item|card)$/)).find((el) => el.closest('[data-row-id]')?.getAttribute('data-row-id') === id || el.dataset.rowId === id)!
/** The box on row `id`'s item. */
const box = async (id: string) => (await item(id)).querySelector<HTMLElement>('.parasol-check-mark')
/** What a screen reader reads as the checkbox: the settable value around the box, or the box itself. */
const named = async (id: string) => (await item(id)).querySelector<HTMLElement>('[role="checkbox"]:not([aria-hidden="true"])')
async function click(el: Element) {
	await fireEvent(el, new MouseEvent('pointerdown', { button: 0, bubbles: true, cancelable: true }))
	await fireEvent(window, new MouseEvent('pointerup', { button: 0, bubbles: true }))
}

describe('a checkbox on a card or list row', () => {
	for (const kind of KINDS) {
		it(`${kind}: draws a box for every row, ticked or empty`, async () => {
			show(kind)
			for (const [id, checked] of [['a', 'true'], ['b', 'false'], ['c', 'false']] as const) {
				expect(await box(id), `${id}`).toBeTruthy()
				expect(await box(id)).toHaveAttribute('aria-checked', checked)
				expect((await item(id)).querySelector('.dv-checked')).toBeNull()
			}
		})

		it(`${kind}: a click on an empty box ticks it, and the row stays closed`, async () => {
			const source = show(kind)
			const value = (await named('b'))!
			expect(value).toHaveAttribute('aria-checked', 'false')
			expect(value).toHaveAccessibleName('Done')
			expect(value).not.toHaveAttribute('aria-disabled')
			await click(value)
			expect(source.cell('b', 'done').value).toBe(true)
			expect(screen.queryByTestId('item-page')).toBeNull()
		})

		it(`${kind}: in a read-only view the box only shows, and takes no focus`, async () => {
			show(kind, true)
			for (const [id, checked] of [['a', 'true'], ['c', 'false']] as const) {
				const value = (await named(id))!
				expect(value).toHaveClass('parasol-check-mark')
				expect(value).toHaveAttribute('aria-checked', checked)
				expect(value).toHaveAttribute('aria-disabled', 'true')
				expect(value).not.toHaveAttribute('tabindex')
				expect((await item(id)).querySelectorAll('[data-set-field]')).toHaveLength(0)
			}
		})
	}
})
