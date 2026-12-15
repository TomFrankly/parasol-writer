// A table and a list over a server-paged source: the rows near the screen are fetched as
// the view scrolls, rows not fetched yet draw as grey bars, and what needs every row (grouping,
// calculations, the card layouts, a CSV, hiding rows) is off, saying why.
import '@testing-library/jest-dom/vitest'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/svelte'
import { flushSync } from 'svelte'
import ViewHost from './ViewHost.svelte'
import { MemorySource } from './sources/memory.svelte'
import { PagedSource } from './sources/paged.svelte'
import { answerPage, makeView, type Field, type PageRequest, type PagedSupports, type ViewKind } from './core'
import { loadAll } from './load-all'

beforeAll(loadAll)
afterEach(cleanup)
vi.setConfig({ testTimeout: 20_000 })

const FIELDS: Field[] = [
	{ id: 'url', name: 'URL', type: 'text', primary: true },
	{ id: 'hits', name: 'Pages', type: 'number' },
]
const data = new MemorySource(
	structuredClone(FIELDS),
	Array.from({ length: 1000 }, (_, i) => ({ id: `l${i}`, values: { url: `https://example.com/${i}`, hits: i % 9 } })),
	{ raw: true },
)
const settle = async () => {
	for (let i = 0; i < 10; i++) await Promise.resolve()
	flushSync()
}

function show(kind: ViewKind = 'table', supports?: PagedSupports) {
	const log: PageRequest[] = []
	const source = new PagedSource(structuredClone(FIELDS), (req) => (log.push(req), Promise.resolve(answerPage(data, req))), { pageSize: 50, supports })
	const view = $state(makeView(source.fields, { kind }))
	// The app asks for Export: the view still leaves it out over a paged source.
	render(ViewHost, { source, view, exportCSV: true })
	return { source, view, log }
}

describe('a table over a paged source', () => {
	it('asks for the rows near the screen, draws them, and the rest as they scroll into view', async () => {
		const { source, log } = show()
		await settle()
		await settle()
		expect(source.total).toBe(1000)
		const table = screen.getByTestId('table')
		// New rows draw as text first, then full a batch a frame (Table's light rows).
		expect(table.querySelector('[data-row-id] [data-field="url"]')).toHaveTextContent('https://example.com/0')
		await vi.waitFor(() => expect(within(table).getAllByTestId('cell')[0]).toHaveTextContent('https://example.com/0'))
		// Only the window's pages were asked for, not the thousand rows.
		expect(log.every((r) => r.offset < 200)).toBe(true)
		// Scrolled far down, the rows there draw as bars until their page comes.
		const scroller = table.querySelector<HTMLElement>('.dv-scroll')!
		scroller.scrollTop = 20_000
		scroller.dispatchEvent(new Event('scroll'))
		flushSync()
		expect(screen.getAllByTestId('pending-row').length).toBeGreaterThan(0)
		await settle()
		await settle()
		expect(screen.queryAllByTestId('pending-row')).toHaveLength(0)
		expect(log.some((r) => r.offset >= 500)).toBe(true)
	})

	it('turns off what needs every row, saying why', async () => {
		const { view } = show()
		await settle()
		// Group is in Settings: its row stays, off, and doesn't open.
		await fireEvent.click(screen.getByTestId('settings-toggle'))
		const group = screen.getByTestId('settings-group')
		expect(group).toHaveAttribute('aria-disabled', 'true')
		expect(group).toHaveTextContent('Off')
		await fireEvent.click(group)
		expect(screen.queryByTestId('settings-back')).toBeNull()
		expect(view.group).toBe(null)
		await fireEvent.click(screen.getByTestId('settings-close'))
		// No calculations row under the rows.
		expect(screen.queryByTestId('summary-url')).toBeNull()
		// Export is never offered on a paged source, so a ⋯ with only Export isn't drawn.
		expect(screen.queryByTestId('view-more')).toBeNull()
	})

	it('hides the search when the server doesn’t search, and keeps it when it does', async () => {
		show('table', { search: false })
		await settle()
		expect(screen.queryByTestId('search-button')).toBeNull()
		cleanup()
		show('table')
		await settle()
		expect(screen.getByTestId('search-button')).toBeInTheDocument()
	})

	it('sends a sort picked from a column’s menu to the server', async () => {
		const { view, log, source } = show()
		await settle()
		view.sorts = [{ field: 'hits', dir: 'desc' }]
		await settle()
		await settle()
		expect(log.at(-1)?.sorts).toEqual([{ field: 'hits', dir: 'desc' }])
		expect(source.cell(source.rows[0], 'hits').value).toBe(8)
	})
})

describe('a list over a paged source', () => {
	it('draws the fetched rows and asks for more as it scrolls', async () => {
		const { log } = show('list')
		await settle()
		await settle()
		const list = screen.getByTestId('list')
		expect(within(list).getAllByTestId('list-item')[0]).toHaveTextContent('https://example.com/0')
		list.scrollTop = 30_000
		await fireEvent.scroll(list)
		await settle()
		await settle()
		expect(log.some((r) => r.offset >= 500)).toBe(true)
	})
})
