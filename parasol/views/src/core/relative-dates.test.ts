// Relative dates in date filters: "is before One month ago", "is within
// Past week". Worked out on the viewer's own calendar with an injected clock, around midnight and
// across a change to and from summer time, in a zone west of UTC (where a day read as UTC midnight
// falls on the day before).
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest'
import type { Field, FilterItem, FilterRule } from '.'
import { dateRange, dateRangeName, dayOf, fixedDates, isRelativeDate, makeView, MAX_SPAN_COUNT, pageQueryOf, readSpan, relativeDay, relativeSpan, relativeSpanLabel, relativeSpanName, ruleApplies, runQuery, spanName, TYPES, RELATIVE_DAYS, RELATIVE_SPANS } from '.'
import { MemorySource } from '../sources/memory.svelte'

// New York: UTC-5, summer time from Mar 8 2026 (2:00 → 3:00) to Nov 1 2026 (2:00 → 1:00). Set
// before any date below is made.
const zone = process.env.TZ
process.env.TZ = 'America/New_York'
afterAll(() => {
	process.env.TZ = zone
})
afterEach(() => {
	vi.useRealTimers()
})
const at = (y: number, m: number, d: number, h = 12, min = 0, s = 0) => new Date(y, m - 1, d, h, min, s)
const clock = (now: Date) => {
	vi.useFakeTimers({ toFake: ['Date'] })
	vi.setSystemTime(now)
}

describe('a day by name', () => {
	it('is the day the clock is on, locally, right up to midnight and from just after it', () => {
		expect(at(2026, 12, 4).getTimezoneOffset()).toBe(300)
		expect(relativeDay('today', at(2026, 12, 4, 0, 0, 1))).toBe('2026-12-04')
		expect(relativeDay('today', at(2026, 12, 4, 23, 59, 59))).toBe('2026-12-04')
		// 23:59 local is already the next day in UTC: still the 4th here.
		expect(at(2026, 12, 4, 23, 59).toISOString().slice(0, 10)).toBe('2026-12-05')
		expect(relativeDay('tomorrow', at(2026, 12, 4, 23, 59, 59))).toBe('2026-12-05')
		expect(relativeDay('yesterday', at(2026, 12, 4, 0, 0, 1))).toBe('2026-12-03')
	})

	it('counts whole calendar days across the change to and from summer time', () => {
		// Mar 8 2026 has 23 hours, Nov 1 2026 has 25.
		expect(relativeDay('tomorrow', at(2026, 3, 7, 23, 30))).toBe('2026-03-08')
		expect(relativeDay('yesterday', at(2026, 3, 9, 0, 15))).toBe('2026-03-08')
		expect(relativeDay('one_week_ago', at(2026, 3, 10, 0, 30))).toBe('2026-03-03')
		expect(relativeDay('one_week_from_now', at(2026, 3, 4, 23, 45))).toBe('2026-03-11')
		expect(relativeDay('yesterday', at(2026, 11, 2, 0, 15))).toBe('2026-11-01')
		expect(relativeDay('tomorrow', at(2026, 10, 31, 23, 50))).toBe('2026-11-01')
		expect(relativeDay('one_week_from_now', at(2026, 10, 29, 23, 30))).toBe('2026-11-05')
	})

	it('a month back or on keeps the day, or takes the month\'s last', () => {
		expect(relativeDay('one_month_ago', at(2026, 12, 4))).toBe('2026-11-04')
		expect(relativeDay('one_month_ago', at(2026, 3, 31))).toBe('2026-02-28')
		expect(relativeDay('one_month_from_now', at(2026, 1, 31))).toBe('2026-02-28')
		expect(relativeDay('one_month_from_now', at(2026, 12, 15))).toBe('2027-01-15')
	})

	it('is Notion\'s list, and nothing else is a name', () => {
		expect(RELATIVE_DAYS.map((c) => c.label)).toEqual(['Today', 'Tomorrow', 'Yesterday', 'One week ago', 'One week from now', 'One month ago', 'One month from now'])
		for (const x of ['2026-12-04', 'constructor', 'toString', '', null, 3]) expect(relativeDay(x, at(2026, 12, 4))).toBeUndefined()
	})
})

describe('a span', () => {
	const now = at(2026, 12, 4, 0, 5) // a Friday, just after midnight
	it('the past and next ones run from or to today, today included', () => {
		expect(relativeSpan('past_week', now)).toEqual(['2026-11-27', '2026-12-04'])
		expect(relativeSpan('past_month', now)).toEqual(['2026-11-04', '2026-12-04'])
		expect(relativeSpan('past_year', now)).toEqual(['2025-12-04', '2026-12-04'])
		expect(relativeSpan('next_week', now)).toEqual(['2026-12-04', '2026-12-11'])
		expect(relativeSpan('next_month', now)).toEqual(['2026-12-04', '2027-01-04'])
		expect(relativeSpan('next_year', now)).toEqual(['2026-12-04', '2027-12-04'])
	})
	it('this week, month and year are the calendar\'s, the week from Sunday unless it starts on Monday', () => {
		expect(relativeSpan('this_week', now)).toEqual(['2026-11-29', '2026-12-05'])
		expect(relativeSpan('this_week', now, 1)).toEqual(['2026-11-30', '2026-12-06'])
		// On a Sunday, a Monday week is the one ending today.
		expect(relativeSpan('this_week', at(2026, 12, 6), 1)).toEqual(['2026-11-30', '2026-12-06'])
		expect(relativeSpan('this_month', now)).toEqual(['2026-12-01', '2026-12-31'])
		expect(relativeSpan('this_month', at(2028, 2, 10))).toEqual(['2028-02-01', '2028-02-29'])
		expect(relativeSpan('this_year', now)).toEqual(['2026-01-01', '2026-12-31'])
		// The week the clocks change in is still seven days.
		expect(relativeSpan('this_week', at(2026, 3, 8, 3, 30))).toEqual(['2026-03-08', '2026-03-14'])
	})
	it('a custom one counts N units, and reads as Notion words it', () => {
		expect(relativeSpanName('past', 2, 'week')).toBe('past:2:week')
		expect(relativeSpan('past:2:week', now)).toEqual(['2026-11-20', '2026-12-04'])
		expect(relativeSpan('next:10:day', now)).toEqual(['2026-12-04', '2026-12-14'])
		expect(relativeSpan('past:3:month', now)).toEqual(['2026-09-04', '2026-12-04'])
		expect(relativeSpanLabel('past:2:week')).toBe('Past 2 weeks')
		expect(relativeSpanLabel('next:1:day')).toBe('Next 1 day')
		expect(relativeSpanLabel('this_month')).toBe('This month')
		for (const x of ['past:0:week', 'past:2:fortnight', 'today', '2026-12-04', null]) {
			expect(relativeSpan(x, now)).toBeUndefined()
			expect(relativeSpanLabel(x)).toBeUndefined()
		}
	})
	it('lists Notion\'s spans', () => {
		expect(RELATIVE_SPANS.map((c) => c.label)).toEqual(['Past week', 'Past month', 'Past year', 'Next week', 'Next month', 'Next year', 'This week', 'This month', 'This year'])
	})
})

const FIELDS: Field[] = [
	{ id: 'name', name: 'Name', type: 'text', primary: true },
	{ id: 'when', name: 'When', type: 'date' },
]
// A day is a calendar day, a timestamp the local day it falls on.
const ROWS = [
	{ id: 'old', values: { name: 'Old', when: '2025-06-01' } },
	{ id: 'month', values: { name: 'A month ago', when: '2026-11-04' } },
	{ id: 'week', values: { name: 'A week ago', when: '2026-11-27' } },
	{ id: 'yday', values: { name: 'Yesterday', when: '2026-12-03' } },
	{ id: 'today', values: { name: 'Today', when: '2026-12-04' } },
	// 11:30 pm on the 4th in New York is the 5th in UTC.
	{ id: 'late', values: { name: 'Tonight', when: '2026-12-05T04:30:00Z' } },
	{ id: 'tmrw', values: { name: 'Tomorrow', when: '2026-12-05' } },
	{ id: 'next', values: { name: 'Next month', when: '2027-01-04' } },
	{ id: 'none', values: { name: 'No date', when: null } },
]
const rowsFor = (filters: FilterItem[]) => runQuery(new MemorySource(structuredClone(FIELDS), structuredClone(ROWS)), makeView(FIELDS, { filters })).rows
const rule = (op: string, value: string | null): FilterRule => ({ id: 'r', field: 'when', op, value })

describe('the date type\'s tests', () => {
	it('take a day by name and compare with the day it is now', () => {
		clock(at(2026, 12, 4, 23, 45))
		expect(rowsFor([rule('is', 'today')])).toEqual(['today', 'late'])
		expect(rowsFor([rule('is', 'yesterday')])).toEqual(['yday'])
		expect(rowsFor([rule('before', 'one_month_ago')])).toEqual(['old'])
		expect(rowsFor([rule('on-or-before', 'one_month_ago')])).toEqual(['old', 'month'])
		expect(rowsFor([rule('after', 'today')])).toEqual(['tmrw', 'next'])
		expect(rowsFor([rule('on-or-after', 'tomorrow')])).toEqual(['tmrw', 'next'])
		expect(rowsFor([rule('is', 'one_week_ago')])).toEqual(['week'])
	})

	it('a saved rule keeps its name, so tomorrow it means tomorrow\'s day', () => {
		const filters = [rule('is', 'today')]
		clock(at(2026, 12, 4, 23, 59, 59))
		expect(rowsFor(filters)).toEqual(['today', 'late'])
		clock(at(2026, 12, 5, 0, 0, 1))
		expect(rowsFor(filters)).toEqual(['tmrw'])
		expect(filters[0].value).toBe('today')
	})

	it('"is within" a span holds the days it covers, first and last included', () => {
		clock(at(2026, 12, 4, 9))
		expect(rowsFor([rule('within', 'past_week')])).toEqual(['week', 'yday', 'today', 'late'])
		expect(rowsFor([rule('within', 'past_month')])).toEqual(['month', 'week', 'yday', 'today', 'late'])
		expect(rowsFor([rule('within', 'next_month')])).toEqual(['today', 'late', 'tmrw', 'next'])
		expect(rowsFor([rule('within', 'this_week')])).toEqual(['yday', 'today', 'late', 'tmrw'])
		expect(rowsFor([rule('within', 'past:2:day')])).toEqual(['yday', 'today', 'late'])
		expect(rowsFor([rule('within', 'nonsense')])).toEqual([])
	})

	it('"is relative to today" (within) takes only spans; "is between" two days; the others list the days and then a custom date', () => {
		const within = TYPES.date.ops.find((o) => o.id === 'within')!
		expect(within.argTyped).toBe(false)
		expect(within.argChoices).toBe(RELATIVE_SPANS)
		expect(within.argKind).toBe('span')
		const between = TYPES.date.ops.find((o) => o.id === 'between')!
		expect(between).toMatchObject({ arg: 'date', argKind: 'range' })
		expect(between.argChoices).toBeUndefined()
		for (const id of ['is', 'before', 'after', 'on-or-before', 'on-or-after']) {
			const op = TYPES.date.ops.find((o) => o.id === id)!
			expect(op.argChoices).toBe(RELATIVE_DAYS)
			expect(op.argLabel).toBe('Custom date')
			expect(op.argKind).toBeUndefined()
		}
		// Notion's tests, in Notion's order and words. The ids are what saved views and servers hold.
		expect(TYPES.date.ops.map((o) => o.label)).toEqual(['is', 'is before', 'is after', 'is on or before', 'is on or after', 'is between', 'is relative to today', 'is empty', 'is not empty'])
		expect(TYPES.date.ops.map((o) => o.id)).toEqual(['is', 'before', 'after', 'on-or-before', 'on-or-after', 'between', 'within', 'empty', 'filled'])
	})

	it('"is between" holds the days from the first to the last, both included, whatever day it is', () => {
		for (const now of [at(2026, 12, 4, 9), at(2031, 2, 1, 0, 0, 1)]) {
			clock(now)
			expect(rowsFor([rule('between', '2026-11-27/2026-12-04')])).toEqual(['week', 'yday', 'today', 'late'])
			// A timestamp is on the local day it falls on: 11:30 pm on the 4th is not the 5th.
			expect(rowsFor([rule('between', '2026-12-05/2026-12-05')])).toEqual(['tmrw'])
			expect(rowsFor([rule('between', '2026-12-04/2026-12-04')])).toEqual(['today', 'late'])
			expect(rowsFor([rule('between', '2025-01-01/2027-12-31')])).toEqual(['old', 'month', 'week', 'yday', 'today', 'late', 'tmrw', 'next'])
			// Written backwards, it is the same range.
			expect(rowsFor([rule('between', '2026-12-04/2026-11-27')])).toEqual(['week', 'yday', 'today', 'late'])
			expect(rowsFor([rule('between', '2026-01-01/2026-01-31')])).toEqual([])
		}
	})

	it('"is between" with anything but two days matches nothing, and with no value yet filters nothing', () => {
		clock(at(2026, 12, 4, 9))
		for (const bad of ['2026-12-04', '2026-12-04/', '/2026-12-04', 'today', 'past_week', '2026-12-04/today', '2026-12-04/2026-12-05/2026-12-06', '2026-12-4/2026-12-05'])
			expect(rowsFor([rule('between', bad)])).toEqual([])
		expect(rowsFor([rule('between', null)])).toHaveLength(ROWS.length)
		expect(ruleApplies(rule('between', null), FIELDS)).toBe(false)
		expect(ruleApplies(rule('between', '2026-11-27/2026-12-04'), FIELDS)).toBe(true)
	})

	it('"is relative to today" this day, and the past and next N of each unit', () => {
		clock(at(2026, 12, 4, 9))
		expect(rowsFor([rule('within', 'this_day')])).toEqual(['today', 'late'])
		expect(rowsFor([rule('within', 'next:1:day')])).toEqual(['today', 'late', 'tmrw'])
		expect(rowsFor([rule('within', 'past:1:day')])).toEqual(['yday', 'today', 'late'])
		expect(rowsFor([rule('within', 'past:5:week')])).toEqual(['month', 'week', 'yday', 'today', 'late'])
		expect(rowsFor([rule('within', 'past:2:year')])).toEqual(['old', 'month', 'week', 'yday', 'today', 'late'])
		expect(rowsFor([rule('within', 'next:2:month')])).toEqual(['today', 'late', 'tmrw', 'next'])
		expect(rowsFor([rule('within', 'this_month')])).toEqual(['yday', 'today', 'late', 'tmrw'])
		expect(rowsFor([rule('within', 'this_year')])).toEqual(['month', 'week', 'yday', 'today', 'late', 'tmrw'])
	})
})

describe('the parts of "relative to today"', () => {
	it('spanName builds the name from This / Past / Next, a count and a unit; one week, month or year is the listed name', () => {
		expect(spanName('this', 1, 'day')).toBe('this_day')
		expect(spanName('this', 7, 'week')).toBe('this_week')
		expect(spanName('this', 1, 'month')).toBe('this_month')
		expect(spanName('this', 1, 'year')).toBe('this_year')
		expect(spanName('past', 1, 'week')).toBe('past_week')
		expect(spanName('next', 1, 'month')).toBe('next_month')
		expect(spanName('past', 1, 'year')).toBe('past_year')
		expect(spanName('past', 1, 'day')).toBe('past:1:day')
		expect(spanName('next', 1, 'day')).toBe('next:1:day')
		expect(spanName('past', 3, 'week')).toBe('past:3:week')
		expect(spanName('next', 10, 'day')).toBe('next:10:day')
	})

	it('spanName keeps the count a whole number from 1 to the most a name holds', () => {
		expect(spanName('past', 0, 'week')).toBe('past_week')
		expect(spanName('past', -4, 'day')).toBe('past:1:day')
		expect(spanName('next', 2.9, 'month')).toBe('next:2:month')
		expect(spanName('next', NaN, 'year')).toBe('next_year')
		expect(spanName('past', Infinity, 'year')).toBe('past_year')
		expect(spanName('past', 123456, 'day')).toBe(`past:${MAX_SPAN_COUNT}:day`)
		expect(readSpan(spanName('past', 123456, 'day'))).toEqual({ dir: 'past', count: MAX_SPAN_COUNT, unit: 'day' })
	})

	it('every name spanName builds reads back to its parts and covers days', () => {
		clock(at(2026, 12, 4, 9))
		for (const unit of ['day', 'week', 'month', 'year'] as const) {
			expect(readSpan(spanName('this', 1, unit))).toEqual({ dir: 'this', unit })
			for (const dir of ['past', 'next'] as const)
				for (const n of [1, 2, 13, 400]) {
					const name = spanName(dir, n, unit)
					expect(readSpan(name)).toEqual({ dir, count: n, unit })
					const days = relativeSpan(name, new Date())!
					expect(days[0] <= days[1]).toBe(true)
					expect(days[dir === 'past' ? 1 : 0]).toBe('2026-12-04')
					expect(isRelativeDate(name)).toBe(true)
				}
		}
	})

	it('this day is today alone, and reads as Today', () => {
		expect(relativeSpan('this_day', at(2026, 12, 4, 23, 59, 59))).toEqual(['2026-12-04', '2026-12-04'])
		expect(relativeSpan('this_day', at(2026, 12, 5, 0, 0, 1))).toEqual(['2026-12-05', '2026-12-05'])
		expect(relativeSpanLabel('this_day')).toBe('Today')
		expect(isRelativeDate('this_day')).toBe(true)
	})

	it('readSpan takes nothing that isn\'t a span', () => {
		for (const bad of [null, undefined, 3, '', 'today', 'this_', 'this_decade', 'past:0:week', 'past:-1:week', 'past:1.5:week', 'past:12345:day', 'this:2:week', 'next:2:weeks', 'PAST_WEEK', '2026-12-04', '2026-12-01/2026-12-04'])
			expect(readSpan(bad)).toBeUndefined()
	})
})

describe('two days as one value ("is between")', () => {
	it('dateRangeName writes them in order, and dateRange reads them back', () => {
		expect(dateRangeName('2026-12-01', '2026-12-09')).toBe('2026-12-01/2026-12-09')
		expect(dateRangeName('2026-12-09', '2026-12-01')).toBe('2026-12-01/2026-12-09')
		expect(dateRangeName('2026-12-09', '2026-12-09')).toBe('2026-12-09/2026-12-09')
		expect(dateRange('2026-12-01/2026-12-09')).toEqual(['2026-12-01', '2026-12-09'])
		expect(dateRange('2026-12-09/2026-12-01')).toEqual(['2026-12-01', '2026-12-09'])
		expect(dateRange('2025-12-31/2026-01-01')).toEqual(['2025-12-31', '2026-01-01'])
	})

	it('dateRange takes nothing else, and a range is a fixed date, not a relative one', () => {
		for (const bad of [null, undefined, 20261201, '', '2026-12-01', '2026-12-01/', '2026-12-01 / 2026-12-09', '2026-12-01/2026-12-09/2026-12-10', 'today/tomorrow', '2026-12-01T09:00/2026-12-09', ['2026-12-01', '2026-12-09']])
			expect(dateRange(bad)).toBeUndefined()
		expect(isRelativeDate('2026-12-01/2026-12-09')).toBe(false)
	})
})

describe('views saved before relative dates', () => {
	// The date type's tests as they were, before they took names.
	const OLD: Record<string, (v: string | null, a: string) => boolean> = {
		is: (v, a) => v !== null && v !== '' && dayOf(v) === dayOf(a),
		before: (v, a) => !!dayOf(v) && dayOf(v) < dayOf(a),
		after: (v, a) => !!dayOf(v) && dayOf(v) > dayOf(a),
	}
	const SAVED = JSON.stringify({ filters: [{ id: 'f1', field: 'when', op: 'before', value: '2026-12-04' }], match: 'all' })

	it('load as they were saved and keep their rows', () => {
		const saved = JSON.parse(SAVED) as { filters: FilterItem[] }
		const view = makeView(FIELDS, { filters: saved.filters })
		expect(view.filters).toEqual(saved.filters)
		clock(at(2027, 5, 1))
		expect(runQuery(new MemorySource(structuredClone(FIELDS), structuredClone(ROWS)), view).rows).toEqual(['old', 'month', 'week', 'yday'])
	})

	it('a fixed date in "is", "is before" and "is after" filters exactly as before, whatever day it is', () => {
		clock(at(2026, 12, 4, 23, 30))
		const args = ['2026-12-04', '2026-12-05', '2025-06-01', '2026-12-05T04:30:00Z', '2026-12-04T12:00']
		for (const [id, old] of Object.entries(OLD)) {
			const op = TYPES.date.ops.find((o) => o.id === id)!
			for (const a of args)
				for (const r of ROWS) expect(op.test(r.values.when, a, FIELDS[1]), `${r.values.when} ${id} ${a}`).toBe(old(r.values.when, a))
		}
	})
})

describe('a server-paged source is handed fixed days', () => {
	const now = at(2026, 12, 4, 23, 45)
	it('a name becomes the day it is on the viewer\'s calendar; other tests become is, before and after', () => {
		const q = pageQueryOf(makeView(FIELDS, { filters: [rule('is', 'today')] }), FIELDS, {}, undefined, now)
		expect(q.filters).toEqual([{ id: 'r0', field: 'when', op: 'is', value: '2026-12-04' }])
		const items = fixedDates([rule('on-or-before', 'one_month_ago'), rule('on-or-after', '2026-12-01'), rule('within', 'past_week'), rule('before', '2026-12-01'), rule('empty', null)], FIELDS, undefined, now)
		expect(items).toEqual([
			{ id: 'r', field: 'when', op: 'before', value: '2026-11-05' },
			{ id: 'r', field: 'when', op: 'after', value: '2026-11-30' },
			{
				id: 'r',
				match: 'all',
				rules: [
					{ id: 'r-from', field: 'when', op: 'after', value: '2026-11-26' },
					{ id: 'r-to', field: 'when', op: 'before', value: '2026-12-05' },
				],
			},
			{ id: 'r', field: 'when', op: 'before', value: '2026-12-01' },
			{ id: 'r', field: 'when', op: 'empty', value: null },
		])
	})

	it('the server, comparing days, returns the rows the view would show', () => {
		clock(now)
		for (const f of [[rule('within', 'past_week')], [rule('on-or-before', 'one_month_ago')], [rule('on-or-after', 'tomorrow')], [rule('is', 'today')], [{ id: 'g', match: 'any' as const, rules: [rule('within', 'this_week'), rule('is', 'one_month_ago')] }]]) {
			const fixed = pageQueryOf(makeView(FIELDS, { filters: f }), FIELDS, {}, undefined, now).filters
			// What a server compares: no names and no tests but is, before and after.
			expect(JSON.stringify(fixed)).not.toMatch(/today|tomorrow|ago|past|this_|within|on-or/)
			expect(rowsFor(fixed)).toEqual(rowsFor(f))
		}
	})

	it('"is between" two days is sent as after the day before and before the day after, and returns the same rows', () => {
		clock(now)
		const f = [rule('between', '2026-11-27/2026-12-04')]
		expect(fixedDates(f, FIELDS, undefined, now)).toEqual([
			{
				id: 'r',
				match: 'all',
				rules: [
					{ id: 'r-from', field: 'when', op: 'after', value: '2026-11-26' },
					{ id: 'r-to', field: 'when', op: 'before', value: '2026-12-05' },
				],
			},
		])
		const fixed = pageQueryOf(makeView(FIELDS, { filters: f }), FIELDS, {}, undefined, now).filters
		expect(JSON.stringify(fixed)).not.toMatch(/between|\//)
		expect(rowsFor(fixed)).toEqual(rowsFor(f))
		expect(rowsFor(fixed)).toEqual(['week', 'yday', 'today', 'late'])
		// One that isn't two days is left as it is (and matches nothing), and one with no value is left out.
		expect(fixedDates([rule('between', '2026-12-04')], FIELDS, undefined, now)).toEqual([rule('between', '2026-12-04')])
		expect(pageQueryOf(makeView(FIELDS, { filters: [rule('between', null)] }), FIELDS, {}, undefined, now).filters).toEqual([])
	})

	it('the new spans are sent as fixed days too, and a server without after and before is asked nothing', () => {
		clock(now)
		for (const name of ['this_day', 'next:1:day', 'past:3:week', 'next:2:month', 'past:2:year']) {
			const f = [rule('within', name)]
			const fixed = pageQueryOf(makeView(FIELDS, { filters: f }), FIELDS, {}, undefined, now).filters
			expect(JSON.stringify(fixed)).not.toMatch(/this_|past|next|within/)
			expect(rowsFor(fixed)).toEqual(rowsFor(f))
		}
		const q = pageQueryOf(makeView(FIELDS, { filters: [rule('between', '2026-11-27/2026-12-04'), rule('within', 'this_day')] }), FIELDS, { filter: (_f, op) => op === 'is' }, undefined, now)
		expect(q.filters).toEqual([])
	})

	it('a server that can only say "is" for dates is asked nothing it can\'t do', () => {
		const q = pageQueryOf(makeView(FIELDS, { filters: [rule('within', 'past_week'), rule('is', 'today')] }), FIELDS, { filter: (_f, op) => op === 'is' }, undefined, now)
		expect(q.filters).toEqual([{ id: 'r0', field: 'when', op: 'is', value: '2026-12-04' }])
	})
})
