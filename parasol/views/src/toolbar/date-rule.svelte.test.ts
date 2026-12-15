// A date rule in its chip's editor (DateRuleValue): one list to pick a named day from or type a
// date into, the month under it, "is relative to today" built from its parts, and "is between"
// two days. Every path ends in the rule's value, the chip's words and the rows the rule keeps.
import '@testing-library/jest-dom/vitest'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/svelte'
import { flushSync } from 'svelte'
import ViewHost from '../ViewHost.svelte'
import { MemorySource } from '../sources/memory.svelte'
import { makeView, runQuery, type Field, type ViewConfig } from '../core'
import { loadAll } from '../load-all'

beforeAll(loadAll)
vi.setConfig({ testTimeout: 30_000 })
afterEach(() => {
	cleanup()
	vi.useRealTimers()
})

// Friday Dec 4 2026, at noon: only Date is faked, so the editor's timers run as they do.
const NOW = new Date(2026, 11, 4, 12)
const clock = () => {
	vi.useFakeTimers({ toFake: ['Date'] })
	vi.setSystemTime(NOW)
}
const FIELDS: Field[] = [
	{ id: 'task', name: 'Task', type: 'text', primary: true },
	{ id: 'due', name: 'Due', type: 'date' },
	{ id: 'status', name: 'Status', type: 'choice', options: [{ id: 'open', label: 'Open' }] },
]
const ROWS = [
	{ id: 'old', values: { task: 'Old', due: '2025-06-01' } },
	{ id: 'month', values: { task: 'A month ago', due: '2026-11-04' } },
	{ id: 'week', values: { task: 'A week ago', due: '2026-11-27' } },
	{ id: 'yday', values: { task: 'Yesterday', due: '2026-12-03' } },
	{ id: 'today', values: { task: 'Today', due: '2026-12-04' } },
	{ id: 'tmrw', values: { task: 'Tomorrow', due: '2026-12-05' } },
	{ id: 'd9', values: { task: 'The ninth', due: '2026-12-09' } },
	{ id: 'next', values: { task: 'Next month', due: '2027-01-04' } },
	{ id: 'none', values: { task: 'No date', due: null } },
]
const ALL = ROWS.map((r) => r.id)

async function open(op: string, value: string | null = null) {
	clock()
	const view: ViewConfig = $state(makeView(FIELDS, { filters: [{ id: 'r', field: 'due', op, value }] }))
	const source = new MemorySource(structuredClone(FIELDS), structuredClone(ROWS))
	render(ViewHost, { source, view })
	await fireEvent.click(screen.getByTestId('panel-filter'))
	const chip = screen.getByTestId('filter-chip')
	await fireEvent.click(chip)
	const editor = await screen.findByTestId('filter-chip-editor')
	// The kit's date panel loads the first time a date rule is edited.
	await within(editor).findByTestId('date-panel')
	const rule = () => view.filters[0] as { op: string; value?: unknown }
	return { view, chip, editor, rule, rows: () => runQuery(source, view).rows, date: () => within(editor).getByTestId('filter-date') }
}
type Opened = Awaited<ReturnType<typeof open>>
const option = (el: HTMLElement) => el.closest('[role="option"]') as HTMLElement
/** Opens the list and types into its field. */
async function type(o: Opened, text: string) {
	if (!screen.queryByRole('combobox', { name: 'Values' })) await fireEvent.click(within(o.editor).getByTestId('filter-value-choice'))
	const field = (await screen.findByRole('combobox', { name: 'Values' })) as HTMLInputElement
	await fireEvent.input(field, { target: { value: text } })
	return field
}
const listed = () => within(screen.getByRole('listbox', { name: 'Values' })).queryAllByRole('option').map((x) => x.textContent?.trim())
async function setOp(o: Opened, label: string) {
	await fireEvent.click(within(o.editor).getByTestId('filter-op'))
	await fireEvent.click(option(within(await screen.findByRole('listbox', { name: 'Tests' })).getByText(label)))
	flushSync()
}
async function pickFrom(o: Opened, trigger: string, item: string) {
	await fireEvent.click(within(o.editor).getByTestId(trigger))
	await fireEvent.click(option(await screen.findByTestId(item)))
	flushSync()
}
const dayCell = (o: Opened, n: number) => within(o.date()).getAllByTestId('date-day').find((d) => d.textContent?.trim() === String(n) && !d.hasAttribute('data-outside-month'))!

describe('a day: one list to pick from or type into', () => {
	it('starts as "Select or type a date…" over the month, with no second field and no browser date field', async () => {
		const o = await open('is')
		expect(within(o.editor).getByTestId('filter-value-choice')).toHaveTextContent('Select or type a date…')
		expect(o.chip).toHaveTextContent('Due')
		expect(o.chip).not.toHaveTextContent(':')
		await waitFor(() => expect(within(o.date()).getByTestId('date-month')).toHaveTextContent('December 2026'))
		// The month has no typed field of its own: the list is the one field.
		expect(within(o.editor).queryByTestId('date-input-start')).toBeNull()
		expect(document.querySelector('input[type="date"]')).toBeNull()
		expect(o.rows()).toEqual(ALL)
	})

	it('lists the named days and filters them as you type', async () => {
		const o = await open('is')
		const field = await type(o, '')
		expect(field.placeholder).toBe('Select or type a date…')
		expect(listed()).toEqual(['Today', 'Tomorrow', 'Yesterday', 'One week ago', 'One week from now', 'One month ago', 'One month from now'])
		await type(o, 'week')
		expect(listed()).toEqual(['One week ago', 'One week from now'])
		await type(o, 'MONTH A')
		expect(listed()).toEqual(['One month ago'])
	})

	it('a named day is the rule\'s value by name, shows on the month and says it moves with the calendar', async () => {
		const o = await open('is')
		await pickFrom(o, 'filter-value-choice', 'filter-value-yesterday')
		expect(o.rule()).toMatchObject({ op: 'is', value: 'yesterday' })
		expect(o.chip).toHaveTextContent('Due: Yesterday')
		expect(within(o.editor).getByTestId('filter-value-choice')).toHaveTextContent('Yesterday')
		expect(o.date()).toHaveAttribute('data-value', '2026-12-03')
		expect(dayCell(o, 3)).toHaveAttribute('data-picked')
		expect(within(o.editor).getByTestId('filter-relative-note')).toHaveTextContent('Filter will update with the current date')
		expect(o.rows()).toEqual(['yday'])
	})

	it('a named day in another month turns the month to it', async () => {
		const o = await open('is')
		await pickFrom(o, 'filter-value-choice', 'filter-value-one_month_ago')
		expect(o.date()).toHaveAttribute('data-value', '2026-11-04')
		await waitFor(() => expect(within(o.date()).getByTestId('date-month')).toHaveTextContent('November 2026'))
		expect(o.rows()).toEqual(['month'])
	})

	it.each([
		['2026-12-09', '2026-12-09'],
		['12/9/2026', '2026-12-09'],
		['dec 9', '2026-12-09'],
		['Dec 9, 2026', '2026-12-09'],
		['december 9 2026', '2026-12-09'],
		['in 5 days', '2026-12-09'],
		['next month', '2027-01-04'],
		['jan 4 2027', '2027-01-04'],
	])('reads "%s" typed in the list as a date to pick', async (text, day) => {
		const o = await open('is')
		await type(o, text)
		const typed = await screen.findByTestId('filter-value-typed')
		await fireEvent.click(option(typed))
		flushSync()
		expect(o.rule()).toMatchObject({ value: day })
		expect(o.date()).toHaveAttribute('data-value', day)
		// A typed date is fixed: it doesn't move with the calendar.
		expect(within(o.editor).queryByTestId('filter-relative-note')).toBeNull()
		expect(o.rows()).toEqual([day === '2026-12-09' ? 'd9' : 'next'])
	})

	it('a typed date shows as the chip\'s and the button\'s words, and turns the month to it', async () => {
		const o = await open('is')
		await type(o, 'jan 4 2027')
		const typed = await screen.findByTestId('filter-value-typed')
		expect(typed).toHaveTextContent('Jan 4, 2027')
		await fireEvent.click(option(typed))
		flushSync()
		expect(o.chip).toHaveTextContent('Due: Jan 4, 2027')
		expect(within(o.editor).getByTestId('filter-value-choice')).toHaveTextContent('Jan 4, 2027')
		await waitFor(() => expect(within(o.date()).getByTestId('date-month')).toHaveTextContent('January 2027'))
		expect(dayCell(o, 4)).toHaveAttribute('data-picked')
	})

	it('a word that is both a named day and a date offers both, the named one first', async () => {
		const o = await open('is')
		await type(o, 'tomorrow')
		await screen.findByTestId('filter-value-typed')
		expect(listed()).toEqual(['Tomorrow', 'Dec 5, 2026'])
		// Enter takes the first: the day by name, which moves with the calendar.
		await fireEvent.keyDown(screen.getByRole('combobox', { name: 'Values' }), { key: 'Enter' })
		flushSync()
		expect(o.rule()).toMatchObject({ value: 'tomorrow' })
	})

	it('Enter picks a typed date from the keyboard', async () => {
		const o = await open('before')
		const field = await type(o, 'dec 9')
		await screen.findByTestId('filter-value-typed')
		await fireEvent.keyDown(field, { key: 'Enter' })
		flushSync()
		expect(o.rule()).toMatchObject({ op: 'before', value: '2026-12-09' })
		expect(o.chip).toHaveTextContent('Due is before Dec 9, 2026')
		expect(o.rows()).toEqual(['old', 'month', 'week', 'yday', 'today', 'tmrw'])
	})

	it('text that is no date lists nothing and says what to type; the rule is left alone', async () => {
		const o = await open('is', 'today')
		for (const text of ['zzz', 'not a date', '99/99/9999', '   ']) {
			await type(o, text)
			if (text.trim()) expect(listed()).toEqual([])
			expect(screen.queryByTestId('filter-value-typed')).toBeNull()
		}
		await type(o, 'zzz')
		expect(screen.getByText('Type a date like Dec 9, or tomorrow')).toBeInTheDocument()
		await fireEvent.keyDown(screen.getByRole('combobox', { name: 'Values' }), { key: 'Enter' })
		flushSync()
		expect(o.rule()).toMatchObject({ value: 'today' })
		expect(o.rows()).toEqual(['today'])
	})

	it('the list opens empty each time, whatever was typed before', async () => {
		const o = await open('is')
		await type(o, 'dec 9')
		await fireEvent.click(option(await screen.findByTestId('filter-value-typed')))
		flushSync()
		await fireEvent.click(within(o.editor).getByTestId('filter-value-choice'))
		const field = (await screen.findByRole('combobox', { name: 'Values' })) as HTMLInputElement
		expect(field.value).toBe('')
		expect(listed()).toHaveLength(7)
	})

	it('a day picked on the month is the date, fixed, and the list\'s button says it', async () => {
		const o = await open('is', 'today')
		expect(dayCell(o, 4)).toHaveAttribute('data-picked')
		await fireEvent.click(dayCell(o, 9))
		flushSync()
		expect(o.rule()).toMatchObject({ value: '2026-12-09' })
		expect(o.chip).toHaveTextContent('Due: Dec 9, 2026')
		expect(within(o.editor).getByTestId('filter-value-choice')).toHaveTextContent('Dec 9, 2026')
		expect(within(o.editor).queryByTestId('filter-relative-note')).toBeNull()
		expect(o.rows()).toEqual(['d9'])
		// The editor stays open after a pick: the rule can still be changed.
		expect(screen.getByTestId('filter-chip-editor')).toBeInTheDocument()
	})

	it('each day test compares with the picked day its own way', async () => {
		const o = await open('is', '2026-12-04')
		const want: [string, string[]][] = [
			['is before', ['old', 'month', 'week', 'yday']],
			['is after', ['tmrw', 'd9', 'next']],
			['is on or before', ['old', 'month', 'week', 'yday', 'today']],
			['is on or after', ['today', 'tmrw', 'd9', 'next']],
			['is', ['today']],
		]
		for (const [label, rows] of want) {
			await setOp(o, label)
			// A day stays the rule's value from one day test to the next.
			expect(o.rule()).toMatchObject({ value: '2026-12-04' })
			expect(o.rows()).toEqual(rows)
		}
		expect(o.chip).toHaveTextContent('Due: Dec 4, 2026')
		await setOp(o, 'is on or after')
		expect(o.chip).toHaveTextContent('Due is on or after Dec 4, 2026')
	})
})

describe('"is relative to today": This, Past or Next, how many, and a unit', () => {
	it('starts with nothing picked and filters nothing', async () => {
		const o = await open('within')
		expect(within(o.editor).getByTestId('filter-span-dir')).toHaveTextContent('Pick…')
		expect(within(o.editor).getByTestId('filter-span-unit')).toHaveTextContent('Pick…')
		expect(within(o.editor).queryByTestId('filter-span-count')).toBeNull()
		expect(within(o.editor).queryByTestId('filter-value-choice')).toBeNull()
		expect(o.rows()).toEqual(ALL)
		expect(o.chip).toHaveTextContent('Due')
	})

	it('This takes a unit and no count: this week is Sunday to Saturday', async () => {
		const o = await open('within')
		await pickFrom(o, 'filter-span-dir', 'filter-span-dir-this')
		expect(o.rule()).toMatchObject({ value: 'this_week' })
		expect(within(o.editor).queryByTestId('filter-span-count')).toBeNull()
		expect(o.chip).toHaveTextContent('Due: This week')
		expect(o.date()).toHaveAttribute('data-value', '2026-11-29')
		expect(o.date()).toHaveAttribute('data-end', '2026-12-05')
		expect(o.rows()).toEqual(['yday', 'today', 'tmrw'])
		await pickFrom(o, 'filter-span-unit', 'filter-span-unit-day')
		expect(o.rule()).toMatchObject({ value: 'this_day' })
		expect(o.chip).toHaveTextContent('Due: Today')
		expect(o.rows()).toEqual(['today'])
		await pickFrom(o, 'filter-span-unit', 'filter-span-unit-month')
		expect(o.rule()).toMatchObject({ value: 'this_month' })
		expect(o.rows()).toEqual(['yday', 'today', 'tmrw', 'd9'])
		await pickFrom(o, 'filter-span-unit', 'filter-span-unit-year')
		expect(o.rule()).toMatchObject({ value: 'this_year' })
		expect(o.rows()).toEqual(['month', 'week', 'yday', 'today', 'tmrw', 'd9'])
	})

	it('Past and Next take a count: 1 week first, then what is typed, with the unit in the plural', async () => {
		const o = await open('within')
		await pickFrom(o, 'filter-span-dir', 'filter-span-dir-past')
		expect(o.rule()).toMatchObject({ value: 'past_week' })
		const count = () => within(o.editor).getByTestId('filter-span-count') as HTMLInputElement
		expect(count()).toHaveValue(1)
		expect(within(o.editor).getByTestId('filter-span-unit')).toHaveTextContent(/^week$/)
		expect(o.rows()).toEqual(['week', 'yday', 'today'])
		await fireEvent.input(count(), { target: { value: '5' } })
		flushSync()
		expect(o.rule()).toMatchObject({ value: 'past:5:week' })
		expect(within(o.editor).getByTestId('filter-span-unit')).toHaveTextContent('weeks')
		expect(o.chip).toHaveTextContent('Due: Past 5 weeks')
		expect(o.rows()).toEqual(['month', 'week', 'yday', 'today'])
		await pickFrom(o, 'filter-span-unit', 'filter-span-unit-day')
		expect(o.rule()).toMatchObject({ value: 'past:5:day' })
		expect(o.rows()).toEqual(['yday', 'today'])
		// Next keeps the count and the unit.
		await pickFrom(o, 'filter-span-dir', 'filter-span-dir-next')
		expect(o.rule()).toMatchObject({ value: 'next:5:day' })
		expect(o.chip).toHaveTextContent('Due: Next 5 days')
		expect(o.rows()).toEqual(['today', 'tmrw', 'd9'])
		await fireEvent.input(count(), { target: { value: '1' } })
		await pickFrom(o, 'filter-span-unit', 'filter-span-unit-month')
		expect(o.rule()).toMatchObject({ value: 'next_month' })
		expect(o.rows()).toEqual(['today', 'tmrw', 'd9', 'next'])
	})

	it('a count that is no whole number from 1 up changes nothing, and the field shows the count again on leaving', async () => {
		const o = await open('within', 'past:3:week')
		const count = within(o.editor).getByTestId('filter-span-count') as HTMLInputElement
		expect(count).toHaveValue(3)
		for (const bad of ['', '0', '-2', '1.5', 'abc', '10000', '1e9']) {
			await fireEvent.input(count, { target: { value: bad } })
			flushSync()
			expect(o.rule()).toMatchObject({ value: 'past:3:week' })
		}
		await fireEvent.blur(count)
		expect(count).toHaveValue(3)
		await fireEvent.input(count, { target: { value: '9999' } })
		flushSync()
		expect(o.rule()).toMatchObject({ value: 'past:9999:week' })
	})

	it('shows the days the span covers on the month, which takes no pick', async () => {
		const o = await open('within', 'this_week')
		const panel = within(o.date()).getByTestId('date-panel')
		expect(panel).toHaveAttribute('data-readonly')
		expect(within(o.date()).queryByTestId('date-today')).toBeNull()
		expect(within(o.date()).queryByTestId('date-input-start')).toBeNull()
		// The week began on Nov 29; the month shown is today's, with the band from its first day to Dec 5.
		await waitFor(() => expect(within(o.date()).getByTestId('date-month')).toHaveTextContent('December 2026'))
		expect(dayCell(o, 1).closest('[data-in-range]')).not.toBeNull()
		expect(dayCell(o, 5).closest('[data-range-end]')).not.toBeNull()
		expect(dayCell(o, 2).closest('[data-in-range]')).not.toBeNull()
		expect(dayCell(o, 6).closest('[data-in-range]')).toBeNull()
		await fireEvent.click(dayCell(o, 20))
		flushSync()
		expect(o.rule()).toMatchObject({ op: 'within', value: 'this_week' })
		expect(within(o.editor).getByTestId('filter-relative-note')).toBeInTheDocument()
	})

	it('a span that began long ago still opens on today\'s month', async () => {
		const o = await open('within', 'past:3:year')
		expect(o.date()).toHaveAttribute('data-value', '2023-12-04')
		expect(o.date()).toHaveAttribute('data-end', '2026-12-04')
		await waitFor(() => expect(within(o.date()).getByTestId('date-month')).toHaveTextContent('December 2026'))
		expect(dayCell(o, 4).closest('[data-range-end]')).not.toBeNull()
		expect(dayCell(o, 5).closest('[data-in-range]')).toBeNull()
		// A new span keeps the month on today too.
		await pickFrom(o, 'filter-span-dir', 'filter-span-dir-next')
		await waitFor(() => expect(within(o.date()).getByTestId('date-month')).toHaveTextContent('December 2026'))
		expect(dayCell(o, 4).closest('[data-range-start]')).not.toBeNull()
	})

	it('a saved span opens with its parts', async () => {
		for (const [value, dir, n, unit] of [
			['past_month', 'Past', 1, 'month'],
			['next:10:day', 'Next', 10, 'days'],
			['next_year', 'Next', 1, 'year'],
		] as const) {
			const o = await open('within', value)
			expect(within(o.editor).getByTestId('filter-span-dir')).toHaveTextContent(dir)
			expect(within(o.editor).getByTestId('filter-span-count')).toHaveValue(n)
			expect(within(o.editor).getByTestId('filter-span-unit')).toHaveTextContent(new RegExp(`^${unit}$`))
			cleanup()
			vi.useRealTimers()
		}
	})
})

describe('"is between": two days', () => {
	const fields = (o: Opened) => [within(o.date()).getByTestId('date-input-start'), within(o.date()).getByTestId('date-input-end')] as HTMLInputElement[]
	const enter = async (el: HTMLInputElement, text: string) => {
		await fireEvent.input(el, { target: { value: text } })
		await fireEvent.keyDown(el, { key: 'Enter' })
		flushSync()
	}

	it('has a start and an end field, and waits for both before it filters', async () => {
		const o = await open('between')
		const [start, end] = fields(o)
		expect(start).toHaveAccessibleName('Start date')
		expect(end).toHaveAccessibleName('End date')
		expect(within(o.editor).queryByTestId('filter-value-choice')).toBeNull()
		// No End date switch: a range always has one.
		expect(within(o.date()).queryByTestId('date-end-switch')).toBeNull()
		await enter(start, '2026-11-27')
		expect(o.rule().value ?? null).toBeNull()
		expect(o.rows()).toEqual(ALL)
		expect(o.chip).not.toHaveTextContent(':')
		await enter(end, 'dec 4')
		expect(o.rule()).toMatchObject({ op: 'between', value: '2026-11-27/2026-12-04' })
		expect(o.chip).toHaveTextContent('Due: Nov 27, 2026 – Dec 4, 2026')
		expect(o.rows()).toEqual(['week', 'yday', 'today'])
		expect(within(o.editor).queryByTestId('filter-relative-note')).toBeNull()
		// The editor is still open.
		expect(screen.getByTestId('filter-chip-editor')).toBeInTheDocument()
	})

	it('two days picked on the month are the range, in order whichever is picked first', async () => {
		const o = await open('between')
		await fireEvent.click(dayCell(o, 9))
		flushSync()
		expect(o.rule().value ?? null).toBeNull()
		await fireEvent.click(dayCell(o, 3))
		flushSync()
		expect(o.rule()).toMatchObject({ value: '2026-12-03/2026-12-09' })
		expect(o.rows()).toEqual(['yday', 'today', 'tmrw', 'd9'])
		expect(dayCell(o, 3).closest('[data-range-start]')).not.toBeNull()
		expect(dayCell(o, 9).closest('[data-range-end]')).not.toBeNull()
		expect(dayCell(o, 5).closest('[data-in-range]')).not.toBeNull()
	})

	it('a saved range opens with both days in their fields, and changing one end changes the rule', async () => {
		const o = await open('between', '2026-11-27/2026-12-04')
		const [start, end] = fields(o)
		expect(start).toHaveValue('Nov 27, 2026')
		expect(end).toHaveValue('Dec 4, 2026')
		await enter(end, '2026-12-09')
		expect(o.rule()).toMatchObject({ value: '2026-11-27/2026-12-09' })
		expect(o.rows()).toEqual(['week', 'yday', 'today', 'tmrw', 'd9'])
	})

	it('one day twice is that day alone', async () => {
		const o = await open('between')
		const [start, end] = fields(o)
		await enter(start, '2026-12-04')
		await enter(end, '2026-12-04')
		expect(o.rule()).toMatchObject({ value: '2026-12-04/2026-12-04' })
		expect(o.rows()).toEqual(['today'])
	})

	it('emptying an end takes the rule\'s value away, so it filters nothing', async () => {
		const o = await open('between', '2026-11-27/2026-12-04')
		const [, end] = fields(o)
		await enter(end, '')
		expect(o.rule().value ?? null).toBeNull()
		expect(o.rows()).toEqual(ALL)
	})
})

describe('moving a date rule from one kind of test to another', () => {
	it('a day, a span and a range don\'t follow the rule to a test that takes another kind', async () => {
		const o = await open('is', '2026-12-04')
		await setOp(o, 'is between')
		expect(o.rule()).toMatchObject({ op: 'between', value: null })
		expect(o.rows()).toEqual(ALL)
		await within(o.date()).findByTestId('date-input-end')
		await setOp(o, 'is relative to today')
		expect(o.rule()).toMatchObject({ op: 'within', value: null })
		await pickFrom(o, 'filter-span-dir', 'filter-span-dir-this')
		await setOp(o, 'is before')
		expect(o.rule()).toMatchObject({ op: 'before', value: null })
		expect(within(o.editor).getByTestId('filter-value-choice')).toHaveTextContent('Select or type a date…')
		expect(o.rows()).toEqual(ALL)
	})

	it('a range never reaches a day test, nor a day a range', async () => {
		const o = await open('between', '2026-11-27/2026-12-04')
		await setOp(o, 'is')
		expect(o.rule()).toMatchObject({ op: 'is', value: null })
		await pickFrom(o, 'filter-value-choice', 'filter-value-today')
		await setOp(o, 'is between')
		expect(o.rule()).toMatchObject({ op: 'between', value: null })
	})

	it('"is empty" and "is not empty" take no value and show no date at all', async () => {
		const o = await open('is', 'today')
		await setOp(o, 'is empty')
		expect(within(o.editor).queryByTestId('filter-date')).toBeNull()
		expect(within(o.editor).queryByTestId('filter-value-choice')).toBeNull()
		expect(o.chip).toHaveTextContent('Due is empty')
		expect(o.rows()).toEqual(['none'])
		await setOp(o, 'is not empty')
		expect(o.rows()).toEqual(ALL.filter((id) => id !== 'none'))
	})

	it('moving the rule to a property that isn\'t a date drops the date and its editor', async () => {
		const o = await open('is', 'today')
		await fireEvent.click(within(o.editor).getByTestId('filter-field'))
		await fireEvent.click(option(within(await screen.findByRole('listbox', { name: 'Properties' })).getByText('Status')))
		flushSync()
		expect(o.view.filters[0]).toMatchObject({ field: 'status', value: null })
		expect(within(o.editor).queryByTestId('filter-date')).toBeNull()
		expect(within(o.editor).getByTestId('filter-choice')).toBeInTheDocument()
	})
})

describe('the rule in the Filter panel (an advanced filter\'s card): the same date editor', () => {
	async function card(op: string, value: string | null) {
		clock()
		const view: ViewConfig = $state(makeView(FIELDS, { filters: [{ id: 'g', match: 'all', rules: [{ id: 'r', field: 'due', op, value }] }] }))
		const source = new MemorySource(structuredClone(FIELDS), structuredClone(ROWS))
		render(ViewHost, { source, view })
		await fireEvent.click(screen.getByTestId('panel-filter'))
		await fireEvent.click(screen.getByTestId('filter-chip-group'))
		const c = await screen.findByTestId('filter-rule')
		const rule = () => (view.filters[0] as { rules: { op: string; value?: unknown }[] }).rules[0]
		const button = () => within(c).getByTestId('filter-date-value')
		/** Opens the value's popover; it holds what a chip's editor holds. */
		async function pop() {
			if (!screen.queryByTestId('filter-date-content')) await fireEvent.click(button())
			const content = await screen.findByTestId('filter-date-content')
			await within(content).findByTestId('date-panel')
			return content
		}
		return { view, card: c, rule, button, pop, rows: () => runQuery(source, view).rows }
	}
	const pickIn = async (scope: HTMLElement, trigger: string, item: string) => {
		await fireEvent.click(within(scope).getByTestId(trigger))
		await fireEvent.click(option(await screen.findByTestId(item)))
		flushSync()
	}
	const setCardOp = async (c: HTMLElement, label: string) => {
		await fireEvent.click(within(c).getByTestId('filter-op'))
		await fireEvent.click(option(within(await screen.findByRole('listbox', { name: 'Tests' })).getByText(label)))
		flushSync()
	}

	it('names a fixed date on one button: no "Custom date" step and no second field', async () => {
		const o = await card('is', '2026-12-09')
		expect(o.button()).toHaveTextContent('Dec 9, 2026')
		expect(within(o.card).queryByTestId('filter-value-choice')).toBeNull()
		expect(within(o.card).queryByText('Custom date')).toBeNull()
		expect(document.querySelector('input[type="date"]')).toBeNull()
	})

	it('opens the type-or-pick list over the month, and a typed date is read and set', async () => {
		const o = await card('before', '2026-12-09')
		const content = await o.pop()
		expect(within(content).getByTestId('filter-date')).toHaveAttribute('data-value', '2026-12-09')
		await fireEvent.click(within(content).getByTestId('filter-value-choice'))
		const field = (await screen.findByRole('combobox', { name: 'Values' })) as HTMLInputElement
		expect(field.placeholder).toBe('Select or type a date…')
		await fireEvent.input(field, { target: { value: 'next friday' } })
		await fireEvent.click(option(await screen.findByTestId('filter-value-typed')))
		flushSync()
		expect(o.rule()).toMatchObject({ op: 'before', value: '2026-12-11' })
		expect(o.button()).toHaveTextContent('Dec 11, 2026')
		expect(o.rows()).toEqual(['old', 'month', 'week', 'yday', 'today', 'tmrw', 'd9'])
	})

	it('a named day picked there reads as its name and moves with the calendar', async () => {
		const o = await card('is', null)
		expect(o.button()).toHaveTextContent('Pick…')
		const content = await o.pop()
		await pickIn(content, 'filter-value-choice', 'filter-value-yesterday')
		expect(o.rule()).toMatchObject({ value: 'yesterday' })
		expect(o.button()).toHaveTextContent('Yesterday')
		expect(within(content).getByTestId('filter-relative-note')).toBeInTheDocument()
		expect(o.rows()).toEqual(['yday'])
	})

	it('a day picked on the month is the date', async () => {
		const o = await card('is', '2026-12-09')
		const content = await o.pop()
		const day = within(within(content).getByTestId('filter-date')).getAllByTestId('date-day').find((d) => d.textContent?.trim() === '5' && !d.hasAttribute('data-outside-month'))!
		await fireEvent.click(day)
		flushSync()
		expect(o.rule()).toMatchObject({ value: '2026-12-05' })
		expect(o.button()).toHaveTextContent('Dec 5, 2026')
	})

	it('"is relative to today" builds its span from parts there too, with a count', async () => {
		const o = await card('is', 'today')
		await setCardOp(o.card, 'is relative to today')
		expect(o.rule()).toMatchObject({ op: 'within', value: null })
		// A test that needs a value asks for it: the popover opens.
		const content = await o.pop()
		await pickIn(content, 'filter-span-dir', 'filter-span-dir-past')
		await fireEvent.input(within(content).getByTestId('filter-span-count'), { target: { value: '3' } })
		flushSync()
		await pickIn(content, 'filter-span-unit', 'filter-span-unit-day')
		expect(o.rule()).toMatchObject({ value: 'past:3:day' })
		expect(o.button()).toHaveTextContent('Past 3 days')
		expect(o.rows()).toEqual(['yday', 'today'])
	})

	it('"is between" shows its range on the button and edits it with start and end fields', async () => {
		const o = await card('between', '2026-11-27/2026-12-04')
		expect(o.button()).toHaveTextContent(/Nov 27, 2026.*Dec 4, 2026/)
		const content = await o.pop()
		const date = within(content).getByTestId('filter-date')
		expect(date).toHaveAttribute('data-value', '2026-11-27')
		expect(date).toHaveAttribute('data-end', '2026-12-04')
		expect(within(content).getByTestId('date-input-start')).toBeInTheDocument()
		expect(within(content).getByTestId('date-input-end')).toBeInTheDocument()
		expect(o.rows()).toEqual(['week', 'yday', 'today'])
	})

	it('a range doesn\'t follow the rule to a day test there either', async () => {
		const o = await card('between', '2026-11-27/2026-12-04')
		await setCardOp(o.card, 'is before')
		expect(o.rule()).toMatchObject({ op: 'before', value: null })
	})

	it('"is empty" shows no value at all', async () => {
		const o = await card('is', 'today')
		await setCardOp(o.card, 'is empty')
		expect(within(o.card).queryByTestId('filter-date-value')).toBeNull()
		expect(o.rows()).toEqual(['none'])
	})
})
