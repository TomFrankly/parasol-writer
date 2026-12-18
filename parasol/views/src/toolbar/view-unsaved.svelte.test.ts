// @vitest-environment jsdom
// The toolbar without tabs (a sidebar lists the views, or the app draws its own switcher) and Reset / Save for unsaved view changes.
import '@testing-library/jest-dom/vitest'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/svelte'
import { flushSync, tick } from 'svelte'
import ViewHost from '../ViewHost.svelte'
import { MemorySource } from '../sources/memory.svelte'
import { makeView } from '../core'
import { persistedViews } from '../persisted-views.svelte'
import { FIELDS, sampleRows } from '../sample/features'
import { loadAll } from '../load-all'

beforeAll(loadAll)
afterEach(cleanup)
vi.setConfig({ testTimeout: 20_000 })

if (!Element.prototype.animate) {
	Element.prototype.animate = function () {
		return { cancel() {}, finish() {}, finished: Promise.resolve(), onfinish: null, currentTime: 0, playState: 'finished' } as unknown as Animation
	}
}

const source = () => new MemorySource(structuredClone(FIELDS), sampleRows())
const starters = () => [makeView(FIELDS, { name: 'All features' }), makeView(FIELDS, { name: 'By status', kind: 'board' })]

describe('ViewHost tabs={false}', () => {
	it('names the view you are in, with no tabs and no +, and the name opens its menu', async () => {
		localStorage.clear()
		const views = persistedViews('t:tabs-off', () => FIELDS, starters)
		render(ViewHost, { source: source(), view: views.view, views, tabs: false })
		expect(screen.queryByRole('tablist', { name: 'Views' })).toBeNull()
		expect(screen.queryByTestId('view-add')).toBeNull()
		expect(screen.getByTestId('view-title')).toHaveTextContent('All features')
		expect(screen.getByTestId('view-options')).toHaveAttribute('aria-haspopup', 'menu')
		await fireEvent.contextMenu(screen.getByTestId('view-options'))
		expect(await screen.findByTestId('view-rename')).toBeInTheDocument()
	})

	it("with 'none' has neither tabs nor the view's name, in the full bar or the compact one, and keeps the rest", () => {
		localStorage.clear()
		const views = persistedViews('t:tabs-none', () => FIELDS, starters)
		for (const toolbar of ['full', 'compact'] as const) {
			render(ViewHost, { source: source(), view: views.view, views, tabs: 'none', toolbar })
			const bar = screen.getByTestId('toolbar')
			expect(within(bar).queryByRole('tablist')).toBeNull()
			expect(within(bar).queryByTestId('view-title')).toBeNull()
			expect(within(bar).queryByTestId('view-options')).toBeNull()
			expect(within(bar).queryByTestId('view-add')).toBeNull()
			expect(within(bar).getAllByRole('button').length).toBeGreaterThan(0)
			cleanup()
		}
	})

	it('keeps the tabs by default', () => {
		localStorage.clear()
		const views = persistedViews('t:tabs-on', () => FIELDS, starters)
		render(ViewHost, { source: source(), view: views.view, views })
		expect(screen.queryByTestId('view-title')).toBeNull()
		expect(screen.getByTestId('view-add')).toBeInTheDocument()
	})
})

describe('unsaved view changes', () => {
	it('shows Reset and Save while the view differs from how it was saved', async () => {
		localStorage.clear()
		const views = persistedViews('t:unsaved', () => FIELDS, starters, { drafts: true })
		render(ViewHost, { source: source(), view: views.view, views, tabs: false })
		expect(screen.queryByTestId('view-unsaved')).toBeNull()
		views.view.sorts = [{ field: 'feature', dir: 'desc' }]
		flushSync()
		await tick()
		expect(screen.getByTestId('view-unsaved')).toBeInTheDocument()
		await fireEvent.click(screen.getByTestId('view-reset'))
		await tick()
		expect(views.view.sorts).toEqual([])
		expect(screen.queryByTestId('view-unsaved')).toBeNull()
		views.view.sorts = [{ field: 'feature', dir: 'desc' }]
		flushSync()
		await tick()
		await fireEvent.click(screen.getByTestId('view-save'))
		await tick()
		expect(views.view.sorts).toHaveLength(1)
		expect(views.changed!(views.view)).toBe(false)
		expect(screen.queryByTestId('view-unsaved')).toBeNull()
	})

	it('puts Reset and Save at the end of the filter bar, as icon buttons, never in the toolbar', async () => {
		localStorage.clear()
		const views = persistedViews('t:unsaved-bar', () => FIELDS, starters, { drafts: true })
		render(ViewHost, { source: source(), view: views.view, views, tabs: false })
		views.view.sorts = [{ field: 'feature', dir: 'desc' }]
		flushSync()
		await tick()
		const chips = screen.getByTestId('filter-chips')
		const end = within(chips).getByTestId('view-unsaved')
		expect(within(screen.getByTestId('toolbar')).queryByTestId('view-reset')).toBeNull()
		expect(within(end).getByRole('button', { name: 'Reset' })).toHaveAttribute('data-testid', 'view-reset')
		expect(within(end).getByRole('button', { name: 'Save' })).toHaveAttribute('data-testid', 'view-save')
		// Icon buttons: the name is the accessible name (and the tooltip), no words drawn.
		expect(screen.getByTestId('view-reset').textContent?.trim()).toBe('')
		expect(screen.getByTestId('view-save').textContent?.trim()).toBe('')
		// Pinned outside the row that scrolls, so the chips pass under them.
		expect(within(screen.getByTestId('filter-chips-scroll')).queryByTestId('view-save')).toBeNull()
		expect(within(screen.getByTestId('filter-chips-scroll')).getByTestId('sort-chip')).toBeInTheDocument()
	})

	it('shows the filter bar while there are unsaved changes, then leaves it as it was', async () => {
		localStorage.clear()
		const views = persistedViews('t:unsaved-restore', () => FIELDS, starters, { drafts: true })
		render(ViewHost, { source: source(), view: views.view, views, tabs: false })
		// The bar was hidden: a sort shows it (unsaved), and Save hides it again although the view now has a sort.
		views.view.sorts = [{ field: 'feature', dir: 'desc' }]
		flushSync()
		await tick()
		expect(screen.getByTestId('filter-chips')).toBeInTheDocument()
		await fireEvent.click(screen.getByTestId('view-save'))
		await tick()
		expect(screen.queryByTestId('filter-chips')).toBeNull()
		// Shown from the Sort button, it stays shown through a change and its Reset.
		await fireEvent.click(screen.getByTestId('panel-sort'))
		await tick()
		expect(screen.getByTestId('filter-chips')).toBeInTheDocument()
		expect(screen.queryByTestId('view-unsaved')).toBeNull()
		views.view.sorts = [{ field: 'feature', dir: 'asc' }]
		flushSync()
		await tick()
		expect(screen.getByTestId('view-unsaved')).toBeInTheDocument()
		await fireEvent.click(screen.getByTestId('view-reset'))
		await tick()
		expect(views.view.sorts).toEqual([{ field: 'feature', dir: 'desc' }])
		expect(screen.queryByTestId('view-unsaved')).toBeNull()
		expect(screen.getByTestId('filter-chips')).toBeInTheDocument()
	})

	it('shows the bar for unsaved changes even in a view without the filter bar', async () => {
		localStorage.clear()
		const views = persistedViews('t:unsaved-nobar', () => FIELDS, starters, { drafts: true })
		render(ViewHost, { source: source(), view: views.view, views, tabs: false, filterBar: false })
		views.view.sorts = [{ field: 'feature', dir: 'desc' }]
		flushSync()
		await tick()
		expect(screen.getByTestId('view-save')).toBeInTheDocument()
	})

	it('shows nothing for views without drafts', async () => {
		localStorage.clear()
		const views = persistedViews('t:no-drafts', () => FIELDS, starters)
		render(ViewHost, { source: source(), view: views.view, views })
		views.view.sorts = [{ field: 'feature', dir: 'desc' }]
		flushSync()
		await tick()
		expect(screen.queryByTestId('view-unsaved')).toBeNull()
	})
})
