// The arrow keys follow the layout. In a gallery ↓ ↑ go to the card below or above; on a
// board ← → go to the next column; in a calendar month ↓ goes to the same weekday next week.
// Shift+arrow grows the selection one more each press.
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render } from '@testing-library/svelte'
import { tick } from 'svelte'
import ViewHost from './ViewHost.svelte'
import { MemorySource } from './sources/memory.svelte'
import { makeView, type Field } from './core'
import { ViewModel } from './view-model.svelte'
import { itemKey, lineStep } from './parts/items'
import { calendarArrow, eventsOf } from './calendar/place'
import { addDays, todayKey } from '@parasolui/ui/date-picker'
import { loadAll } from './load-all'

// The layouts, the page's editor and the rich text field load on first use; these tests draw them at once.
beforeAll(loadAll)

const FIELDS: Field[] = [
	{ id: 'name', name: 'Name', type: 'text', primary: true },
	{ id: 'status', name: 'Status', type: 'choice', options: [{ id: 'todo', label: 'To do' }, { id: 'done', label: 'Done' }] },
]
const ROWS = Array.from({ length: 7 }, (_, i) => ({ id: `r${i}`, values: { name: `Card ${i}`, status: i < 4 ? 'todo' : 'done' } }))

afterEach(() => {
	cleanup()
	vi.restoreAllMocks()
})

describe('lineStep', () => {
	const lines = [['a', 'b', 'c'], ['d', 'e', 'f'], ['g']]
	it('goes to the item at the same place on the next or previous line', () => {
		expect(lineStep(lines, 'b', 1)).toBe('e')
		expect(lineStep(lines, 'e', -1)).toBe('b')
	})
	it('takes the last item of a shorter line, and stays put on the first or last line', () => {
		expect(lineStep(lines, 'f', 1)).toBe('g')
		expect(lineStep(lines, 'g', 1)).toBe('g')
		expect(lineStep(lines, 'a', -1)).toBe('a')
	})
	it('skips empty lines, and says nothing for an item on no line', () => {
		expect(lineStep([['a', 'b'], [], ['c', 'd']], 'b', 1)).toBe('d')
		expect(lineStep(lines, 'z', 1)).toBeUndefined()
	})
})

describe('a gallery', () => {
	async function gallery() {
		// Wide enough for three medium cards a line: (inner + gap) / (240 + gap).
		vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(function (this: HTMLElement) {
			return this.classList.contains('dv-gallery') ? 760 : 0
		})
		const s = new MemorySource(structuredClone(FIELDS), structuredClone(ROWS))
		render(ViewHost, { source: s, view: makeView(s.fields, { kind: 'gallery' }) })
		await tick()
		await tick()
		const el = document.querySelector<HTMLElement>('[data-testid="gallery"]')!
		const press = async (key: string, shiftKey = false) => {
			await fireEvent.keyDown(el, { key, shiftKey })
			await tick()
		}
		const picked = () => [...document.querySelectorAll<HTMLElement>('[data-row-id][aria-selected="true"]')].map((c) => c.dataset.rowId)
		return { press, picked }
	}

	it('↓ goes to the card below and ↑ back up; → goes across', async () => {
		const { press, picked } = await gallery()
		expect(document.querySelectorAll('.dv-line')[0].querySelectorAll('[data-row-id]').length).toBe(3)
		await press('ArrowDown')
		expect(picked()).toEqual(['r0'])
		await press('ArrowRight')
		expect(picked()).toEqual(['r1'])
		await press('ArrowDown')
		expect(picked()).toEqual(['r4'])
		// The last line has one card: ↓ goes to it, then stays.
		await press('ArrowDown')
		expect(picked()).toEqual(['r6'])
		await press('ArrowDown')
		expect(picked()).toEqual(['r6'])
		await press('ArrowUp')
		expect(picked()).toEqual(['r3'])
	})
})

describe('a board', () => {
	it('← → go to the card beside in the next column; ↓ stops at the end of a column', () => {
		const s = new MemorySource(structuredClone(FIELDS), structuredClone(ROWS))
		const view = makeView(s.fields, { kind: 'board' })
		view.group = { field: 'status', collapsed: [] }
		render(ViewHost, { source: s, view })
		const el = document.querySelector<HTMLElement>('[data-testid="board"]')!
		const press = (key: string) => fireEvent.keyDown(el, { key })
		const picked = () => [...document.querySelectorAll<HTMLElement>('[data-row-id][aria-selected="true"]')].map((c) => c.dataset.rowId)
		return (async () => {
			await tick()
			await press('ArrowDown')
			await press('ArrowDown')
			expect(picked()).toEqual(['r1'])
			await press('ArrowRight')
			expect(picked()).toEqual(['r5'])
			await press('ArrowDown')
			await press('ArrowDown')
			expect(picked()).toEqual(['r6'])
			await press('ArrowLeft')
			expect(picked()).toEqual(['r2'])
		})()
	})
})

describe('a calendar', () => {
	// Sunday-start weeks: 2026-11-01 is a Sunday.
	const days: Record<string, string> = { a: '2026-11-03', b: '2026-11-05', c: '2026-11-10', d: '2026-11-12', e: '2026-11-26' }
	const events = eventsOf(Object.keys(days), (r) => days[r], 'when', null)
	const go = (from: string, key: string, span: 'month' | 'week' = 'month') => calendarArrow(events, from, key, span, 0)

	it('in a month, ↓ goes to the same weekday next week, skipping empty weeks', () => {
		expect(go('a', 'ArrowDown')).toBe('c')
		expect(go('b', 'ArrowDown')).toBe('d')
		expect(go('d', 'ArrowDown')).toBe('e')
		expect(go('c', 'ArrowUp')).toBe('a')
		expect(go('e', 'ArrowDown')).toBe('e')
	})
	it('in a month, ← → go by date', () => {
		expect(go('b', 'ArrowRight')).toBe('c')
		expect(go('c', 'ArrowLeft')).toBe('b')
	})
	it('in the month view, ↓ selects the event a week on', async () => {
		const mid = `${todayKey().slice(0, 7)}-10`
		const fields: Field[] = [{ id: 'plan', name: 'Plan', type: 'text', primary: true }, { id: 'start', name: 'Start', type: 'date' }]
		// In view order the event two days on comes before the one a week on.
		const rows = [['First', mid], ['Two days on', addDays(mid, 2)], ['A week on', addDays(mid, 7)]].map(([plan, start], i) => ({ id: `c${i}`, values: { plan, start } }))
		const view = makeView(fields, { kind: 'calendar' })
		view.calendar = { field: 'start' }
		render(ViewHost, { source: new MemorySource(fields, rows), view })
		await tick()
		const el = document.querySelector<HTMLElement>('[data-testid="calendar"]')!
		const picked = () => [...el.querySelectorAll<HTMLElement>('[data-row-id][aria-selected="true"]')].map((c) => c.dataset.rowId)
		await fireEvent.keyDown(el, { key: 'ArrowDown' })
		expect(picked()).toEqual(['c0'])
		await fireEvent.keyDown(el, { key: 'ArrowDown' })
		expect(picked()).toEqual(['c2'])
	})
	it('in the hours, ← → go to the next day with events', () => {
		expect(go('a', 'ArrowRight', 'week')).toBe('b')
	})
})

describe('Shift+arrow', () => {
	it('grows the selection one more with each press', () => {
		const s = new MemorySource(structuredClone(FIELDS), structuredClone(ROWS))
		const vm = new ViewModel(s, makeView(s.fields, { kind: 'list' }))
		const key = (k: string, shiftKey = false) => new KeyboardEvent('keydown', { key: k, shiftKey })
		itemKey(key('ArrowDown'), vm)
		itemKey(key('ArrowDown', true), vm)
		itemKey(key('ArrowDown', true), vm)
		expect(vm.sel.rows).toEqual(['r0', 'r1', 'r2'])
		itemKey(key('ArrowUp', true), vm)
		expect(vm.sel.rows).toEqual(['r0', 'r1'])
	})
})

describe('a plain arrow', () => {
	const key = (k: string) => new KeyboardEvent('keydown', { key: k })
	const model = (n = ROWS.length) => {
		const rows = Array.from({ length: n }, (_, i) => ({ id: `r${i}`, values: { name: `Card ${i}`, status: 'todo' } }))
		const s = new MemorySource(structuredClone(FIELDS), rows)
		return new ViewModel(s, makeView(s.fields, { kind: 'list' }))
	}

	it('steps out past the selection’s end in the view’s order, however the rows were picked', () => {
		const vm = model()
		vm.sel.pickRow('r4')
		vm.sel.pickRow('r1', 'toggle')
		itemKey(key('ArrowDown'), vm)
		expect(vm.sel.rows).toEqual(['r5'])
		vm.sel.pickRow('r4')
		vm.sel.pickRow('r1', 'toggle')
		itemKey(key('ArrowUp'), vm)
		expect(vm.sel.rows).toEqual(['r0'])
	})

	it('does the same with more selected than it looks up one by one', () => {
		const vm = model(30)
		vm.sel.rows = ['r20', 'r3', 'r11', 'r5', 'r7', 'r9', 'r13', 'r15', 'r17', 'r2']
		itemKey(key('ArrowDown'), vm)
		expect(vm.sel.rows).toEqual(['r21'])
		vm.sel.rows = ['r20', 'r3', 'r11', 'r5', 'r7', 'r9', 'r13', 'r15', 'r17', 'r2']
		itemKey(key('ArrowUp'), vm)
		expect(vm.sel.rows).toEqual(['r1'])
	})

	// A step costs the selection, not the source: `isRow` is a reactive read, too slow to ask of every row.
	it('reads the selection, not every row of the view', () => {
		const vm = model(5000)
		vm.sel.pickRow('r10')
		const isRow = vi.spyOn(vm.sel, 'isRow')
		for (let i = 0; i < 5; i++) itemKey(key('ArrowDown'), vm)
		expect(vm.sel.rows).toEqual(['r15'])
		expect(isRow.mock.calls.length).toBeLessThan(100)
	})
})
