// A test with named values (FilterOp.argChoices): the rule's editor (its chip's popover) lists them and, last, the typed
// value under the name the test gives it (argLabel). A test without them draws its field alone.
// The named values are a field kind's (core/kinds): Due is a date whose kind has its own "is".
import '@testing-library/jest-dom/vitest'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/svelte'
import { flushSync } from 'svelte'
import ViewHost from '../ViewHost.svelte'
import { MemorySource } from '../sources/memory.svelte'
import { dayOf, FieldKinds, makeView, runQuery, TYPES, type Field, type FilterOp } from '../core'
import { loadAll } from '../load-all'

beforeAll(loadAll)
vi.setConfig({ testTimeout: 20_000 })

const FIELDS: Field[] = [
	{ id: 'task', name: 'Task', type: 'text', primary: true },
	{ id: 'due', name: 'Due', type: 'date', kind: 'due' },
	{ id: 'made', name: 'Made', type: 'date' },
]
const TODAY = '2026-11-26'
const ROWS = [
	{ id: 'a', values: { task: 'Send the invoice', due: TODAY } },
	{ id: 'b', values: { task: 'Book the room', due: '2026-11-27' } },
	{ id: 'c', values: { task: 'Renew the domain', due: '2026-12-03' } },
]
// The date type's "is", with two named days. The test reads a name as its day, anything else as a date.
const NAMED: Record<string, string> = { today: TODAY, tomorrow: '2026-11-27' }
const isDay: FilterOp = {
	id: 'is',
	label: 'is',
	arg: 'date',
	argChoices: [
		{ value: 'today', label: 'Today' },
		{ value: 'tomorrow', label: 'Tomorrow' },
	],
	argLabel: 'Custom date',
	test: (v, a) => !!v && dayOf(v) === (NAMED[String(a)] ?? dayOf(a)),
}
// A plain "is before" with no named values.
const before: FilterOp = { id: 'before', label: 'is before', arg: 'date', test: (v, a) => !!dayOf(v) && dayOf(v) < dayOf(a) }
// The kind puts its own "is" and "is before" in place of the type's and keeps its other tests.
const kinds = () => new FieldKinds([{ id: 'due', type: 'date', label: 'Due date', def: { ops: [isDay, before, ...TYPES.date.ops.filter((o) => o.id !== 'is' && o.id !== 'before')] } }])
afterEach(cleanup)

const source = () => new MemorySource(structuredClone(FIELDS), structuredClone(ROWS), { kinds: kinds() })
async function open(value: string | null, op = 'is', field = 'due') {
	const view = $state(makeView(FIELDS, { filters: [{ id: 'r', field, op, value }] }))
	const s = source()
	render(ViewHost, { source: s, view })
	// The filter bar shows from the Filter button (shut when a view opens).
	await fireEvent.click(screen.getByTestId('panel-filter'))
	// The chip opens the rule's editor, where its value is set; `chip` is that editor, `bar` the chip itself.
	const bar = screen.getByTestId('filter-chip')
	await fireEvent.click(bar)
	return { view, s, bar, chip: await screen.findByTestId('filter-chip-editor') }
}
/** The day the editor's month shows picked ('' with none), once the date panel has loaded. */
const day = (chip: HTMLElement) => within(chip).getByTestId('filter-date').getAttribute('data-value')
const pick = async (chip: HTMLElement, testid: string) => {
	await fireEvent.click(within(chip).getByTestId('filter-value-choice'))
	await fireEvent.click((await screen.findByTestId(testid)).closest('[role="option"]')!)
	flushSync()
}

describe('a test with named values', () => {
	it('lists them in one list you can type a date into', async () => {
		const { chip } = await open(null)
		expect(within(chip).getByTestId('filter-value-choice')).toHaveTextContent('Select or type a date…')
		// With nothing picked the name holds the text it shows (WCAG 2.5.3, axe's label-content-name-mismatch).
		expect(within(chip).getByTestId('filter-value-choice')).toHaveAccessibleName('Value: Select or type a date…')
		// A date is never the browser's own field: the month is there to pick a day on, none picked.
		expect(within(chip).queryByTestId('filter-value')).toBeNull()
		expect(chip.querySelector('input[type="date"]')).toBeNull()
		expect(day(chip)).toBe('')
		await fireEvent.click(within(chip).getByTestId('filter-value-choice'))
		const list = await screen.findByRole('listbox', { name: 'Values' })
		// The list is one you type in: the named days, and a typed date as a row of its own (no "Custom date" step).
		expect(within(list).getAllByRole('option').map((o) => o.textContent?.trim())).toEqual(['Today', 'Tomorrow'])
	})

	it('a rule holding one reads as its label and filters by what the test makes of it', async () => {
		const { view, s, bar, chip } = await open('tomorrow')
		expect(bar).toHaveTextContent('Due: Tomorrow')
		expect(within(chip).getByTestId('filter-value-choice')).toHaveTextContent('Tomorrow')
		expect(within(chip).getByTestId('filter-value-choice')).toHaveAccessibleName('Value: Tomorrow')
		// A day by name moves with the calendar, and the editor says so.
		expect(within(chip).getByTestId('filter-relative-note')).toHaveTextContent('Filter will update with the current date')
		expect(runQuery(s, view).rows).toEqual(['b'])
		await pick(chip, 'filter-value-today')
		expect(view.filters[0]).toMatchObject({ value: 'today' })
		expect(runQuery(s, view).rows).toEqual(['a'])
	})

	it('a date typed into the list is read and set as a fixed date, never through the browser\'s date field', async () => {
		const { view, s, bar, chip } = await open('today')
		await fireEvent.click(within(chip).getByTestId('filter-value-choice'))
		const field = (await screen.findByRole('combobox', { name: 'Values' })) as HTMLInputElement
		expect(field.placeholder).toBe('Select or type a date…')
		await fireEvent.input(field, { target: { value: '2026-12-03' } })
		const typed = await screen.findByTestId('filter-value-typed')
		expect(typed).toHaveTextContent('Dec 3, 2026')
		await fireEvent.click(typed.closest('[role="option"]')!)
		flushSync()
		expect(view.filters[0]).toMatchObject({ value: '2026-12-03' })
		expect(day(chip)).toBe('2026-12-03')
		expect(runQuery(s, view).rows).toEqual(['c'])
		expect(bar).toHaveTextContent('Due: Dec 3, 2026')
		expect(within(chip).getByTestId('filter-value-choice')).toHaveTextContent('Dec 3, 2026')
		expect(within(chip).queryByTestId('filter-relative-note')).toBeNull()
		expect(document.querySelector('input[type="date"]')).toBeNull()
		// Back to a named one.
		await pick(chip, 'filter-value-tomorrow')
		expect(within(chip).getByTestId('filter-value-choice')).toHaveTextContent('Tomorrow')
		expect(runQuery(s, view).rows).toEqual(['b'])
	})

	it('a rule that already holds a fixed date shows it, on the button and the month', async () => {
		const { chip } = await open('2026-12-03')
		expect(within(chip).getByTestId('filter-value-choice')).toHaveTextContent('Dec 3, 2026')
		expect(day(chip)).toBe('2026-12-03')
	})

	it('a named value doesn\'t follow the rule to a test that has none', async () => {
		const { view, chip } = await open('today')
		await fireEvent.click(within(chip).getByTestId('filter-op'))
		await fireEvent.click(within(await screen.findByRole('listbox', { name: 'Tests' })).getByText('is before').closest('[role="option"]')!)
		flushSync()
		expect(view.filters[0]).toMatchObject({ op: 'before', value: null })
		// A test with no named days still has the list to type a date into.
		expect(within(chip).getByTestId('filter-value-choice')).toHaveTextContent('Select or type a date…')
		expect(day(chip)).toBe('')
	})
})

describe('a test without named values', () => {
	it('has the same list to type into, with no names in it', async () => {
		const { chip } = await open('2026-12-03', 'before')
		expect(within(chip).getByTestId('filter-value-choice')).toHaveTextContent('Dec 3, 2026')
		expect(day(chip)).toBe('2026-12-03')
	})

})

describe('the date type\'s own tests (relative dates, core/relative-dates)', () => {
	it('a rule saved with a fixed date shows that date', async () => {
		const { chip } = await open('2026-12-03', 'is', 'made')
		expect(within(chip).getByTestId('filter-value-choice')).toHaveTextContent('Dec 3, 2026')
		expect(day(chip)).toBe('2026-12-03')
	})

	it('"is before" lists Notion\'s days', async () => {
		const { chip } = await open(null, 'before', 'made')
		await fireEvent.click(within(chip).getByTestId('filter-value-choice'))
		const list = await screen.findByRole('listbox', { name: 'Values' })
		expect(within(list).getAllByRole('option').map((o) => o.textContent?.trim())).toEqual(['Today', 'Tomorrow', 'Yesterday', 'One week ago', 'One week from now', 'One month ago', 'One month from now'])
	})

	it('"is relative to today" builds its span from parts, and a day by name doesn\'t follow the rule there', async () => {
		const { view, chip } = await open('today', 'before', 'made')
		expect(within(chip).getByTestId('filter-value-choice')).toHaveTextContent('Today')
		await fireEvent.click(within(chip).getByTestId('filter-op'))
		await fireEvent.click(within(await screen.findByRole('listbox', { name: 'Tests' })).getByText('is relative to today').closest('[role="option"]')!)
		flushSync()
		expect(view.filters[0]).toMatchObject({ op: 'within', value: null })
		// No list of days here: This / Past / Next and a unit.
		expect(within(chip).queryByTestId('filter-value-choice')).toBeNull()
		expect(within(chip).getByTestId('filter-span-dir')).toHaveTextContent('Pick…')
		await fireEvent.click(within(chip).getByTestId('filter-span-dir'))
		await fireEvent.click((await screen.findByTestId('filter-span-dir-past')).closest('[role="option"]')!)
		flushSync()
		expect(view.filters[0]).toMatchObject({ op: 'within', value: 'past_week' })
	})

	it('a day by name stays when the rule moves to another test that takes it', async () => {
		const { view, chip } = await open('one_week_ago', 'before', 'made')
		await fireEvent.click(within(chip).getByTestId('filter-op'))
		await fireEvent.click(within(await screen.findByRole('listbox', { name: 'Tests' })).getByText('is on or after').closest('[role="option"]')!)
		flushSync()
		expect(view.filters[0]).toMatchObject({ op: 'on-or-after', value: 'one_week_ago' })
		expect(within(chip).getByTestId('filter-value-choice')).toHaveTextContent('One week ago')
	})

	it('an imported custom span reads as its name', async () => {
		const { bar, chip } = await open('past:2:week', 'within', 'made')
		expect(bar).toHaveTextContent('Made: Past 2 weeks')
		expect(within(chip).getByTestId('filter-span-dir')).toHaveTextContent('Past')
		expect(within(chip).getByTestId('filter-span-count')).toHaveValue(2)
		expect(within(chip).getByTestId('filter-span-unit')).toHaveTextContent('weeks')
	})
})
