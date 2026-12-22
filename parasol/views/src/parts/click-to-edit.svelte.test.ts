// A click on a property's value in a list row or on a board card edits it there (ViewHost's
// `clickToEdit`): its editor opens over the value, a checkbox ticks or clears itself, and the
// title still opens the row. Values that can't be set (read-only, calculated, a formula's result,
// a read-only view) stay part of the item, as do all values with `clickToEdit` off.
import '@testing-library/jest-dom/vitest'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/svelte'
import ViewHost from '../ViewHost.svelte'
import { MemorySource } from '../sources/memory.svelte'
import { groupBy, makeView, type Field, type ViewKind } from '../core'
import { loadAll } from '../load-all'

beforeAll(loadAll)
afterEach(cleanup)

const FIELDS: Field[] = [
	{ id: 'name', name: 'Name', type: 'text', primary: true },
	{ id: 'owner', name: 'Owner', type: 'text', plain: true },
	{ id: 'done', name: 'Done', type: 'checkbox' },
	{ id: 'made', name: 'Made', type: 'date', readOnly: true },
	{ id: 'sum', name: 'Sum', type: 'number', formula: '1 + 1' },
	{ id: 'stage', name: 'Stage', type: 'choice', options: [{ id: 'todo', label: 'To do' }, { id: 'live', label: 'Live' }] },
]
const ROWS = [{ id: 'a', values: { name: 'Alpha', owner: 'Ana', done: true, made: '2026-12-01', sum: 2, stage: 'todo' } }]

function show(kind: ViewKind, props: Record<string, unknown> = {}, edit = true) {
	const source = new MemorySource(structuredClone(FIELDS), structuredClone(ROWS))
	if (!edit) source.can.edit = false
	const view = makeView(source.fields, { kind })
	if (kind === 'board') groupBy(view, source.fields.find((f) => f.id === 'stage')!)
	const opened: string[] = []
	render(ViewHost, { source, view, onopen: (id: string) => opened.push(id), ...props })
	return { source, opened }
}
const item = async () => (await screen.findAllByTestId(/^(list-item|card)$/))[0]
const value = async (field: string) => (await item()).querySelector<HTMLElement>(`.dv-field[data-field="${field}"]`)!
/** A plain click as the item layouts take it: a press, let go where it was (jsdom has no PointerEvent, so a mouse event stands in). */
async function click(el: Element) {
	await fireEvent(el, new MouseEvent('pointerdown', { button: 0, bubbles: true, cancelable: true }))
	await fireEvent(window, new MouseEvent('pointerup', { button: 0, bubbles: true }))
}

describe('click a value to edit it', () => {
	for (const kind of ['list', 'board'] as const) {
		it(`${kind}: a value opens its editor over it, and the row stays closed`, async () => {
			const { source, opened } = show(kind)
			const owner = await value('owner')
			expect(owner).toHaveAttribute('role', 'button')
			expect(owner).toHaveAccessibleName('Owner: Ana')
			await click(owner)
			const editor = await screen.findByTestId('bulk-editor')
			const input = within(editor).getByRole('textbox')
			await fireEvent.input(input, { target: { value: 'Tom' } })
			await fireEvent.keyDown(input, { key: 'Enter' })
			expect(source.cell('a', 'owner').value).toBe('Tom')
			expect(opened).toEqual([])
		})

		it(`${kind}: a checkbox clears itself, as a table's does`, async () => {
			const { source } = show(kind)
			const done = await value('done')
			expect(done).toHaveAttribute('role', 'checkbox')
			expect(done).toHaveAttribute('aria-checked', 'true')
			await click(done)
			expect(source.cell('a', 'done').value).not.toBe(true)
			expect(screen.queryByTestId('bulk-editor')).toBeNull()
		})

		it(`${kind}: the title, and values that can't be set, open the row`, async () => {
			const { opened } = show(kind)
			for (const f of ['made', 'sum']) expect(await value(f)).not.toHaveAttribute('data-set-field')
			await click(await value('made'))
			expect(opened).toEqual(['a'])
			expect(screen.queryByTestId('bulk-editor')).toBeNull()
		})
	}

	it('clickToEdit off: a value opens the row like the rest of the item', async () => {
		const { opened } = show('list', { clickToEdit: false })
		const owner = await value('owner')
		expect(owner).not.toHaveAttribute('data-set-field')
		expect(owner).not.toHaveAttribute('role')
		await click(owner)
		expect(opened).toEqual(['a'])
	})

	it('a source that can’t edit, or a read-only view, has no values to click', async () => {
		show('board', {}, false)
		expect((await item()).querySelectorAll('[data-set-field]')).toHaveLength(0)
		cleanup()
		show('list', { readOnly: true })
		expect((await item()).querySelectorAll('[data-set-field]')).toHaveLength(0)
	})
})
