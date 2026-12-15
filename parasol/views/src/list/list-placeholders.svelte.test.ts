// ListRows.empty and .placeholders: a list row shows a placeholder for an empty property it can
// set (its icon, its name, or its own words), a click on which opens that property's editor for
// that row. A list that doesn't ask for them leaves empty properties out, as before.
import '@testing-library/jest-dom/vitest'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/svelte'
import ViewHost from '../ViewHost.svelte'
import { MemorySource } from '../sources/memory.svelte'
import { listPlaceholder, makeView, type Field, type ListRows } from '../core'
import { loadAll } from '../load-all'

beforeAll(loadAll)
afterEach(cleanup)

const FIELDS: Field[] = [
	{ id: 'name', name: 'Name', type: 'text', primary: true },
	{ id: 'due', name: 'Due', type: 'date', icon: 'lucide:calendar' },
	{ id: 'owner', name: 'Owner', type: 'text', plain: true },
	{ id: 'done', name: 'Done', type: 'checkbox' },
	{ id: 'made', name: 'Made', type: 'date', readOnly: true },
]
const ROWS = [
	{ id: 'a', values: { name: 'Alpha', due: '2026-12-15', owner: 'Ana', done: false } },
	{ id: 'b', values: { name: 'Beta', done: false } },
]
const src = () => new MemorySource(structuredClone(FIELDS), structuredClone(ROWS))
const show = (list: ListRows) => {
	const s = src()
	render(ViewHost, { source: s, view: makeView(s.fields, { kind: 'list', list }) })
	return s
}
const row = async (id: string) => (await screen.findAllByTestId('list-item')).find((r) => r.dataset.rowId === id)!

describe('list placeholders', () => {
	it('leaves empty properties out when the list asks for none', async () => {
		show({})
		expect(within(await row('b')).queryAllByTestId('list-placeholder')).toHaveLength(0)
	})

	it('shows the name of each empty property it can set, and none on a row that has the values', async () => {
		show({ empty: 'name' })
		const b = await row('b')
		const phs = within(b).getAllByTestId('list-placeholder')
		// Not the checkbox (unticked is a value) or the read-only date.
		expect(phs.map((p) => p.dataset.field)).toEqual(['due', 'owner'])
		expect(phs[0]).toHaveTextContent('Due')
		expect(within(await row('a')).queryAllByTestId('list-placeholder')).toHaveLength(0)
	})

	it("uses a property's own words, and hides one the list says to", async () => {
		show({ empty: 'icon-name', placeholders: { due: { show: 'icon-text', text: 'No due date' }, owner: { show: 'hide' } } })
		const phs = within(await row('b')).getAllByTestId('list-placeholder')
		expect(phs).toHaveLength(1)
		expect(phs[0]).toHaveTextContent('No due date')
		// The icon, then the words.
		expect(phs[0].dataset.look).toBe('icon-text')
		expect(phs[0]).toHaveAccessibleName('No due date: set Due')
	})

	it('an icon-only placeholder is named for its property', async () => {
		show({ placeholders: { owner: { show: 'icon' } } })
		const [ph] = within(await row('b')).getAllByTestId('list-placeholder')
		expect(ph).toHaveTextContent('')
		expect(ph.dataset.look).toBe('icon')
		expect(ph).toHaveAccessibleName('Set Owner')
	})

	it("a click opens the property's editor for that row, and what's typed is the row's value", async () => {
		const s = show({ empty: 'name' })
		const owner = within(await row('b')).getAllByTestId('list-placeholder').find((p) => p.dataset.field === 'owner')!
		await fireEvent.click(owner)
		const editor = await screen.findByTestId('bulk-editor')
		// One row, from its own placeholder: no "Sets Owner in this row" note.
		expect(editor.querySelector('.dv-bulk-note')).toBeNull()
		const input = within(editor).getByRole('textbox')
		await fireEvent.input(input, { target: { value: 'Tom' } })
		await fireEvent.keyDown(input, { key: 'Enter' })
		expect(s.cell('b', 'owner').value).toBe('Tom')
		expect(within(await row('b')).queryAllByTestId('list-placeholder').map((p) => p.dataset.field)).toEqual(['due'])
	})

	it('listPlaceholder: the own placeholder over the list one, the name when there are no words', () => {
		const view = makeView(FIELDS, { kind: 'list', list: { empty: 'icon', placeholders: { owner: { show: 'text' } } } })
		const [, due, owner, done, made] = FIELDS
		expect(listPlaceholder(view, due)).toEqual({ icon: true, text: '' })
		expect(listPlaceholder(view, owner)).toEqual({ icon: false, text: 'Owner' })
		expect(listPlaceholder(view, done)).toBeNull()
		expect(listPlaceholder(view, made)).toBeNull()
		expect(listPlaceholder(view, FIELDS[0])).toBeNull()
	})
})
