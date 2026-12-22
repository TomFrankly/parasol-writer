// ViewHost's loading state: each layout draws a skeleton of itself while the rows are on
// their way (design rule 12), and a load that runs long says so in a passing line, not a lasting banner.
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/svelte'
import { flushSync } from 'svelte'
import ViewHost from './ViewHost.svelte'
import { MemorySource } from './sources/memory.svelte'
import { groupBy, makeView, type ViewConfig, type ViewKind } from './core'
import { FIELDS, sampleRows } from './sample/features'
import { FIELDS as BENCH, makeRows } from './bench/fixture'
import { loadAll } from './load-all'
import { layoutOf } from './layouts'
import { pageEditor } from './page/page-editor'
import { hostDialogs, rowPages } from './host-later'

// The layouts, the page's editor and the rich text field load on first use; these tests draw them at once.
beforeAll(loadAll)

afterEach(() => {
	cleanup()
	vi.useRealTimers()
})

const viewOf = (kind: ViewKind, patch: Partial<ViewConfig> = {}) => {
	// Reactive, as an app's view is (the toolbar binds to it).
	const v = $state(makeView(FIELDS, { kind, ...patch }))
	if (kind === 'board') groupBy(v, FIELDS.find((f) => f.id === 'status') ?? null)
	return v
}

describe('ViewHost loading', () => {
	for (const kind of ['table', 'list', 'gallery', 'board', 'calendar'] as const) {
		it(`draws the ${kind}'s own skeleton while a source has no rows yet`, () => {
			render(ViewHost, { source: new MemorySource(FIELDS, []), view: viewOf(kind), loading: true })
			const sk = screen.getByTestId('view-skeleton')
			expect(sk.dataset.kind).toBe(kind)
			expect(sk).toHaveAttribute('aria-hidden', 'true')
			expect(sk.closest('[aria-busy="true"]')).not.toBeNull()
			expect(screen.queryByTestId(kind)).toBeNull()
			expect(screen.queryByText('Add row')).toBeNull()
		})
	}

	it("puts the table's real column names over its skeleton rows", () => {
		render(ViewHost, { source: new MemorySource(FIELDS, []), view: viewOf('table'), loading: true })
		const sk = screen.getByTestId('view-skeleton')
		expect(sk.textContent).toContain(FIELDS.find((f) => f.primary)!.name)
		expect(sk.querySelectorAll('[data-testid="skeleton-row"]').length).toBeGreaterThan(5)
	})

	it("draws the board's real columns", () => {
		render(ViewHost, { source: new MemorySource(FIELDS, []), view: viewOf('board'), loading: true })
		const status = FIELDS.find((f) => f.id === 'status')!
		const columns = screen.getAllByTestId('skeleton-column')
		expect(columns.length).toBe(status.options!.length)
		expect(columns[0].textContent).toContain(status.options![0].label)
	})

	it('keeps the rows it has on a reload', () => {
		render(ViewHost, { source: new MemorySource(FIELDS, sampleRows()), view: viewOf('list'), loading: true })
		expect(screen.queryByTestId('view-skeleton')).toBeNull()
		expect(screen.getByTestId('list').closest('[aria-busy="true"]')).not.toBeNull()
	})

	it('says it is taking longer than usual after slowAfter, and the line goes with the load', async () => {
		vi.useFakeTimers()
		const props = $state({ source: new MemorySource(FIELDS, []), view: viewOf('table'), loading: true, slowAfter: 3000 })
		render(ViewHost, props)
		expect(screen.getByTestId('view-slow')).toHaveAttribute('role', 'status')
		expect(screen.queryByTestId('view-slow-line')).toBeNull()
		vi.advanceTimersByTime(3100)
		flushSync()
		expect(screen.getByTestId('view-slow-line').textContent).toMatch(/taking longer than usual/i)
		props.loading = false
		flushSync()
		expect(screen.queryByTestId('view-slow')).toBeNull()
		expect(screen.queryByTestId('view-skeleton')).toBeNull()
	})

	it('keeps the spinner timing rules: drawn only after 300ms, then held at least 500ms', async () => {
		vi.useFakeTimers()
		const props = $state({ source: new MemorySource(FIELDS, []), view: viewOf('list'), loading: true })
		render(ViewHost, props)
		const sk = screen.getByTestId('view-skeleton')
		expect(sk).not.toHaveAttribute('data-shown')
		vi.advanceTimersByTime(300)
		flushSync()
		expect(sk).toHaveAttribute('data-shown')
		vi.advanceTimersByTime(100)
		props.source.data = sampleRows()
		props.loading = false
		flushSync()
		// The rows came 100ms after the skeleton showed: it stays the rest of its 500ms.
		expect(screen.getByTestId('view-skeleton')).toBeInTheDocument()
		vi.advanceTimersByTime(400)
		flushSync()
		expect(screen.queryByTestId('view-skeleton')).toBeNull()
		expect(screen.getByTestId('list')).toBeInTheDocument()
	})

	// The rows take the skeleton's place, so a list can let them in after a short hold.
	it('holds the skeleton only `skeletonHold` ms once the rows are in', () => {
		vi.useFakeTimers()
		const props = $state({ source: new MemorySource(FIELDS, []), view: viewOf('list'), loading: true, skeletonHold: 150 })
		render(ViewHost, props)
		vi.advanceTimersByTime(310)
		props.source.data = sampleRows()
		props.loading = false
		flushSync()
		expect(screen.getByTestId('view-skeleton')).toBeInTheDocument()
		vi.advanceTimersByTime(140)
		flushSync()
		expect(screen.queryByTestId('view-skeleton')).toBeNull()
		expect(screen.getByTestId('list')).toBeInTheDocument()
	})

	it('a quick load never draws the skeleton', () => {
		vi.useFakeTimers()
		const props = $state({ source: new MemorySource(FIELDS, []), view: viewOf('list'), loading: true })
		render(ViewHost, props)
		vi.advanceTimersByTime(200)
		flushSync()
		expect(screen.getByTestId('view-skeleton')).not.toHaveAttribute('data-shown')
		props.loading = false
		flushSync()
		expect(screen.queryByTestId('view-skeleton')).toBeNull()
	})

	it('shows the slow line at once when the app says so', () => {
		render(ViewHost, { source: new MemorySource(FIELDS, []), view: viewOf('gallery'), loading: true, slow: true })
		expect(screen.getByTestId('view-slow-line')).toBeInTheDocument()
	})

	it('draws nothing of the kind when not loading', () => {
		render(ViewHost, { source: new MemorySource(FIELDS, []), view: viewOf('table') })
		expect(screen.queryByTestId('view-skeleton')).toBeNull()
		expect(screen.queryByTestId('view-slow')).toBeNull()
	})
	describe('rows in parts (DataSource loading)', () => {
		const filling = (n: number, total: number | null) => {
			const all = sampleRows()
			const source = new MemorySource(FIELDS)
			source.loading = true
			source.total = total
			source.put(all.slice(0, n))
			return { source, all }
		}

		it('draws the rows in, a stand-in for each still to come, and counts the whole load', () => {
			const { source } = filling(3, 10)
			render(ViewHost, { source, view: viewOf('table') })
			expect(screen.queryByTestId('view-skeleton')).toBeNull()
			expect(document.querySelectorAll('[data-row-id]:not([data-testid="pending-row"])').length).toBeGreaterThanOrEqual(3)
			expect(screen.getAllByTestId('pending-row').length).toBe(7)
			expect(screen.getByRole('grid').getAttribute('aria-rowcount')).toBe('11')
			expect(screen.getByTestId('view-progress').textContent).toBe('3 of 10 rows loaded')
		})

		it("says how many are in when the total isn't known", () => {
			const { source } = filling(3, null)
			render(ViewHost, { source, view: viewOf('list') })
			expect(screen.queryAllByTestId('pending-row').length).toBe(0)
			expect(screen.getByTestId('view-progress').textContent).toBe('3 rows loaded so far')
		})

		it('takes each part in, and the stand-ins and the line go once the last is', () => {
			const { source, all } = filling(3, sampleRows().length)
			render(ViewHost, { source, view: viewOf('table') })
			source.put(all.slice(3))
			flushSync()
			expect(screen.queryAllByTestId('pending-row').length).toBe(0)
			source.loading = false
			flushSync()
			expect(screen.queryByTestId('view-progress')).toBeNull()
			expect(screen.getByRole('grid').getAttribute('aria-rowcount')).toBe(String(all.length + 1))
		})

		it('shows a skeleton until the first part, as any load, and is busy only until then', () => {
			const source = new MemorySource(FIELDS)
			source.loading = true
			source.total = 10
			const { container } = render(ViewHost, { source, view: viewOf('table') })
			expect(screen.getByTestId('view-skeleton')).toBeTruthy()
			expect(container.querySelector('.dv-layout')?.getAttribute('aria-busy')).toBe('true')
			source.put(sampleRows().slice(0, 3))
			flushSync()
			// The rows in can be read while the rest come.
			expect(container.querySelector('.dv-layout')?.hasAttribute('aria-busy')).toBe(false)
			expect(screen.getByTestId('view-progress').textContent).toBe('3 of 10 rows loaded')
		})

		it('says once, politely, when the last part is in', () => {
			const { source, all } = filling(3, sampleRows().length)
			render(ViewHost, { source, view: viewOf('table') })
			const note = screen.getByTestId('view-loaded-note')
			expect(note.getAttribute('role')).toBe('status')
			expect(note.textContent).toBe('')
			source.put(all.slice(3))
			source.loading = false
			flushSync()
			expect(note.textContent).toBe(`${all.length} rows loaded`)
		})

		it("fetches the code it only wants later (the peek's list, the page's editor) once the rows are in, not while they come", async () => {
			const list = vi.spyOn(layoutOf('list'), 'preload')
			const editor = vi.spyOn(pageEditor, 'load')
			try {
				// As an app does: the view drawn first, then the load started.
				const source = new MemorySource(FIELDS)
				const all = sampleRows()
				render(ViewHost, { source, view: viewOf('table', { sidePeek: { show: 'list' } }) })
				flushSync()
				source.loading = true
				source.total = all.length
				source.put(all.slice(0, 3))
				flushSync()
				source.put(all.slice(3))
				flushSync()
				// Past when an idle preload would have run: still nothing while the rows come.
				await new Promise((done) => setTimeout(done, 500))
				flushSync()
				expect(list).not.toHaveBeenCalled()
				expect(editor).not.toHaveBeenCalled()
				source.loading = false
				flushSync()
				expect(list).toHaveBeenCalled()
				// The editor goes with the rest of what's wanted later, once the browser is idle.
				await vi.waitFor(() => expect(editor).toHaveBeenCalled())
			} finally {
				list.mockRestore()
				editor.mockRestore()
			}
		})

		it('preloads its later parts while idle with no rows at all, as with some', async () => {
			const menus = vi.spyOn(hostDialogs, 'load')
			try {
				render(ViewHost, { source: new MemorySource(FIELDS, []), view: viewOf('table') })
				flushSync()
				await vi.waitFor(() => expect(menus).toHaveBeenCalled(), { timeout: 3000 })
			} finally {
				menus.mockRestore()
			}
		})

		it("fetches a row's page with the row open, and not where the app draws the page itself", () => {
			const pages = vi.spyOn(rowPages, 'preload')
			try {
				const props = { view: viewOf('list'), opened: sampleRows()[0].id }
				render(ViewHost, { ...props, source: new MemorySource(FIELDS, sampleRows()), rowIn: 'app' })
				flushSync()
				expect(pages).not.toHaveBeenCalled()
				cleanup()
				render(ViewHost, { ...props, source: new MemorySource(FIELDS, sampleRows()) })
				flushSync()
				expect(pages).toHaveBeenCalled()
			} finally {
				pages.mockRestore()
			}
		})

		it('draws a grouped table and list from their groups as the rows fill: each heading, then its rows, only those near the screen', () => {
			for (const kind of ['table', 'list'] as const) {
				const rows = makeRows(1200)
				const source = new MemorySource(BENCH)
				source.loading = true
				source.total = rows.length
				source.put(rows.slice(0, 600))
				const view = $state(makeView(BENCH, { kind }))
				groupBy(view, BENCH.find((f) => f.id === 'gen')!)
				render(ViewHost, { source, view })
				flushSync()
				const drawn = () => [...document.querySelectorAll<HTMLElement>('[data-row-id]')]
				expect(drawn().length, kind).toBeGreaterThan(0)
				expect(drawn().length).toBeLessThan(200)
				// The first group's heading, then its first rows in order.
				expect(document.querySelector('[data-testid="group-row"], [data-testid="list-group"]')?.textContent).toContain('Gen 1')
				expect(drawn().slice(0, 5).map((r) => r.dataset.rowId)).toEqual(['p1', 'p2', 'p3', 'p4', 'p5'])
				expect(drawn().every((r) => r.dataset.group === 'g1')).toBe(true)
				source.put(rows.slice(600))
				source.loading = false
				flushSync()
				expect(drawn().slice(0, 5).map((r) => r.dataset.rowId)).toEqual(['p1', 'p2', 'p3', 'p4', 'p5'])
				expect(document.body.textContent).toContain('240')
				cleanup()
			}
		})

		it("shows why the rows stopped coming, under the rows in", () => {
			const { source } = filling(3, 10)
			render(ViewHost, { source, view: viewOf('table') })
			source.error = 'Loading stopped after 3 rows'
			source.loading = false
			flushSync()
			expect(screen.getByTestId('view-error-line').textContent).toContain('Loading stopped after 3 rows')
			expect(screen.getByTestId('view-loaded-note').textContent).toBe('')
		})
	})
})
