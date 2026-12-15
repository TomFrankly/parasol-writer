// The calendar layout in a ViewHost: rows on their days, a bar across a start/end pair, Today and
// ‹ ›, Month / Week / 3 days / Day (the hours), Show weekends, "+N more", and no dragging or New on a read-only source.
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/svelte'
import { flushSync, tick } from 'svelte'
import ViewHost from '../ViewHost.svelte'
import { MemorySource } from '../sources/memory.svelte'
import { makeView, type Field } from '../core'
import { addDays, todayKey } from '@parasolui/ui/date-picker'
import { loadAll } from '../load-all'

// The layouts, the page's editor and the rich text field load on first use; these tests draw them at once.
beforeAll(loadAll)

afterEach(cleanup)

const FIELDS: Field[] = [
	{ id: 'plan', name: 'Plan', type: 'text', primary: true },
	{ id: 'start', name: 'Start', type: 'date' },
	{ id: 'end', name: 'End', type: 'date' },
]
const today = todayKey()
// The 10th of this month: a day well inside it, so a week either side stays in the month.
const mid = `${today.slice(0, 7)}-10`

function setup(rows: [string, string, string?][], opts: { readOnly?: boolean } = {}) {
	const source = new MemorySource(FIELDS, rows.map(([plan, start, end], i) => ({ id: `r${i}`, values: { plan, start, end: end ?? null } })))
	if (opts.readOnly) source.can.edit = false
	const view = $state(makeView(FIELDS, { kind: 'calendar' }))
	view.calendar = { field: 'start', end: 'end' }
	render(ViewHost, { source, view })
	return { source, view }
}
const dayCell = (day: string) => document.querySelector<HTMLElement>(`[data-day="${day}"]`)!

describe('Calendar layout', () => {
	it('shows this month with rows on their days', () => {
		setup([['Review', mid], ['Ship', addDays(mid, 2)]])
		expect(screen.getByTestId('calendar').dataset.span).toBe('month')
		expect(within(dayCell(mid)).getByText('Review')).toBeTruthy()
		expect(within(dayCell(addDays(mid, 2))).getByText('Ship')).toBeTruthy()
		expect(dayCell(today).classList.contains('today')).toBe(true)
	})

	it('runs a row with an end date across its days', () => {
		setup([['Offsite', mid, addDays(mid, 2)]])
		const slot = dayCell(mid).querySelector<HTMLElement>('.dv-cal-slot')!
		const start = new Date(Number(mid.slice(0, 4)), Number(mid.slice(5, 7)) - 1, 10).getDay()
		// It spans three days, or to the end of the week when the week ends sooner.
		expect(slot.style.getPropertyValue('--span')).toBe(String(Math.min(3, 7 - start)))
	})

	it('steps months with ‹ ›, comes back with Today, and switches to a week', async () => {
		const { view } = setup([['Review', mid]])
		const title = () => screen.getByTestId('calendar-title').textContent
		const now = title()
		await fireEvent.click(screen.getByTestId('calendar-next'))
		expect(title()).not.toBe(now)
		expect(document.querySelector(`[data-day="${mid}"]`)?.classList.contains('outside') ?? true).toBe(true)
		await fireEvent.click(screen.getByTestId('calendar-today'))
		expect(title()).toBe(now)
		view.calendar = { ...view.calendar, span: 'week' }
		flushSync()
		expect(screen.getByTestId('calendar-hours')).toBeTruthy()
		expect(screen.getAllByTestId('calendar-hours-day')).toHaveLength(7)
		expect(screen.getByLabelText('Next week')).toBeTruthy()
		view.calendar = { ...view.calendar, span: '3day' }
		flushSync()
		expect(screen.getAllByTestId('calendar-hours-day')).toHaveLength(3)
		expect(screen.getByLabelText('Next 3 days')).toBeTruthy()
		view.calendar = { ...view.calendar, span: 'day' }
		flushSync()
		expect(screen.getAllByTestId('calendar-hours-day')).toHaveLength(1)
	})

	it('puts timed rows in the hours, others in All day, and marks now on today', () => {
		const { view } = setup([['Standup', `${today}T09:30`, `${today}T10:15`], ['Offsite', today]])
		view.calendar = { ...view.calendar, span: 'day' }
		flushSync()
		const block = screen.getByText('Standup').closest<HTMLElement>('[data-row-id]')!
		expect(block.closest('[data-testid="calendar-hours-day"]')).toBeTruthy()
		// 9:30 at 48px an hour; 45 minutes long.
		expect(block.style.top).toBe('456px')
		expect(block.style.height).toBe('34px')
		expect(screen.getByText('Offsite').closest('[data-testid="calendar-allday"]')).toBeTruthy()
		expect(screen.getByTestId('calendar-now')).toBeTruthy()
	})

	it('Show weekends off leaves Saturdays and Sundays out', () => {
		const { view } = setup([['Review', mid]])
		view.calendar = { ...view.calendar, weekends: false }
		flushSync()
		const days = screen.getAllByTestId('calendar-day').map((d) => new Date(`${d.dataset.day}T12:00`).getDay())
		expect(days.length % 5).toBe(0)
		expect(days.some((d) => d === 0 || d === 6)).toBe(false)
	})

	it('says "+N more" when a day has more rows than room, and lists them', async () => {
		setup(Array.from({ length: 6 }, (_, i): [string, string] => [`Plan ${i + 1}`, mid]))
		const more = within(dayCell(mid)).getByTestId('calendar-more')
		expect(more.textContent).toMatch(/^\+\d+ more$/)
		await fireEvent.click(more)
		await tick()
		expect(screen.getAllByTestId('calendar-more-item')).toHaveLength(6)
	})

	it('offers New on a day when the source can add rows, and adds a row on that day', async () => {
		const { source } = setup([])
		await fireEvent.click(within(dayCell(mid)).getByTestId('calendar-add'))
		expect(source.rows).toHaveLength(1)
		expect(source.cell(source.rows[0], 'start').value).toBe(mid)
	})

	it('shows a read-only source the same way, with no New and no dragging', () => {
		setup([['Review', mid]], { readOnly: true })
		expect(within(dayCell(mid)).getByText('Review')).toBeTruthy()
		expect(screen.queryByTestId('calendar-add')).toBeNull()
		expect(screen.getByRole('grid').getAttribute('aria-readonly')).toBe('true')
		expect(document.querySelector('.dv-cal-item.draggable')).toBeNull()
	})

	// One-line titles fade (no word-boundary ellipsis), weekends are shaded, and the hours
	// open with the first hour's label clear of the All day strip.
	it('fades event titles on one line instead of clamping them at a word', () => {
		setup([['Collapse a group with a long name', mid]])
		const title = within(dayCell(mid)).getByTestId('title-text')
		expect(title.classList.contains('clamp')).toBe(false)
		expect(title.style.whiteSpace).toBe('nowrap')
		expect(title.style.textOverflow).toBe('clip')
	})

	it('shades Saturdays and Sundays, in the month and the hours', () => {
		const { view } = setup([['Review', mid]])
		const weekend = (el: HTMLElement) => [0, 6].includes(new Date(`${el.dataset.day ?? el.dataset.tgDay}T12:00`).getDay())
		const days = screen.getAllByTestId('calendar-day')
		expect(days.every((d) => d.classList.contains('weekend') === weekend(d))).toBe(true)
		view.calendar = { ...view.calendar, span: 'week' }
		flushSync()
		const cols = screen.getAllByTestId('calendar-hours-day')
		expect(cols.filter((c) => c.classList.contains('weekend'))).toHaveLength(2)
		expect(cols.every((c) => c.classList.contains('weekend') === weekend(c))).toBe(true)
	})

	it('opens the hours with room above the first hour for its label', async () => {
		const { view } = setup([['Review', mid]])
		view.calendar = { ...view.calendar, span: 'week' }
		flushSync()
		await tick()
		// No timed rows: 8 AM, an hour before (7 AM at 48px an hour), less 12px for the label.
		expect(document.querySelector<HTMLElement>('.dv-cal-scroll')!.scrollTop).toBe(7 * 48 - 12)
	})

	it('asks for a date property when the source has none', () => {
		const source = new MemorySource([FIELDS[0]], [{ id: 'a', values: { plan: 'x' } }])
		const view = $state(makeView([FIELDS[0]], { kind: 'calendar' }))
		render(ViewHost, { source, view })
		expect(screen.getByTestId('calendar-no-date')).toBeTruthy()
	})

	// The drag ghost lost the event's look and the source stayed bright.
	it('dims the event being dragged while its ghost moves, and brightens it on Esc', async () => {
		setup([['Review', mid]])
		const item = within(dayCell(mid)).getByTestId('calendar-item')
		const elementsFromPoint = document.elementsFromPoint
		document.elementsFromPoint = () => [dayCell(mid)]
		// jsdom lays nothing out, so the drag sits at the scroller's edge and scrolls it.
		const scrollBy = Element.prototype.scrollBy
		Element.prototype.scrollBy = () => {}
		const pt = (type: string, x: number, y: number) => Object.assign(new Event(type, { bubbles: true }), { clientX: x, clientY: y, button: 0 }) as PointerEvent
		item.dispatchEvent(pt('pointerdown', 10, 10))
		window.dispatchEvent(pt('pointermove', 40, 10))
		expect(item.classList.contains('parasol-lifted')).toBe(true)
		expect(document.querySelector('[data-testid="drag-ghost"]')?.textContent).toContain('Review')
		document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
		expect(item.classList.contains('parasol-lifted')).toBe(false)
		window.dispatchEvent(pt('pointerup', 40, 10))
		document.elementsFromPoint = elementsFromPoint
		Element.prototype.scrollBy = scrollBy
	})

	// A 10–12 drag with no End property made a 10–11 row while its ghost showed two hours.
	describe('a drag on an empty hour', () => {
		const pt = (type: string, y: number) => Object.assign(new Event(type, { bubbles: true }), { clientX: 5, clientY: y, button: 0 }) as PointerEvent
		// jsdom lays nothing out: the hours start at y 0, at 48px an hour.
		const HOUR = 48
		function drag(withEnd: boolean) {
			const source = new MemorySource(FIELDS, [])
			const view = $state(makeView(FIELDS, { kind: 'calendar' }))
			view.calendar = { field: 'start', end: withEnd ? 'end' : undefined, span: 'week' }
			render(ViewHost, { source, view })
			const scrollBy = Element.prototype.scrollBy
			Element.prototype.scrollBy = () => {}
			const col = screen.getAllByTestId('calendar-hours-day')[0]
			col.dispatchEvent(pt('pointerdown', 10 * HOUR))
			window.dispatchEvent(pt('pointermove', 11 * HOUR))
			window.dispatchEvent(pt('pointermove', 12 * HOUR))
			flushSync()
			const height = screen.getByTestId('calendar-ghost').style.height
			window.dispatchEvent(pt('pointerup', 12 * HOUR))
			flushSync()
			Element.prototype.scrollBy = scrollBy
			const row = source.rows[0]
			return { height, start: String(source.cell(row, 'start').value), end: source.cell(row, 'end').value }
		}

		it('makes a row as long as the drag with an End property', () => {
			const r = drag(true)
			expect(r.height).toBe(`${2 * HOUR - 2}px`)
			expect(r.start).toMatch(/T10:00/)
			expect(String(r.end)).toMatch(/T12:00/)
		})

		it('keeps its ghost an hour tall without one, as the row it makes', () => {
			const r = drag(false)
			expect(r.height).toBe(`${HOUR - 2}px`)
			expect(r.start).toMatch(/T10:00/)
			expect(r.end ?? null).toBeNull()
		})
	})
})

// The open event selected on its own keeps the open look (its border), not the selected
// fill, as an open row and an open card do; it is still selected (aria-selected).
describe('the open event', () => {
	it('is selected but drawn as the open one when it is the only one selected', async () => {
		const source = new MemorySource(FIELDS, [{ id: 'r0', values: { plan: 'Review', start: mid, end: null } }, { id: 'r1', values: { plan: 'Ship', start: addDays(mid, 1), end: null } }])
		const view = $state(makeView(FIELDS, { kind: 'calendar' }))
		view.calendar = { field: 'start', end: 'end' }
		render(ViewHost, { source, view, opened: 'r0' })
		await tick()
		const item = (id: string) => document.querySelector<HTMLElement>(`[data-testid="calendar-item"][data-row-id="${id}"]`)!
		// The first arrow puts the selection on the open event: it is selected alone.
		const cal = screen.getByTestId('calendar')
		await fireEvent.keyDown(cal, { key: 'ArrowDown' })
		await tick()
		expect(item('r0').getAttribute('aria-selected')).toBe('true')
		expect(item('r0').classList.contains('current')).toBe(true)
		expect(item('r0').classList.contains('on')).toBe(false)
		// It isn't drawn as selected anywhere else either: the other event is plain.
		expect(item('r1').classList.contains('on')).toBe(false)
	})
})

