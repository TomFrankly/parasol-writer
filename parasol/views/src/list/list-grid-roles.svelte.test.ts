// A grouped list is still a well-formed grid: each group's heading is a row with a cell, and the
// group itself is only layout, so every child the grid owns is a row or a rowgroup (axe
// aria-required-children).
import '@testing-library/jest-dom/vitest'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/svelte'
import ViewHost from '../ViewHost.svelte'
import { MemorySource } from '../sources/memory.svelte'
import { makeView, type Field } from '../core'
import { loadAll } from '../load-all'

beforeAll(loadAll)
afterEach(cleanup)

const opt = (id: string, label: string) => ({ id, label, hue: 'gray' as const })
const FIELDS: Field[] = [
	{ id: 'name', name: 'Name', type: 'text', primary: true },
	{ id: 'stage', name: 'Stage', type: 'choice', options: [opt('todo', 'To do'), opt('done', 'Done')] },
]
const ROWS = [
	{ id: 'a', values: { name: 'Alpha', stage: 'todo' } },
	{ id: 'b', values: { name: 'Beta', stage: 'done' } },
]

/** The grid's owned children: its descendants, looking through elements with no role of their own. */
function owned(el: Element): Element[] {
	return [...el.children].flatMap((c) => {
		const role = c.getAttribute('role')
		if (c.getAttribute('aria-hidden') === 'true') return []
		if (!role || role === 'presentation' || role === 'none') return owned(c)
		return [c]
	})
}

describe('grouped list grid roles', () => {
	it('owns only rows and rowgroups, and each group heading is a row with a cell', async () => {
		const s = new MemorySource(structuredClone(FIELDS), structuredClone(ROWS))
		render(ViewHost, { source: s, view: { ...makeView(s.fields, { kind: 'list' }), group: { field: 'stage', collapsed: [] } } })
		const grid = await screen.findByRole('grid', { name: 'List' })
		await screen.findAllByTestId('list-group')
		const roles = owned(grid).map((c) => c.getAttribute('role'))
		expect(roles.length).toBeGreaterThan(0)
		expect(roles.every((r) => r === 'row' || r === 'rowgroup')).toBe(true)
		for (const head of grid.querySelectorAll('.dv-ghead')) {
			expect(head).toHaveAttribute('role', 'row')
			expect(head.firstElementChild).toHaveAttribute('role', 'gridcell')
		}
	})
})

describe('a grouped list with no rows to show', () => {
	it('says why, as the table does', async () => {
		const s = new MemorySource(structuredClone(FIELDS), structuredClone(ROWS))
		const view = { ...makeView(s.fields, { kind: 'list' }), group: { field: 'stage', collapsed: [] as string[] }, search: 'zzz' }
		render(ViewHost, { source: s, view })
		await screen.findByRole('grid', { name: 'List' })
		expect(await screen.findByTestId('no-matches')).toHaveTextContent('No results for “zzz”')
	})
})
