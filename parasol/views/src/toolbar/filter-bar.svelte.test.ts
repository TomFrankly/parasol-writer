// @vitest-environment jsdom
// The filter bar as Notion's: shut when a view opens, shown and hidden by Filter and Sort once the
// view has any; sorts as a chip before the filters; simple filters and one advanced filter.
import '@testing-library/jest-dom/vitest'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/svelte'
import { flushSync, tick } from 'svelte'
import ViewHost from '../ViewHost.svelte'
import { MemorySource } from '../sources/memory.svelte'
import { isFilterGroup, makeView, type ViewConfig } from '../core'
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
const viewOf = (over: Partial<ViewConfig> = {}) => {
	const v = $state(makeView(FIELDS, { name: 'All', ...over }))
	return v
}
const frame = () => new Promise((r) => requestAnimationFrame(() => r(null)))
const settle = async () => {
	await tick()
	await frame()
	await tick()
}
const option = async (testid: string) => fireEvent.click((await screen.findByTestId(testid)).closest('[role="option"]')!)

describe('the filter bar', () => {
	it('is shut when a view with filters opens; Filter shows it and hides it again', async () => {
		const v = viewOf({ filters: [{ id: 'f1', field: 'feature', op: 'contains', value: 'a' }] })
		render(ViewHost, { source: source(), view: v })
		expect(screen.queryByTestId('filter-chips')).toBeNull()
		expect(screen.getByTestId('panel-filter')).toHaveTextContent('1')
		await fireEvent.click(screen.getByTestId('panel-filter'))
		expect(screen.getByTestId('filter-chips')).toBeInTheDocument()
		expect(screen.getByTestId('panel-filter')).toHaveAttribute('aria-pressed', 'true')
		// Sort shows and hides the same bar.
		await fireEvent.click(screen.getByTestId('panel-sort'))
		expect(screen.queryByTestId('filter-chips')).toBeNull()
	})

	it('Sort on a view with nothing lists the properties; one picked is a chip, its sorts open', async () => {
		const v = viewOf()
		render(ViewHost, { source: source(), view: v })
		await fireEvent.click(screen.getByTestId('panel-sort'))
		await option('sort-pick-status')
		await settle()
		expect(v.sorts).toEqual([{ field: 'status', dir: 'asc' }])
		expect(screen.getByTestId('sort-chip')).toHaveTextContent('Status')
		await waitFor(() => expect(screen.getByTestId('sort-panel')).toBeInTheDocument())
	})

	it('puts the sorts first, then a divider and the filters; several sorts are counted', async () => {
		const v = viewOf({ sorts: [{ field: 'status', dir: 'desc' }, { field: 'feature', dir: 'asc' }], filters: [{ id: 'f1', field: 'feature', op: 'contains', value: 'a' }] })
		render(ViewHost, { source: source(), view: v })
		await fireEvent.click(screen.getByTestId('panel-sort'))
		const bar = screen.getByTestId('filter-chips')
		const sort = within(bar).getByTestId('sort-chip')
		expect(sort).toHaveTextContent('2 sorts')
		expect(sort.compareDocumentPosition(within(bar).getByTestId('filter-chip')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
		expect(bar.querySelector('.dv-chips-divider')).not.toBeNull()
	})

	it('adds the advanced filter as one chip counting its rules; its Delete filter takes it away', async () => {
		const v = viewOf()
		render(ViewHost, { source: source(), view: v })
		await fireEvent.click(screen.getByTestId('panel-filter'))
		await option('filter-pick-advanced')
		await settle()
		expect(v.filters).toHaveLength(1)
		const g = v.filters[0]
		expect(isFilterGroup(g) && g.match).toBe('all')
		expect(screen.getByTestId('filter-chip-group')).toHaveTextContent('1 rule')
		const content = await screen.findByTestId('filter-chip-group-content')
		// Only the one advanced filter: + Filter no longer offers another.
		await fireEvent.click(screen.getByTestId('filter-chip-add'))
		await screen.findByTestId('chip-add-status')
		expect(screen.queryByTestId('chip-add-advanced')).toBeNull()
		await fireEvent.keyDown(screen.getByRole('listbox', { name: 'Properties' }), { key: 'Escape' })
		await fireEvent.click(within(content).getByTestId('filter-delete'))
		flushSync()
		expect(v.filters).toEqual([])
		expect(screen.queryByTestId('filter-chips')).toBeNull()
	})

	it('shuts when another view opens', async () => {
		const a = viewOf({ filters: [{ id: 'f1', field: 'feature', op: 'contains', value: 'a' }] })
		const b = viewOf({ name: 'B', filters: [{ id: 'f2', field: 'feature', op: 'contains', value: 'b' }] })
		const { rerender } = render(ViewHost, { source: source(), view: a })
		await fireEvent.click(screen.getByTestId('panel-filter'))
		expect(screen.getByTestId('filter-chips')).toBeInTheDocument()
		await rerender({ view: b })
		flushSync()
		expect(screen.queryByTestId('filter-chips')).toBeNull()
	})
})
