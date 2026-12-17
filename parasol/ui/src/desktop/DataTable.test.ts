/** DataTable's `density` (row heights shared with the data views) and `header` (more in a column's header). */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render } from '@testing-library/svelte'
import { createRawSnippet } from 'svelte'
import DataTable from './DataTable.svelte'
import { ROW_HEIGHTS, rowHeightPx, type TableColumn } from './dataTable'

afterEach(() => {
	cleanup()
	vi.unstubAllGlobals()
})

type Row = { id: string; name: string; opens: number }
const rows: Row[] = [
	{ id: 'a', name: 'Alpha', opens: 3 },
	{ id: 'b', name: 'Beta', opens: 9 },
]
const columns: TableColumn<Row>[] = [
	{ key: 'name', label: 'Name', compare: (a, b) => a.name.localeCompare(b.name) },
	{ key: 'opens', label: 'Opens', align: 'end' },
]
const table = () => document.querySelector<HTMLElement>('.parasol-table')!

describe('DataTable density', () => {
	it('names the same heights as a data view’s Row height', () => {
		expect(ROW_HEIGHTS.map((h) => [h.value, h.px])).toEqual([['compact', 34], ['normal', 40], ['roomy', 48]])
		expect(rowHeightPx('roomy')).toBe(48)
		expect(rowHeightPx('tall' as never)).toBe(34)
	})

	it('sets the row height from `density`, and leaves the token alone without it', () => {
		vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
		render(DataTable<Row>, { columns, rows, key: (r: Row) => r.id, density: 'roomy' })
		expect(table().style.getPropertyValue('--parasol-row-h')).toBe('48px')
		expect(table().dataset.density).toBe('roomy')
		cleanup()
		render(DataTable<Row>, { columns, rows, key: (r: Row) => r.id })
		expect(table().style.getPropertyValue('--parasol-row-h')).toBe('')
	})
})

describe('DataTable header', () => {
	it('adds a control to a column’s header, outside its sort button, and keeps its keys from the grid', async () => {
		vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
		const onopen = vi.fn()
		const header = createRawSnippet((column: () => TableColumn<Row>) => ({
			render: () => (column().key === 'opens' ? '<button type="button" aria-label="About opens">i</button>' : '<span></span>'),
		}))
		render(DataTable<Row>, { columns, rows, key: (r: Row) => r.id, header, selected: 'a', onopen })
		const tip = document.querySelector<HTMLButtonElement>('[aria-label="About opens"]')!
		expect(tip.closest('.parasol-table-th-more')).not.toBeNull()
		expect(tip.closest('button.parasol-table-sort')).toBeNull()
		expect(tip.closest('[role="columnheader"]')!.textContent).toContain('Opens')
		await fireEvent.keyDown(tip, { key: 'Enter' })
		expect(onopen).not.toHaveBeenCalled()
		await fireEvent.keyDown(table(), { key: 'Enter' })
		expect(onopen).toHaveBeenCalledWith(rows[0])
	})
})
