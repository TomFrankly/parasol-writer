// ListRows.inline: a list row is one line, its properties at the end of the title's line. A list
// that doesn't ask for it draws as before. And ViewHost's filterBar={false} leaves the filter
// chips out while the view still has its rules.
import '@testing-library/jest-dom/vitest'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/svelte'
import ViewHost from '../ViewHost.svelte'
import { MemorySource } from '../sources/memory.svelte'
import { makeView, type Field } from '../core'
import { loadAll } from '../load-all'

beforeAll(loadAll)
afterEach(cleanup)

const FIELDS: Field[] = [
	{ id: 'name', name: 'Name', type: 'text', primary: true },
	{ id: 'owner', name: 'Owner', type: 'text', plain: true },
	{ id: 'done', name: 'Done', type: 'checkbox' },
]
const ROWS = [
	{ id: 'a', values: { name: 'Alpha', owner: 'Ana', done: false } },
	{ id: 'b', values: { name: 'Beta', owner: 'Tom', done: true } },
]
const src = () => new MemorySource(structuredClone(FIELDS), structuredClone(ROWS))

describe('inline list rows', () => {
	it('draws the properties at the end of the title line', async () => {
		const s = src()
		render(ViewHost, { source: s, view: makeView(s.fields, { kind: 'list', list: { inline: true } }) })
		const rows = await screen.findAllByTestId('list-item')
		expect(rows).toHaveLength(2)
		for (const row of rows) expect(row).toHaveClass('inline')
		const trail = rows[0].querySelector('.dv-inline')
		expect(trail).not.toBeNull()
		expect(within(trail as HTMLElement).getByText('Ana')).toBeInTheDocument()
	})

	it('leaves a list that does not ask for it alone', async () => {
		const s = src()
		render(ViewHost, { source: s, view: makeView(s.fields, { kind: 'list' }) })
		const rows = await screen.findAllByTestId('list-item')
		expect(rows[0]).not.toHaveClass('inline')
		expect(rows[0].querySelector('.dv-inline')).toBeNull()
	})
})

describe('ViewHost filterBar', () => {
	const filtered = (s: MemorySource) => makeView(s.fields, { kind: 'list', filters: [{ id: 'open', field: 'done', op: 'unchecked' }] })

	it('shows the filter chips from the Filter button by default, shut when the view opens', async () => {
		const s = src()
		render(ViewHost, { source: s, view: filtered(s) })
		expect(await screen.findAllByTestId('list-item')).toHaveLength(1)
		expect(screen.queryByTestId('filter-chips')).toBeNull()
		await fireEvent.click(screen.getByTestId('panel-filter'))
		expect(screen.getByTestId('filter-chips')).toBeInTheDocument()
	})

	it('leaves them out when off; the rules still filter', async () => {
		const s = src()
		render(ViewHost, { source: s, view: filtered(s), filterBar: false })
		expect(await screen.findAllByTestId('list-item')).toHaveLength(1)
		expect(screen.queryByTestId('filter-chips')).toBeNull()
	})
})
