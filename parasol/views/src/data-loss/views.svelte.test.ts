// What the layouts, the page's properties, the options list and the saved views do to a person's
// data: a move keeps the rest of a value, a delete takes only what it says, nothing goes by looking.
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/svelte'
import { flushSync } from 'svelte'
import ViewHost from '../ViewHost.svelte'
import ChoiceOptions from '../parts/ChoiceOptions.svelte'
import { loadAll } from '../load-all'
import { momentLike, shiftDate, shiftMinutes } from '../calendar/place'
import { withoutLink } from '../graph/place'
import { persistedViews } from '../persisted-views.svelte'
import { deleteView } from '../delete-view.svelte'
import type { SavedViews } from '../saved-views'
import { createToaster } from '@parasolui/ui/toast'
import { MemorySource, type MemoryRow } from '../sources/memory.svelte'
import { ViewModel } from '../view-model.svelte'
import { makeView, type Field, type Value, type ViewConfig } from '../core'
import { NAME, oneField, opt, stored } from './helpers'

beforeAll(loadAll)
afterEach(() => (cleanup(), localStorage.clear()))

describe('a date moved on the calendar', () => {
	it('keeps its seconds and, stored with a time zone, the zone', () => {
		expect(shiftDate('2026-11-12T10:20:30', 1)).toBe('2026-11-13T10:20:30')
		expect(shiftMinutes('2026-11-12T10:20:30', 15)).toBe('2026-11-12T10:35:30')
		for (const v of ['2026-11-12T10:20:00Z', '2026-11-12T10:20:00+09:00']) {
			expect(shiftDate(v, 1)).toMatch(/(Z|[+-]\d\d:\d\d)$/)
			expect(shiftMinutes(v, 15)).toMatch(/(Z|[+-]\d\d:\d\d)$/)
		}
	})
	it('is the same day or minutes on, in the zone it was written in', () => {
		expect(shiftMinutes('2026-11-12T10:20:00Z', 15)).toBe('2026-11-12T10:35:00Z')
		expect(shiftMinutes('2026-11-12T23:50:00.250+09:00', 15)).toBe('2026-11-13T00:05:00.250+09:00')
		expect(shiftMinutes('2026-11-12T00:05-03:30', -10)).toBe('2026-11-11T23:55-03:30')
		// Its end dragged to a new time: that moment, still in the zone it had.
		const moved = momentLike('2026-11-12T10:20:00+09:00', '2026-11-14', 615)
		expect(moved).toMatch(/\+09:00$/)
		expect(new Date(moved).getTime()).toBe(new Date('2026-11-14T10:15').getTime())
		expect(momentLike('2026-11-12T10:20', '2026-11-14', 615)).toBe('2026-11-14T10:15')
		expect(momentLike(null, '2026-11-14', 615)).toBe('2026-11-14T10:15')
	})
	it('there and back is the same moment, over a clock change', () => {
		for (const v of ['2026-10-31T10:20', '2026-03-07T23:30', '2026-11-12'])
			for (const n of [1, 7, 30, 365]) expect(shiftDate(shiftDate(v, n), -n)).toBe(v)
	})
})

describe('a relation set to one page', () => {
	it('keeps the first page, says how many others went, and Undo brings them back', () => {
		const { source, vm } = oneField({ type: 'ref', many: true }, ['a', 'b', 'c'])
		vm.setLimit('f', false)
		expect(vm.cell('one', 'f').value).toBe('a')
		expect(vm.note).toBe('Limited to 1 page · 2 others removed')
		vm.undo()
		expect(vm.cell('one', 'f').value).toEqual(['a', 'b', 'c'])
		expect(source.fields[1].many).toBe(true)
	})
	it('says nothing when no row had more than one', () => {
		const { vm } = oneField({ type: 'ref', many: true }, ['a'])
		vm.setLimit('f', false)
		expect(vm.note).toBe('')
	})
	it('unlinking one keeps the others a source still holds', () => {
		expect(withoutLink({ id: 'f', name: 'F', type: 'ref' }, ['a', 'b', 'c'], 'a')).toEqual(['b', 'c'])
	})
})

const FIELDS = (): Field[] => [structuredClone(NAME), { id: 't', name: 'Tags', type: 'multi', options: [opt('x', 'X'), opt('y', 'Y'), opt('z', 'Z')] }, { id: 'up', name: 'Parent', type: 'ref' }]
const ROWS = (): MemoryRow[] => [
	{ id: 'a', values: { name: 'A', t: ['x', 'y'] } },
	{ id: 'b', values: { name: 'B', t: ['z'], up: ['a'] } },
	{ id: 'c', values: { name: 'C', t: [], up: ['b'] } },
	{ id: 'd', values: { name: 'D', t: ['x'] } },
]
function make(more: Partial<ViewConfig> = {}) {
	const source = new MemorySource(FIELDS(), ROWS())
	const view = $state<ViewConfig>({ ...makeView(source.fields, { kind: 'list' }), ...more })
	return { source, vm: new ViewModel(source, view) }
}

describe('a card moved between columns', () => {
	it('of a property with several values takes the one it left for the one it went to, and keeps the rest', () => {
		const { source, vm } = make({ kind: 'board', group: { field: 't', collapsed: [] } })
		const was = stored(source)
		vm.moveRowsBefore(['a'], null, { from: 'x', to: 'z' })
		expect(source.cell('a', 't').value).toEqual(['y', 'z'])
		vm.undo()
		expect(stored(source)).toBe(was)
	})
})

describe('sub-items', () => {
	it('stay when their parent is deleted and show at the top; restoring the parent puts them back under it', () => {
		const { source, vm } = make({ subitems: { field: 'up' } })
		const was = stored(source)
		vm.removeRows(['a'])
		expect(source.rows).toEqual(['b', 'c', 'd'])
		expect(vm.rows).toContain('b')
		expect(vm.parentOf('b')).toBeNull()
		source.restoreRows(['a'])
		expect(stored(source)).toBe(was)
		expect(vm.parentOf('b')).toBe('a')
	})
	it('a sub-item restored after its parent was deleted for good shows at the top with its values', () => {
		const { source, vm } = make({ subitems: { field: 'up' } })
		vm.removeRows(['a', 'b'])
		source.purgeRows(['a'])
		source.restoreRows(['b'])
		expect(vm.rows).toContain('b')
		expect(source.cell('b', 't').value).toEqual(['z'])
	})
	it('go with a duplicated parent or stay with the first, but are never moved', () => {
		const { source, vm } = make({ subitems: { field: 'up' } })
		vm.duplicate(['a'])
		expect(source.cell('b', 'up').value).toEqual(['a'])
		expect(source.cell('c', 'up').value).toEqual(['b'])
	})
	it('a row can not go under its own sub-item, where neither would show', () => {
		const { source, vm } = make({ subitems: { field: 'up' } })
		const was = stored(source)
		vm.moveRowsBefore(['a'], null, undefined, undefined, { parent: 'c' })
		expect(stored(source)).toBe(was)
	})
	it('rows pointing at each other (from an import) still show', () => {
		const { source, vm } = make({ subitems: { field: 'up' } })
		source.write([{ row: 'a', field: 'up', value: ['c'] }])
		expect(vm.rows).toEqual(expect.arrayContaining(['a']))
	})
})

describe('actions reach only the rows that show', () => {
	it('select all, then a search, then delete leaves the rows the search hides', () => {
		const { source, vm } = make({ kind: 'table' })
		vm.sel.selectAllRows()
		vm.view.search = 'D'
		vm.removeRows(vm.rows.filter((r) => vm.sel.isRow(r)))
		expect(source.rows).toEqual(['a', 'b', 'c'])
	})
	it('select all with a filter and a folded group leaves the rest', () => {
		const { source, vm } = make({ kind: 'table', group: { field: 't', collapsed: ['z'] } })
		vm.sel.selectAllRows()
		vm.removeRows(vm.rows.filter((r) => vm.sel.isRow(r)))
		expect(source.rows).toEqual(['b'])
	})
	it('a range of values filled over a filtered view skips the rows between that it hides', () => {
		const { source, vm } = make({ kind: 'table', filters: [{ id: 'f', field: 'up', op: 'empty' }] as never })
		vm.sel.pick({ row: 'a', field: 't' })
		vm.sel.pick({ row: 'd', field: 't' }, true)
		vm.fillDown()
		expect(source.cell('d', 't').value).toEqual(['x', 'y'])
		expect(source.cell('b', 't').value).toEqual(['z'])
	})
})

describe('saved views', () => {
	const starters = () => [makeView(FIELDS(), { name: 'All' })]
	it('keep the rest when one of them can not be read', () => {
		const good = makeView(FIELDS(), { name: 'Mine' })
		localStorage.setItem('v', JSON.stringify({ all: [good, { name: 'from a later version' }], current: good.id }))
		const views = persistedViews('v', FIELDS, starters)
		flushSync()
		expect(views.all.map((v) => v.name)).toContain('Mine')
	})
	it('keep what can not be read as it was, in its place, through every save, and list it once it can', () => {
		const [a, b] = ['A', 'B'].map((name) => makeView(FIELDS(), { name }))
		const later = { name: 'from a later version', shape: { x: 1 } }
		localStorage.setItem('v', JSON.stringify({ all: [a, later, null, b], current: 'gone' }))
		const kept = () => JSON.parse(localStorage.getItem('v')!)
		const views = persistedViews('v', FIELDS, starters)
		flushSync()
		expect(views.view.name).toBe('A')
		views.add('table')
		views.view.name = 'New'
		flushSync()
		expect(kept().unread).toEqual([{ at: 1, view: later }, { at: 2, view: null }])
		const known = kept()
		Object.assign(known.unread[0].view, { id: 'later', kind: 'table' })
		localStorage.setItem('v', JSON.stringify(known))
		expect(persistedViews('v', FIELDS, starters).all.map((v) => v.name)).toEqual(['A', 'from a later version', 'B', 'New'])
	})
	it('that can not be read at all leave the first views to work in, and stay kept', () => {
		localStorage.setItem('v', JSON.stringify({ all: [{ name: 'later' }], current: 'x' }))
		const views = persistedViews('v', FIELDS, starters)
		flushSync()
		expect(views.view.name).toBe('All')
		expect(JSON.parse(localStorage.getItem('v')!).unread).toEqual([{ at: 0, view: { name: 'later' } }])
	})
	it('go back to the store with what could not be read', async () => {
		const [a, b] = ['A', 'B'].map((name) => makeView(FIELDS(), { name }))
		const later = { name: 'later' }
		const sent: unknown[][] = []
		const views = persistedViews('v', FIELDS, starters, { store: { load: async () => [a, later, b] as never, save: (all) => void sent.push(all) }, saveAfter: 0 })
		await vi.waitFor(() => expect(views.ready).toBe(true))
		flushSync()
		await new Promise((r) => setTimeout(r, 20))
		expect(sent).toEqual([])
		views.all[1].name = 'B2'
		flushSync()
		await vi.waitFor(() => expect(sent).toHaveLength(1))
		expect(sent[0]).toEqual([expect.objectContaining({ name: 'A' }), later, expect.objectContaining({ name: 'B2' })])
	})
	it('keep a layout this version does not have, and show the rows', () => {
		const v = { ...makeView(FIELDS(), { name: 'Mine' }), kind: 'gantt' as never }
		localStorage.setItem('v', JSON.stringify({ all: [v], current: v.id }))
		const views = persistedViews('v', FIELDS, starters)
		flushSync()
		const vm = new ViewModel(new MemorySource(FIELDS(), ROWS()), views.view)
		expect(vm.rows).toHaveLength(4)
		expect(views.view.kind).toBe('gantt')
	})
	it('a filter on a property that is gone hides no rows, and stays in the view', () => {
		const { vm } = make({ filters: [{ id: 'f', field: 'gone', op: 'is', value: 'x' }] as never, sorts: [{ field: 'gone', dir: 'asc' }], group: { field: 'gone', collapsed: [] } })
		expect(vm.rows).toHaveLength(4)
		expect(vm.view.filters).toHaveLength(1)
	})
	it.each([false, true])('a deleted view can be brought back, in its place, as it was and selected (drafts: %s)', (drafts) => {
		const views = persistedViews('v', FIELDS, () => ['All', 'An hour of setup', 'Last'].map((name) => makeView(FIELDS(), { name })), { drafts })
		const id = views.all[1].id
		views.select(id)
		views.view.sorts.push({ field: 'name', dir: 'desc' })
		const was = JSON.stringify([views.all, views.saved, views.changed?.(views.view)])
		const toaster = createToaster()
		deleteView(views, views.all[1], toaster)
		expect(views.all).toHaveLength(2)
		const toast = toaster.toasts.at(-1)!
		expect(toast.title).toBe('Deleted An hour of setup')
		toast.action!.onClick()
		toast.action!.onClick()
		expect(JSON.stringify([views.all, views.saved, views.changed?.(views.view)])).toBe(was)
		expect(views.current).toBe(id)
	})
	it('an app that keeps its own list is given the view back, and with no way to do that no Undo is offered', () => {
		let all = ['All', 'Mine'].map((name) => makeView(FIELDS(), { name }))
		const mine = all[1]
		const views: SavedViews = { get all() { return all }, select() {}, remove: (v) => (all = all.filter((x) => x.id !== v.id)) }
		const toaster = createToaster()
		deleteView(views, mine, toaster)
		expect(toaster.toasts.at(-1)!.action).toBeUndefined()
		all = [all[0], mine]
		deleteView({ ...views, get all() { return all }, restore: (v, at) => (all = all.toSpliced(at, 0, v)) }, mine, toaster)
		toaster.toasts.find((t) => t.action)!.action!.onClick()
		expect(all.map((v) => v.name)).toEqual(['All', 'Mine'])
	})
	it('a copy is its own: changing it leaves the first alone', () => {
		const views = persistedViews('v', FIELDS, starters)
		const was = JSON.stringify(views.all[0])
		views.duplicate!(views.all[0])
		views.view.sorts.push({ field: 'name', dir: 'desc' })
		views.view.fields[0].width = 999
		expect(JSON.stringify(views.all[0])).toBe(was)
	})
})

describe('the options list', () => {
	it('does not let two options have one name, where picking one would keep the other', async () => {
		const { source, vm } = oneField({ type: 'choice', options: [opt('a', 'Red'), opt('b', 'Blue')] }, 'b')
		render(ChoiceOptions, { vm, field: source.fields[1] })
		await fireEvent.dblClick(screen.getByTestId('option-pill-b'))
		const input = await screen.findByTestId('option-rename')
		await fireEvent.input(input, { target: { value: 'Red' } })
		await fireEvent.keyDown(input, { key: 'Enter' })
		await fireEvent.blur(input)
		expect(source.fields[1].options!.map((o) => o.label)).not.toEqual(['Red', 'Red'])
	})
})

describe('a property on the page, opened and left with nothing typed', () => {
	async function openPage(f: Partial<Field>, value: Value | undefined) {
		const { source } = oneField(f, value)
		const view = $state(makeView(source.fields, { kind: 'list' }))
		view.openIn = 'page'
		render(ViewHost, { props: { source, view, opened: 'one' } })
		const at = await screen.findByTestId('page-prop-f', {}, { timeout: 5000 })
		await fireEvent.click(at.querySelector('button') ?? at)
		return source
	}
	it.each([
		['a number past six decimals', { type: 'number' }, 0.1234567891],
		['a number shown whole', { type: 'number', decimals: 0 }, 2.75],
	] as [string, Partial<Field>, Value][])('%s', async (_, f, value) => {
		const source = await openPage(f, value)
		const input = await vi.waitFor(() => {
			const el = document.querySelector<HTMLInputElement>('input.dv-edit')
			if (!el) throw new Error('no editor')
			return el
		})
		await fireEvent.blur(input)
		expect(source.cell('one', 'f').value).toBe(value)
	})
	it('a value from a formula goes on following it', async () => {
		const source = await openPage({ type: 'number', formula: '5' }, undefined)
		expect(source.cell('one', 'f')).toMatchObject({ value: 5, origin: 'formula' })
		const input = await vi.waitFor(() => {
			const el = document.querySelector<HTMLInputElement>('input.dv-edit')
			if (!el) throw new Error('no editor')
			return el
		})
		await fireEvent.blur(input)
		expect(source.cell('one', 'f').origin).toBe('formula')
	})
	it('Esc after typing over a formula leaves it following the formula', async () => {
		const source = await openPage({ type: 'number', formula: '5' }, undefined)
		const input = await vi.waitFor(() => {
			const el = document.querySelector<HTMLInputElement>('input.dv-edit')
			if (!el) throw new Error('no editor')
			return el
		})
		await fireEvent.input(input, { target: { value: '7' } })
		await fireEvent.keyDown(input, { key: 'Escape' })
		expect(source.cell('one', 'f')).toMatchObject({ value: 5, origin: 'formula' })
	})
})
