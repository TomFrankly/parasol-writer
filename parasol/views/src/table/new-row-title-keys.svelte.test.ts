// The keys in a title, the same in a table's title cell as on a card or list row: Enter keeps it;
// Esc on a row New just made keeps what was typed (it has nothing to go back to) and, with nothing
// typed, drops the row; Esc on any other row drops only the edit.
import '@testing-library/jest-dom/vitest'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/svelte'
import { flushSync, tick } from 'svelte'
import ViewHost from '../ViewHost.svelte'
import { MemorySource } from '../sources/memory.svelte'
import { makeView, type Field } from '../core'
import { loadAll } from '../load-all'
import { ViewModel } from '../view-model.svelte'
import CellEditor from '../parts/CellEditor.svelte'

beforeAll(loadAll)
afterEach(cleanup)

const opt = (id: string, label: string) => ({ id, label, hue: 'gray' as const })
const FIELDS: Field[] = [
	{ id: 'name', name: 'Name', type: 'text', primary: true },
	{ id: 'stage', name: 'Stage', type: 'choice', options: [opt('todo', 'To do'), opt('done', 'Done')] },
]
const ROWS = [{ id: 'a', values: { name: 'Alpha', stage: 'todo' } }]

async function table(kind: 'table' | 'list' = 'table') {
	const s = new MemorySource(structuredClone(FIELDS), structuredClone(ROWS))
	const view = $state(makeView(s.fields, { kind }))
	render(ViewHost, { source: s, view })
	return s
}
/** The open title editor: the table's cell editor field, or an item's title field. */
const field = async () => (await screen.findAllByRole('textbox')).at(-1) as HTMLInputElement | HTMLTextAreaElement

describe('title keys', () => {
	it('Esc in a new table row keeps what was typed', async () => {
		const s = await table()
		await fireEvent.click(screen.getByTestId('new-row'))
		await tick()
		const f = await field()
		await fireEvent.input(f, { target: { value: 'Typed' } })
		await fireEvent.keyDown(f, { key: 'Escape' })
		flushSync()
		expect(s.rows).toHaveLength(2)
		expect(s.cell(s.rows[1], 'name').value).toBe('Typed')
	})

	it('Esc in a new table row with nothing typed drops the row', async () => {
		const s = await table()
		await fireEvent.click(screen.getByTestId('new-row'))
		await tick()
		await fireEvent.keyDown(await field(), { key: 'Escape' })
		flushSync()
		expect(s.rows).toEqual(['a'])
	})

	it('Esc on an existing row drops the edit', () => {
		const s = new MemorySource(structuredClone(FIELDS), structuredClone(ROWS))
		const vm = new ViewModel(s, makeView(s.fields, { kind: 'table' }))
		vm.sel.edit({ row: 'a', field: 'name' })
		vm.cancelEdit('Changed')
		expect(s.cell('a', 'name').value).toBe('Alpha')
		expect(s.rows).toEqual(['a'])
	})

	it('Enter in a title cell keeps it, even where values wrap; Shift+Enter starts a new row', async () => {
		for (const wrap of [false, true]) {
			const kept: [string, string | null][] = []
			const r = render(CellEditor, { field: FIELDS[0], value: 'Alpha', title: true, wrap, oncommit: (t: string, m: string | null) => kept.push([t, m]), oncancel: () => {} })
			const f = r.getByRole('textbox') as HTMLInputElement
			await fireEvent.input(f, { target: { value: 'Kept' } })
			await fireEvent.keyDown(f, { key: 'Enter' })
			expect(kept).toEqual([['Kept', 'down']])
			r.unmount()
			const r2 = render(CellEditor, { field: FIELDS[0], value: 'Alpha', title: true, wrap, oncommit: (t: string, m: string | null) => kept.push([t, m]), oncancel: () => {} })
			await fireEvent.keyDown(r2.getByRole('textbox'), { key: 'Enter', shiftKey: true })
			expect(kept.at(-1)).toEqual(['Alpha', 'new'])
			r2.unmount()
			kept.length = 0
		}
	})

	it('a list row follows the same rule', async () => {
		const s = await table('list')
		await fireEvent.click(screen.getByTestId('list-new'))
		await tick()
		const input = within(screen.getAllByTestId('list-item').at(-1)!).getByTestId('title-input')
		await fireEvent.input(input, { target: { value: 'Typed' } })
		await fireEvent.keyDown(input, { key: 'Escape' })
		flushSync()
		expect(s.rows).toHaveLength(2)
		expect(s.cell(s.rows[1], 'name').value).toBe('Typed')
	})
})
