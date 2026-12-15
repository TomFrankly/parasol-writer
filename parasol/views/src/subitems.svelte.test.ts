// Sub-items as drawn (ViewConfig.subitems): a table and a list indent sub-items under their parent
// behind a toggle (a kit Button), which opens and closes at once, by pointer, by Enter or Space and
// from the row's menu; a greyed parent has the dim class and no other row does; group headings and
// column summaries count the rows a closed parent keeps back; a board's card shows a count button
// that opens its sub-items as cards. A view without the setting draws no toggle and no indent.
import '@testing-library/jest-dom/vitest'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/svelte'
import { flushSync } from 'svelte'
import ViewHost from './ViewHost.svelte'
import { ViewModel } from './view-model.svelte'
import { MemorySource } from './sources/memory.svelte'
import { makeView, type Field, type ViewConfig } from './core'
import { subitemsLabel } from './parts/items'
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
const ROWS = [
	{ id: 'a', values: { name: 'Alpha', status: 'done', hours: 1 } },
	{ id: 'a1', values: { name: 'Alpha one', parent: 'a', status: 'todo', hours: 2 } },
	{ id: 'a2', values: { name: 'Alpha two', parent: 'a', status: 'done', hours: 4 } },
	{ id: 'b', values: { name: 'Beta', status: 'todo', hours: 8 } },
]
const src = () => new MemorySource(structuredClone(FIELDS), structuredClone(ROWS))
const SUB = { subitems: { field: 'parent' } }
function show(more: Partial<ViewConfig> = {}) {
	const source = src()
	const view = $state({ ...makeView(source.fields, { kind: 'table' }), ...more })
	render(ViewHost, { source, view })
	return { source, view }
}
/** The drawn rows' ids, in order (a table's rows, a list's items, a board's cards). */
const drawn = () => [...document.querySelectorAll<HTMLElement>('[data-row-id]')].map((el) => el.dataset.rowId)
const rowEl = (id: string) => document.querySelector<HTMLElement>(`[data-row-id="${id}"]`)!
const toggleOf = (id: string) => within(rowEl(id)).getByTestId('subitem-toggle')
const press = async (el: HTMLElement) => {
	await fireEvent.click(el)
	flushSync()
}

describe('sub-items, drawn', () => {
	it('a view without the setting draws no toggle and no indent', () => {
		show()
		expect(drawn()).toEqual(['a', 'a1', 'a2', 'b'])
		expect(screen.queryByTestId('subitem-lead')).toBeNull()
		expect(screen.queryByTestId('subitem-toggle')).toBeNull()
		expect(document.querySelector('.dimrow')).toBeNull()
	})

	for (const kind of ['table', 'list'] as const) {
		it(`a ${kind} opens a parent and closes it again at once, each time it's pressed`, async () => {
			show({ kind, ...SUB })
			expect(drawn()).toEqual(['a', 'b'])
			const toggle = toggleOf('a')
			// The kit's Button, named for what it does.
			expect(toggle.tagName).toBe('BUTTON')
			expect(toggle).toHaveAttribute('data-slot', 'button')
			expect(toggle).toHaveAccessibleName('Show 2 sub-items')
			expect(toggle).toHaveAttribute('aria-expanded', 'false')
			expect(within(rowEl('b')).queryByTestId('subitem-toggle')).toBeNull()

			await press(toggle)
			expect(drawn()).toEqual(['a', 'a1', 'a2', 'b'])
			expect(toggleOf('a')).toHaveAccessibleName('Hide sub-items')
			expect(toggleOf('a')).toHaveAttribute('aria-expanded', 'true')
			expect(within(rowEl('a1')).getByTestId('subitem-lead')).toHaveAttribute('data-depth', '1')
			expect(within(rowEl('a')).getByTestId('subitem-lead')).toHaveAttribute('data-depth', '0')

			// Closing works while the layout holds the focus, a value is selected, and again after reopening.
			toggleOf('a').focus()
			await press(toggleOf('a'))
			expect(drawn()).toEqual(['a', 'b'])
			await press(toggleOf('a'))
			expect(drawn()).toEqual(['a', 'a1', 'a2', 'b'])
			await press(toggleOf('a'))
			expect(drawn()).toEqual(['a', 'b'])
		})

		it(`a ${kind}'s toggle is a Tab stop, and keeps Enter and Space from the layout's own keys`, async () => {
			show({ kind, ...SUB })
			const toggle = toggleOf('a')
			expect(toggle.tabIndex).toBe(0)
			const layout = screen.getByTestId(kind)
			const editing = () => !!layout.querySelector('input, textarea, [contenteditable="true"]')
			// With a value selected, the table's own Enter and Space would start typing in it.
			await fireEvent.keyDown(layout, { key: 'ArrowDown' })
			toggle.focus()
			// fireEvent says whether the browser's own press (the click) still follows the key.
			expect(await fireEvent.keyDown(toggle, { key: 'Enter' })).toBe(true)
			expect(await fireEvent.keyDown(toggle, { key: ' ' })).toBe(true)
			flushSync()
			expect(editing()).toBe(false)
			// Other keys still reach the layout: its arrows work with the toggle focused, and off the toggle Enter is the table's.
			await fireEvent.keyDown(toggle, { key: 'ArrowDown' })
			flushSync()
			expect(document.querySelector('[aria-selected="true"]')).not.toBeNull()
			if (kind === 'table') {
				await fireEvent.keyDown(layout, { key: 'Enter' })
				flushSync()
				expect(editing()).toBe(true)
				await fireEvent.keyDown(layout.querySelector('input, textarea, [contenteditable="true"]')!, { key: 'Escape' })
				flushSync()
			}
			// A press on it doesn't select or open the row.
			await fireEvent.pointerDown(toggle)
			await fireEvent.dblClick(toggle)
			flushSync()
			expect(screen.queryByTestId('page-close')).toBeNull()
			expect(drawn()).toEqual(['a', 'b'])
		})
	}

	it('the row menu shows and hides a parent\'s sub-items, for the keyboard (⌘/)', async () => {
		show({ kind: 'list', ...SUB })
		await fireEvent.contextMenu(rowEl('a'))
		const item = await screen.findByTestId('menu-subitems')
		expect(item).toHaveTextContent('Show sub-items')
		await press(item)
		expect(drawn()).toEqual(['a', 'a1', 'a2', 'b'])
		await fireEvent.contextMenu(rowEl('a'))
		expect(await screen.findByTestId('menu-subitems')).toHaveTextContent('Hide sub-items')
		await fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' })
		// A row with no sub-items has no such item.
		await fireEvent.contextMenu(rowEl('b'))
		await screen.findByTestId('menu-duplicate')
		expect(screen.queryByTestId('menu-subitems')).toBeNull()
	})

	it('grays only the parent the filter leaves out, which has no toggle; a hidden row keeps its own look', () => {
		show({ ...SUB, filters: [{ id: 'f', field: 'name', op: 'contains', value: 'two' }], hiddenRows: ['a2'], showHidden: true })
		expect(drawn()).toEqual(['a', 'a2'])
		expect(rowEl('a')).toHaveClass('dimrow')
		expect(rowEl('a')).not.toHaveClass('hiddenrow')
		expect(rowEl('a2')).toHaveClass('hiddenrow')
		expect(rowEl('a2')).not.toHaveClass('dimrow')
		expect(screen.queryByTestId('subitem-toggle')).toBeNull()
		cleanup()
		show({ kind: 'list', ...SUB, filters: [{ id: 'f', field: 'name', op: 'contains', value: 'two' }] })
		expect(drawn()).toEqual(['a', 'a2'])
		expect([...document.querySelectorAll('.dimrow')].map((el) => (el as HTMLElement).dataset.rowId)).toEqual(['a'])
	})

	it('says how many of a parent\'s sub-items a filter leaves out, and draws no toggle when none passes', async () => {
		const some = [{ id: 'g', match: 'any' as const, rules: [{ id: 'f1', field: 'name', op: 'is', value: 'Alpha' }, { id: 'f2', field: 'name', op: 'contains', value: 'one' }] }]
		show({ ...SUB, filters: some })
		expect(toggleOf('a')).toHaveAccessibleName('Show 1 of 2 sub-items')
		await press(toggleOf('a'))
		expect(drawn()).toEqual(['a', 'a1'])
		cleanup()
		show({ ...SUB, filters: [{ id: 'f', field: 'name', op: 'is', value: 'Alpha' }] })
		expect(drawn()).toEqual(['a'])
		expect(screen.queryByTestId('subitem-toggle')).toBeNull()
		expect(subitemsLabel({ shown: 1, total: 1 }, false)).toBe('Show 1 sub-item')
		expect(subitemsLabel({ shown: 1200, total: 3400 }, false)).toBe(`Show ${(1200).toLocaleString()} of ${(3400).toLocaleString()} sub-items`)
		expect(subitemsLabel({ shown: 2, total: 2 }, true)).toBe('Hide sub-items')
	})

	it('grouped, a sub-item opens under its parent in the parent\'s group, and the headings count what each group holds', async () => {
		show({ ...SUB, group: { field: 'status', collapsed: [] } })
		const count = (key: string) => screen.getByTestId(`group-${key}`).querySelector('.parasol-group-count')!.textContent
		expect(drawn()).toEqual(['b', 'a'])
		// To do holds Beta; Done holds Alpha and both its sub-items, open or not.
		expect([count('todo'), count('done')]).toEqual(['1', '3'])
		await press(toggleOf('a'))
		expect(drawn()).toEqual(['b', 'a', 'a1', 'a2'])
		expect([...document.querySelectorAll<HTMLElement>('[data-row-id]')].map((el) => el.dataset.group)).toEqual(['todo', 'done', 'done', 'done'])
		expect([count('todo'), count('done')]).toEqual(['1', '3'])
		expect(document.querySelector('.dimrow')).toBeNull()
		await press(toggleOf('a'))
		expect(drawn()).toEqual(['b', 'a'])
	})

	it('a column\'s summary and an export take a closed parent\'s sub-items too', () => {
		const source = src()
		const view = $state({ ...makeView(source.fields, { kind: 'table' }), ...SUB, summaries: { hours: 'sum' } })
		const vm = new ViewModel(source, view)
		expect(vm.result.rows).toEqual(['a', 'b'])
		expect(vm.exportCSV().trim().split('\n')).toHaveLength(5)
		cleanup()
		show({ ...SUB, summaries: { hours: 'sum' } })
		expect(drawn()).toEqual(['a', 'b'])
		expect(screen.getByTestId('summary-hours')).toHaveTextContent('15')
	})

	it('opening is the view model\'s, not the saved view\'s', () => {
		const source = src()
		const view = $state({ ...makeView(source.fields, { kind: 'table' }), ...SUB })
		const before = JSON.stringify(view)
		const vm = new ViewModel(source, view)
		vm.toggleOpen('a')
		expect(vm.result.rows).toEqual(['a', 'a1', 'a2', 'b'])
		expect(vm.rows).toEqual(['a', 'a1', 'a2', 'b'])
		vm.toggleOpen('a')
		expect(vm.result.rows).toEqual(['a', 'b'])
		expect(JSON.stringify(view)).toBe(before)
	})

	it('a board\'s card counts its sub-items on a button that opens them as cards, when the view nests them on cards', async () => {
		show({ kind: 'board', group: { field: 'status', collapsed: [] }, subitems: { field: 'parent', onCards: 'nested' } })
		expect(drawn()).toEqual(['b', 'a'])
		const count = within(rowEl('a')).getByTestId('subitem-count')
		expect(count.tagName).toBe('BUTTON')
		expect(count).toHaveTextContent('2')
		expect(count).toHaveAccessibleName('Show 2 sub-items')
		expect(within(rowEl('b')).queryByTestId('subitem-count')).toBeNull()
		expect(screen.queryByTestId('subitem-lead')).toBeNull()
		await press(count)
		expect(drawn()).toEqual(['b', 'a', 'a1', 'a2'])
		expect(within(rowEl('a')).getByTestId('subitem-count')).toHaveAttribute('aria-expanded', 'true')
		await press(within(rowEl('a')).getByTestId('subitem-count'))
		expect(drawn()).toEqual(['b', 'a'])
		cleanup()
		// Unless the view says, a board shows each sub-item as its own card, with no count.
		show({ kind: 'board', group: { field: 'status', collapsed: [] }, ...SUB })
		expect(drawn()).toEqual(['a1', 'b', 'a', 'a2'])
		expect(screen.queryByTestId('subitem-count')).toBeNull()
	})
})
