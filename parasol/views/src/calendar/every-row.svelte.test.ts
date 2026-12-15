// What the calendar does with rows outside the days it shows: the sidebar lists them, the "No date"
// list holds only undated rows, the arrow keys and the sidebar go to them (the month following), a
// drag moves them with the rest of the selection, and a row changed in place moves on the calendar.
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/svelte'
import { flushSync, tick } from 'svelte'
import { addDays, todayKey } from '@parasolui/ui/date-picker'
import ViewHost from '../ViewHost.svelte'
import { MemorySource } from '../sources/memory.svelte'
import { makeView, type Field } from '../core'
import { loadAll } from '../load-all'

beforeAll(loadAll)
afterEach(cleanup)

const FIELDS: Field[] = [
	{ id: 'plan', name: 'Plan', type: 'text', primary: true },
	{ id: 'start', name: 'Start', type: 'date' },
	{ id: 'end', name: 'End', type: 'date' },
]
const mid = `${todayKey().slice(0, 7)}-10`
const farDay = addDays(mid, 800)

function setup(near: string, opts: { span?: 'week'; raw?: boolean } = {}) {
	const source = new MemorySource(
		FIELDS,
		[
			{ id: 'near', values: { plan: 'Near', start: near, end: null } },
			{ id: 'far', values: { plan: 'Far', start: `${farDay}T09:00`, end: null } },
			{ id: 'loose', values: { plan: 'Loose', start: null, end: null } },
		],
		opts.raw === false ? { raw: false } : {},
	)
	const view = $state(makeView(FIELDS, { kind: 'calendar' }))
	view.calendar = { field: 'start', end: 'end', ...(opts.span ? { span: opts.span } : {}) }
	render(ViewHost, { source, view })
	flushSync()
	return { source, view }
}
const dayCell = (day: string) => document.querySelector<HTMLElement>(`[data-day="${day}"]`)
const title = () => screen.getByTestId('calendar-title').textContent
const farMonth = () => new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric' }).format(new Date(`${farDay}T12:00`))
const key = (k: string, mods: KeyboardEventInit = {}) => fireEvent.keyDown(screen.getByTestId('calendar'), { key: k, ...mods })
const pt = (type: string, x: number, y: number) => Object.assign(new Event(type, { bubbles: true }), { clientX: x, clientY: y, button: 0 }) as PointerEvent

describe('calendar rows outside the days shown', () => {
	it('lists them in the sidebar, and only undated rows under No date', async () => {
		setup(mid)
		await fireEvent.click(screen.getByTestId('calendar-sidebar-toggle'))
		const listed = screen.getAllByTestId('calendar-sidebar-item').map((el) => el.dataset.listId)
		expect(listed).toEqual(['near', 'far', 'loose'])
		const noDate = screen.getByText('No date').closest('section')!
		expect(within(noDate).getAllByTestId('calendar-sidebar-item').map((el) => el.dataset.listId)).toEqual(['loose'])
	})

	it('goes to a row in another month from the sidebar', async () => {
		setup(mid)
		await fireEvent.click(screen.getByTestId('calendar-sidebar-toggle'))
		const far = screen.getAllByTestId('calendar-sidebar-item').find((el) => el.dataset.listId === 'far')!
		await fireEvent.click(far)
		await tick()
		expect(title()).toBe(farMonth())
		expect(within(dayCell(farDay)!).getByText('Far')).toBeTruthy()
	})

	it('steps to it with the arrow keys, and the month follows', async () => {
		setup(mid)
		const near = within(dayCell(mid)!).getByTestId('calendar-item')
		near.dispatchEvent(Object.assign(new Event('pointerdown', { bubbles: true }), { button: 0, metaKey: true }))
		flushSync()
		await key('ArrowRight')
		flushSync()
		expect(document.querySelector('[data-row-id="far"]')?.getAttribute('aria-selected')).toBe('true')
		expect(title()).toBe(farMonth())
	})

	it('moves a selected row outside the days shown with the one dragged, in the month', async () => {
		const { source } = setup(mid)
		const elementsFromPoint = document.elementsFromPoint
		const scrollBy = Element.prototype.scrollBy
		Element.prototype.scrollBy = () => {}
		try {
			await key('a', { metaKey: true })
			flushSync()
			document.elementsFromPoint = () => [dayCell(mid)!]
			const near = within(dayCell(mid)!).getByTestId('calendar-item')
			near.dispatchEvent(pt('pointerdown', 10, 10))
			document.elementsFromPoint = () => [dayCell(addDays(mid, 1))!]
			window.dispatchEvent(pt('pointermove', 60, 10))
			window.dispatchEvent(pt('pointerup', 60, 10))
			flushSync()
		} finally {
			document.elementsFromPoint = elementsFromPoint
			Element.prototype.scrollBy = scrollBy
		}
		expect(source.cell('near', 'start').value).toBe(addDays(mid, 1))
		expect(source.cell('far', 'start').value).toBe(`${addDays(farDay, 1)}T09:00`)
		expect(source.cell('loose', 'start').value).toBe(null)
	})

	it('moves a selected row outside the days shown with the one dragged, in the hours', async () => {
		const HOUR = 48
		// The week opens on today's, so the row is on today: the 10th is in another week most days.
		const day = todayKey()
		const { source } = setup(`${day}T10:00`, { span: 'week' })
		const scrollBy = Element.prototype.scrollBy
		Element.prototype.scrollBy = () => {}
		try {
			await key('a', { metaKey: true })
			flushSync()
			const block = screen.getByTestId('calendar-hours').querySelector<HTMLElement>('[data-testid="calendar-item"]')!
			block.dispatchEvent(pt('pointerdown', 5, 10 * HOUR))
			window.dispatchEvent(pt('pointermove', 5, 11 * HOUR))
			window.dispatchEvent(pt('pointerup', 5, 11 * HOUR))
			flushSync()
		} finally {
			Element.prototype.scrollBy = scrollBy
		}
		expect(source.cell('near', 'start').value).toBe(`${day}T11:00`)
		expect(source.cell('far', 'start').value).toBe(`${farDay}T10:00`)
	})

	it('shows a repeated id where its cell says, as the rest of the view reads it', () => {
		const source = new MemorySource(FIELDS, [
			{ id: 'twice', values: { plan: 'Twice', start: mid, end: null } },
			{ id: 'twice', values: { plan: 'Twice', start: null, end: null } },
		])
		const view = $state(makeView(FIELDS, { kind: 'calendar' }))
		view.calendar = { field: 'start' }
		render(ViewHost, { source, view })
		flushSync()
		// Its cell has no date, so it isn't on the calendar.
		expect(source.cell('twice', 'start').value).toBe(null)
		expect(document.querySelectorAll('[data-testid="calendar-item"]')).toHaveLength(0)
	})

	it('follows an edit, its undo and its redo while open', () => {
		const { source } = setup(mid)
		const day = addDays(mid, 1)
		const drawn = () => within(dayCell(day)!).queryByText('Far')
		expect(drawn()).toBeNull()
		source.write([{ row: 'far', field: 'start', value: day }])
		flushSync()
		expect(drawn()).toBeTruthy()
		source.undo()
		flushSync()
		expect(drawn()).toBeNull()
		source.redo()
		flushSync()
		expect(drawn()).toBeTruthy()
	})

	it('moves a row changed in place on a deep-state source', () => {
		const { source } = setup(mid, { raw: false })
		expect(dayCell(addDays(mid, 1))!.textContent).not.toContain('Far')
		source.data[1].values.start = addDays(mid, 1)
		flushSync()
		expect(within(dayCell(addDays(mid, 1))!).getByText('Far')).toBeTruthy()
	})
})
