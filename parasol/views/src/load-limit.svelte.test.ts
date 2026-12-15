// A load limit as drawn (ViewConfig.loadLimit): a table, a list and a board draw Load more where
// the rows end, in a view without groups and under each group that has rows waiting; a press loads
// that group's next rows only; what was loaded starts over when the filter, sort, group or search
// changes; group headings and column summaries stay those of every row. A view without the setting
// draws no Load more.
import '@testing-library/jest-dom/vitest'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/svelte'
import { flushSync } from 'svelte'
import ViewHost from './ViewHost.svelte'
import { ViewModel } from './view-model.svelte'
import { MemorySource } from './sources/memory.svelte'
import { makeView, type Field, type ViewConfig } from './core'
import { loadAll } from './load-all'

beforeAll(loadAll)
afterEach(cleanup)
vi.setConfig({ testTimeout: 20_000 })

const opt = (id: string, label: string) => ({ id, label, hue: 'gray' as const })
const FIELDS: Field[] = [
	{ id: 'name', name: 'Name', type: 'text', primary: true },
	{ id: 'parent', name: 'Parent', type: 'text' },
	{ id: 'status', name: 'Status', type: 'choice', options: [opt('todo', 'To do'), opt('done', 'Done')] },
	{ id: 'hours', name: 'Hours', type: 'number' },
]
// Five To do (t1…t5) and three Done (d1…d3).
const ROWS = [
	{ id: 't1', values: { name: 'T one', status: 'todo', hours: 1 } },
	{ id: 't2', values: { name: 'T two', status: 'todo', hours: 2 } },
	{ id: 'd1', values: { name: 'D one', status: 'done', hours: 4 } },
	{ id: 't3', values: { name: 'T three', status: 'todo', hours: 8 } },
	{ id: 't4', values: { name: 'T four', status: 'todo', hours: 16 } },
	{ id: 'd2', values: { name: 'D two', status: 'done', hours: 32 } },
	{ id: 't5', values: { name: 'T five', status: 'todo', hours: 64 } },
	{ id: 'd3', values: { name: 'D three', status: 'done', hours: 128 } },
]
const src = () => new MemorySource(structuredClone(FIELDS), structuredClone(ROWS))
const group = { field: 'status', collapsed: [] as string[] }
function show(more: Partial<ViewConfig> = {}) {
	const source = src()
	const view = $state({ ...makeView(source.fields, { kind: 'table' }), ...more })
	render(ViewHost, { source, view })
	return { source, view }
}
function model(more: Partial<ViewConfig> = {}) {
	const source = src()
	const view = $state({ ...makeView(source.fields, { kind: 'table' }), ...more })
	return { vm: new ViewModel(source, view), view, source }
}
const drawn = () => [...document.querySelectorAll<HTMLElement>('[data-row-id]')].map((el) => el.dataset.rowId)
const mores = () => screen.queryAllByTestId('load-more')
const press = async (el: HTMLElement) => {
	await fireEvent.click(el)
	flushSync()
}
const count = (key: string) => screen.getByTestId(`group-${key}`).querySelector('.parasol-group-count')!.textContent

describe('a load limit, on the view model', () => {
	it('loadMore shows the limit\'s number of rows more, and nothing without a limit', () => {
		const { vm, view } = model({ loadLimit: 3 })
		expect(vm.result.rows).toHaveLength(3)
		expect(vm.rows).toHaveLength(3)
		vm.loadMore()
		expect(vm.result.rows).toHaveLength(6)
		expect(vm.result.more).toBe(2)
		vm.loadMore()
		expect(vm.result.rows).toHaveLength(8)
		expect(vm.result.more).toBeUndefined()
		// The saved view knows nothing of what was loaded.
		expect(Object.keys(view)).not.toContain('loaded')
		const none = model()
		none.vm.loadMore()
		expect(none.vm.result.rows).toHaveLength(8)
	})

	it('loadMore(group) raises that group only', () => {
		const { vm } = model({ loadLimit: 1, group })
		const shown = () => vm.result.groups!.map((g) => g.rows.length)
		expect(shown()).toEqual([1, 1])
		vm.loadMore('todo')
		vm.loadMore('todo')
		expect(shown()).toEqual([3, 1])
		vm.loadMore('done')
		expect(shown()).toEqual([3, 2])
		// Folding a group isn't a new arrangement: what was loaded stays.
		vm.toggleGroup('done')
		vm.toggleGroup('done')
		expect(shown()).toEqual([3, 2])
	})

	it('starts from the limit again when the filter, sort, group or search changes', () => {
		const changes: ((v: ViewConfig) => void)[] = [
			(v) => {
				v.search = 'T'
			},
			(v) => {
				v.sorts = [{ field: 'hours', dir: 'desc' }]
			},
			(v) => {
				v.filters = [{ id: 'f', field: 'hours', op: '>', value: 0 }]
			},
			(v) => {
				v.group = group
			},
		]
		for (const change of changes) {
			const { vm, view } = model({ loadLimit: 2 })
			vm.loadMore()
			expect(vm.result.rows).toHaveLength(4)
			change(view)
			expect(vm.result.groups ? vm.result.groups.map((g) => g.rows.length) : vm.result.rows.length).toEqual(view.group ? [2, 2] : 2)
			// And loads from there.
			vm.loadMore(view.group ? 'todo' : undefined)
			expect(vm.result.groups ? vm.result.groups.map((g) => g.rows.length) : vm.result.rows.length).toEqual(view.group ? [4, 2] : 4)
		}
		// A change that isn't to the arrangement (a value edited, the row height) keeps what was loaded.
		const { vm, view, source } = model({ loadLimit: 2 })
		vm.loadMore()
		view.density = 'roomy'
		source.write([{ row: 't1', field: 'hours', value: 9 }])
		expect(vm.result.rows).toHaveLength(4)
	})

	it('an export and the said count take every row, loaded or not', () => {
		const { vm } = model({ loadLimit: 2 })
		expect(vm.exportCSV().trim().split('\n')).toHaveLength(9)
	})
})

describe('a load limit, drawn', () => {
	it('a view without the setting draws no Load more', () => {
		show()
		expect(drawn()).toHaveLength(8)
		expect(mores()).toHaveLength(0)
		cleanup()
		show({ group })
		expect(mores()).toHaveLength(0)
	})

	for (const kind of ['table', 'list'] as const) {
		it(`a ${kind} draws Load more under its rows until none wait`, async () => {
			show({ kind, loadLimit: 3 })
			expect(drawn()).toEqual(['t1', 't2', 'd1'])
			expect(mores()).toHaveLength(1)
			const more = mores()[0]
			expect(more.tagName).toBe('BUTTON')
			expect(more).toHaveAttribute('data-slot', 'button')
			expect(more).toHaveAccessibleName('Load more')
			// After the last row, before New.
			expect(document.querySelector('[data-row-id="d1"]')!.compareDocumentPosition(more) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
			expect(more.compareDocumentPosition(screen.getByTestId(kind === 'table' ? 'new-row' : 'list-new')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
			await press(more)
			expect(drawn()).toHaveLength(6)
			await press(mores()[0])
			expect(drawn()).toHaveLength(8)
			expect(mores()).toHaveLength(0)
		})

		it(`a grouped ${kind} draws Load more under each group with rows waiting, and it loads that group only`, async () => {
			show({ kind, loadLimit: 2, group })
			expect(drawn()).toEqual(['t1', 't2', 'd1', 'd2'])
			expect(mores().map((b) => b.dataset.group)).toEqual(['todo', 'done'])
			// The headings count what each group holds, not what is loaded.
			expect([count('todo'), count('done')]).toEqual(['5', '3'])
			await press(mores()[1])
			expect(drawn()).toEqual(['t1', 't2', 'd1', 'd2', 'd3'])
			expect(mores().map((b) => b.dataset.group)).toEqual(['todo'])
			// To do's Load more sits under To do's rows, above Done's heading.
			expect(mores()[0].compareDocumentPosition(screen.getByTestId('group-done')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
			await press(mores()[0])
			expect(drawn()).toEqual(['t1', 't2', 't3', 't4', 'd1', 'd2', 'd3'])
			expect([count('todo'), count('done')]).toEqual(['5', '3'])
			// A folded group draws no Load more.
			await press(screen.getByTestId('group-todo'))
			expect(mores()).toHaveLength(0)
		})
	}

	it('a table\'s column summary is of every row, loaded or not', () => {
		show({ loadLimit: 2, summaries: { hours: 'sum', name: 'count' } })
		expect(drawn()).toHaveLength(2)
		expect(screen.getByTestId('summary-hours')).toHaveTextContent('255')
		expect(screen.getByTestId('summary-name')).toHaveTextContent('8')
	})

	it('a board draws Load more at the foot of each column with cards waiting, and counts the column\'s cards', async () => {
		show({ kind: 'board', loadLimit: 2, group })
		expect(drawn()).toEqual(['t1', 't2', 'd1', 'd2'])
		const columns = screen.getAllByTestId('board-column')
		expect(columns.map((c) => within(c).getAllByTestId('load-more').length)).toEqual([1, 1])
		expect(columns.map((c) => c.querySelector('.dv-count')!.textContent)).toEqual(['5', '3'])
		await press(within(columns[1]).getByTestId('load-more'))
		expect(drawn()).toEqual(['t1', 't2', 'd1', 'd2', 'd3'])
		expect(within(screen.getAllByTestId('board-column')[1]).queryByTestId('load-more')).toBeNull()
		expect(within(screen.getAllByTestId('board-column')[0]).getByTestId('load-more')).toBeInTheDocument()
	})

	it('with nested sub-items, opening a parent under the limit shows all its sub-items', async () => {
		const source = new MemorySource(structuredClone(FIELDS), [
			{ id: 'p1', values: { name: 'P one' } },
			{ id: 'k1', values: { name: 'K one', parent: 'p1' } },
			{ id: 'k2', values: { name: 'K two', parent: 'p1' } },
			{ id: 'p2', values: { name: 'P two' } },
			{ id: 'p3', values: { name: 'P three' } },
		])
		const view = $state({ ...makeView(source.fields, { kind: 'table' }), loadLimit: 1, subitems: { field: 'parent' } })
		render(ViewHost, { source, view })
		expect(drawn()).toEqual(['p1'])
		await press(screen.getByTestId('subitem-toggle'))
		expect(drawn()).toEqual(['p1', 'k1', 'k2'])
		await press(mores()[0])
		expect(drawn()).toEqual(['p1', 'k1', 'k2', 'p2'])
		await press(screen.getByTestId('subitem-toggle'))
		expect(drawn()).toEqual(['p1', 'p2'])
	})
})
