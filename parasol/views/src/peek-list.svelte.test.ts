// A table's side peek list (ViewConfig.sidePeek): with a row open in the side peek, a view set to Show
// as list shows as a list with its own properties, the open row selected; closing gives the table back.
// A view that hasn't said stays a table.
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/svelte'
import { flushSync, tick } from 'svelte'
import ViewHost from './ViewHost.svelte'
import FieldsPanel from './toolbar/FieldsPanel.svelte'
import LayoutOptions from './toolbar/LayoutOptions.svelte'
import { MemorySource } from './sources/memory.svelte'
import { ViewModel } from './view-model.svelte'
import { persistedViews } from './persisted-views.svelte'
import { groupBy, makeView, peekListFields, peekListView, peekShows, setHidden, shownFields, syncFields, type Field, type ViewConfig } from './core'
import { loadAll } from './load-all'

beforeAll(loadAll)
afterEach(() => {
	cleanup()
	localStorage.clear()
})

const FIELDS: Field[] = [
	{ id: 'name', name: 'Name', type: 'text', primary: true },
	{ id: 'notes', name: 'Notes', type: 'text' },
	{ id: 'status', name: 'Status', type: 'choice', options: [{ id: 'todo', label: 'To do' }, { id: 'done', label: 'Done' }] },
	{ id: 'due', name: 'Due', type: 'date' },
	{ id: 'points', name: 'Points', type: 'number' },
]
const ROWS = ['Apple', 'Banana', 'Cherry', 'Damson'].map((name, i) => ({ id: `r${i}`, values: { name, notes: `About ${name}`, status: i % 2 ? 'done' : 'todo', due: '2026-01-0' + (i + 1), points: i } }))

const listed = () => screen.queryAllByTestId('list-item').map((el) => el.getAttribute('data-row-id'))
const selected = () => screen.queryAllByTestId('list-item').filter((el) => el.getAttribute('aria-selected') === 'true').map((el) => el.getAttribute('data-row-id'))

/** A table set to show as a list beside its side peek, unless `patch` says otherwise. */
function host(patch: Partial<ViewConfig> = {}) {
	const source = new MemorySource(structuredClone(FIELDS), structuredClone(ROWS))
	const view = $state(makeView(source.fields, { kind: 'table', sidePeek: { show: 'list' }, ...patch }))
	const props = $state<{ source: MemorySource; view: ViewConfig; opened: string | null }>({ source, view, opened: null })
	const { component } = render(ViewHost, { props })
	flushSync()
	const vm = component.model()
	return { props, view, vm, open: (id: string | null) => ((props.opened = id), flushSync()) }
}

describe('peekShows and the list’s properties', () => {
	it('keeps the table unless the view says Show as list, and only a table shows one', () => {
		expect(peekShows(makeView(FIELDS))).toBe('table')
		expect(makeView(FIELDS).sidePeek).toBeUndefined()
		expect(peekShows(makeView(FIELDS, { sidePeek: { show: 'list' } }))).toBe('list')
		expect(peekShows(makeView(FIELDS, { sidePeek: { show: 'table' } }))).toBe('table')
		expect(peekShows(makeView(FIELDS, { kind: 'gallery', sidePeek: { show: 'list' } }))).toBe('table')
	})

	it('starts from the title and the table’s first short-valued properties, in the table’s order', () => {
		const view = makeView(FIELDS)
		const shown = (v: ViewConfig) => shownFields(peekListView(v, FIELDS), FIELDS).map((f) => f.id)
		expect(shown(view)).toEqual(['name', 'status', 'due'])
		// The table's own order and hidden properties lead.
		setHidden(view, 'status', true)
		expect(shown(view)).toEqual(['name', 'due', 'points'])
		// Nothing is written until the list's properties change.
		expect(view.sidePeek).toBeUndefined()
	})

	it('keeps its own shown, hidden and order apart from the table’s', () => {
		const view = makeView(FIELDS)
		const tableFields = JSON.stringify(view.fields)
		setHidden(peekListView(view, FIELDS, true), 'notes', false)
		setHidden(peekListView(view, FIELDS, true), 'due', true)
		expect(shownFields(peekListView(view, FIELDS), FIELDS).map((f) => f.id)).toEqual(['name', 'notes', 'status'])
		expect(JSON.stringify(view.fields)).toBe(tableFields)
		expect(shownFields(view, FIELDS).map((f) => f.id)).toEqual(FIELDS.map((f) => f.id))
	})

	it('follows the source’s properties: a gone one leaves the list, a new one joins it hidden', () => {
		const view = makeView(FIELDS)
		peekListView(view, FIELDS, true)
		const next: Field[] = [...FIELDS.filter((f) => f.id !== 'due'), { id: 'owner', name: 'Owner', type: 'text' }]
		syncFields(view, next)
		expect(peekListFields(view, next).map((p) => p.id)).toEqual(['name', 'notes', 'status', 'points', 'owner'])
		expect(peekListFields(view, next).find((p) => p.id === 'owner')?.hidden).toBe(true)
	})
})

describe('a table beside its side peek', () => {
	it('shows as a list with the open row selected, and comes back a table with the row’s first value marked', async () => {
		const h = host()
		expect(screen.getByTestId('table')).toBeTruthy()
		h.open('r2')
		await tick()
		flushSync()
		// The table stays drawn behind the list, out of reach, to come back as it was.
		expect(screen.getByTestId('table').closest('.dv-own')?.getAttribute('aria-hidden')).toBe('true')
		expect(listed()).toEqual(['r0', 'r1', 'r2', 'r3'])
		expect(selected()).toEqual(['r2'])
		expect(h.vm.listFields.map((f) => f.id)).toEqual(['name', 'status', 'due'])
		// The view's own properties stay the table's: what Export and copying read.
		expect(h.vm.fieldIds).toEqual(FIELDS.map((f) => f.id))
		h.open(null)
		await tick()
		flushSync()
		expect(screen.getByTestId('table').closest('.dv-own')?.getAttribute('aria-hidden')).toBeNull()
		expect(screen.queryByTestId('list')).toBeNull()
		expect(h.vm.sel.focus).toEqual({ row: 'r2', field: 'name' })
	})

	it('exports and copies the view’s own properties, not the list’s', async () => {
		const h = host()
		h.open('r2')
		await tick()
		flushSync()
		expect(h.vm.exportCSV().split('\n')[0]).toBe(FIELDS.map((f) => f.name).join(','))
	})

	it('comes back on the value it was opened from, and leaves a row ticked by hand ticked', async () => {
		const h = host()
		h.vm.sel.pick({ row: 'r1', field: 'status' })
		h.vm.open('r1')
		await tick()
		flushSync()
		h.vm.close()
		await tick()
		flushSync()
		expect(h.vm.sel.focus).toEqual({ row: 'r1', field: 'status' })
		h.vm.sel.clear()
		h.vm.sel.pickRow('r3')
		h.vm.open('r3')
		await tick()
		flushSync()
		h.vm.close()
		await tick()
		flushSync()
		expect(h.vm.sel.rows).toEqual(['r3'])
		expect(h.vm.sel.focus).toBeNull()
	})

	it('names the selected row to a screen reader (aria-activedescendant) as the arrows move it', async () => {
		host().open('r0')
		await tick()
		flushSync()
		const list = screen.getByTestId('list')
		for (const id of ['r1', 'r2']) {
			await fireEvent.keyDown(list, { key: 'ArrowDown' })
			flushSync()
			await tick()
			const active = document.getElementById(list.getAttribute('aria-activedescendant') ?? '')
			expect(active?.getAttribute('data-row-id')).toBe(id)
			expect(active?.getAttribute('aria-selected')).toBe('true')
		}
	})

	it('moves the list’s selection with the open row: the arrow keys and Next', async () => {
		const h = host()
		h.open('r0')
		await tick()
		flushSync()
		await fireEvent.keyDown(screen.getByTestId('list'), { key: 'ArrowDown' })
		flushSync()
		expect(h.vm.opened).toBe('r1')
		expect(selected()).toEqual(['r1'])
		h.vm.step(1)
		flushSync()
		expect(h.vm.opened).toBe('r2')
		expect(selected()).toEqual(['r2'])
	})

	it('keeps its groups, sorts and filter', async () => {
		const h = host()
		groupBy(h.view, FIELDS.find((f) => f.id === 'status')!)
		h.view.sorts = [{ field: 'points', dir: 'desc' }]
		flushSync()
		const order = [...h.vm.rows]
		h.open(order[0])
		await tick()
		flushSync()
		expect(document.querySelectorAll('[data-testid="list"] .parasol-group-header').length).toBe(2)
		expect(listed()).toEqual(order)
	})

	it('stays a table with Keep table, and in a center peek', async () => {
		const h = host({ sidePeek: { show: 'table' } })
		h.open('r1')
		await tick()
		flushSync()
		expect(screen.getByTestId('table')).toBeTruthy()
		h.open(null)
		h.view.sidePeek = { show: 'list' }
		h.view.openIn = 'center'
		flushSync()
		h.open('r1')
		await tick()
		flushSync()
		expect(screen.getByTestId('table')).toBeTruthy()
	})

	it('stays a table beside its side peek when the view hasn’t said', async () => {
		const h = host({ sidePeek: undefined })
		h.open('r1')
		await tick()
		flushSync()
		expect(screen.getByTestId('table')).toBeTruthy()
		expect(screen.queryAllByTestId('list-item')).toEqual([])
		expect(h.vm.layout).toBe('table')
	})
})

describe('the settings', () => {
	it('Layout settings set While side peek is open', async () => {
		const source = new MemorySource(structuredClone(FIELDS), structuredClone(ROWS))
		const view = $state(makeView(source.fields))
		const vm = new ViewModel(source, view)
		render(LayoutOptions, { vm })
		expect(screen.getByTestId('layout-side-peek').textContent).toContain('Keep table')
		await fireEvent.click(screen.getByTestId('layout-side-peek'))
		await fireEvent.click(await screen.findByTestId('layout-side-peek-list'))
		expect(vm.view.sidePeek?.show).toBe('list')
	})

	it('the Properties panel has Table and List tabs, each with its own properties', async () => {
		const source = new MemorySource(structuredClone(FIELDS), structuredClone(ROWS))
		const view = $state(makeView(source.fields, { sidePeek: { show: 'list' } }))
		const vm = new ViewModel(source, view)
		render(FieldsPanel, { vm })
		const tabs = screen.getAllByRole('tab')
		expect(tabs.map((t) => t.textContent?.trim())).toEqual(['Table', 'List'])
		expect(tabs[0].getAttribute('aria-selected')).toBe('true')
		await fireEvent.click(tabs[1])
		expect(screen.getByTestId('eye-notes').getAttribute('aria-pressed')).toBe('false')
		await fireEvent.click(screen.getByTestId('eye-notes'))
		expect(vm.view.sidePeek?.fields?.find((p) => p.id === 'notes')?.hidden).toBeUndefined()
		expect(vm.view.fields.find((p) => p.id === 'notes')?.hidden).toBeUndefined()
		await fireEvent.click(tabs[0])
		await fireEvent.click(screen.getByTestId('eye-due'))
		expect(vm.view.fields.find((p) => p.id === 'due')?.hidden).toBe(true)
		expect(vm.view.sidePeek?.fields?.find((p) => p.id === 'due')?.hidden).toBeUndefined()
	})

	it('has no tabs with Keep table, set or by default', () => {
		const source = new MemorySource(structuredClone(FIELDS), structuredClone(ROWS))
		for (const patch of [{ sidePeek: { show: 'table' as const } }, {}]) {
			const view = $state(makeView(source.fields, patch))
			const vm = new ViewModel(source, view)
			render(FieldsPanel, { vm })
			expect(screen.queryAllByRole('tab')).toEqual([])
			cleanup()
		}
	})

	it('saves the setting and the list’s properties with the view', async () => {
		const a = persistedViews('peek:views', () => FIELDS, () => [makeView(FIELDS)])
		a.view.sidePeek = { show: 'list' }
		setHidden(peekListView(a.view, FIELDS, true), 'points', false)
		flushSync()
		await new Promise((r) => setTimeout(r, 0))
		const b = persistedViews('peek:views', () => FIELDS, () => [makeView(FIELDS)])
		expect(b.view.sidePeek?.show).toBe('list')
		expect(shownFields(peekListView(b.view, FIELDS), FIELDS).map((f) => f.id)).toEqual(['name', 'status', 'due', 'points'])
	})
})
