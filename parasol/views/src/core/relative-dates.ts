/**
 * Dates relative to today, as Notion's date filter names them, for the date type's filter tests
 * (core/types): a day ("Today", "One week ago") that "is", "is before" and the like compare with,
 * and a span ("Past week", "This month") that "is relative to today" checks. A rule keeps the name, not the
 * day it stood for when it was saved, so "Modified is before One month ago" is still right tomorrow.
 *
 * Everything is worked out on the viewer's own calendar: "today" is the local day `now` falls on,
 * and days are counted with local dates (never in milliseconds), so midnight and a change to or
 * from summer time land on the right day. Pure: `now` is always passed in.
 *
 * The names are Notion's API values. A span can also be the past or next N days, weeks, months or
 * years (`past:2:week`, `next:10:day`), which Notion's "relative to today" stores and an importer
 * can carry; the filter's list offers the fixed ones.
 */

const pad = (n: number) => String(n).padStart(2, '0')
/** The local day a moment falls on, `YYYY-MM-DD`. */
const dayKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const fromDay = (day: string) => {
	const [y, m, d] = day.split('-').map(Number)
	return new Date(y, m - 1, d)
}
/** `day` (`YYYY-MM-DD`) moved by `n` days, on the calendar. */
export function addDays(day: string, n: number): string {
	const d = fromDay(day)
	d.setDate(d.getDate() + n)
	return dayKey(d)
}
/** `day` moved by `n` months; a day the month doesn't have becomes its last (Mar 31 less a month is Feb 28). */
function addMonths(day: string, n: number): string {
	const [y, m, d] = day.split('-').map(Number)
	const first = new Date(y, m - 1 + n, 1)
	const last = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate()
	return dayKey(new Date(first.getFullYear(), first.getMonth(), Math.min(d, last)))
}

/** The days "is", "is before", "is after" and the like take by name, in Notion's order and words. */
export const RELATIVE_DAYS: { value: string; label: string }[] = [
	{ value: 'today', label: 'Today' },
	{ value: 'tomorrow', label: 'Tomorrow' },
	{ value: 'yesterday', label: 'Yesterday' },
	{ value: 'one_week_ago', label: 'One week ago' },
	{ value: 'one_week_from_now', label: 'One week from now' },
	{ value: 'one_month_ago', label: 'One month ago' },
	{ value: 'one_month_from_now', label: 'One month from now' },
]

/** The spans "is relative to today" takes, in Notion's words. */
export const RELATIVE_SPANS: { value: string; label: string }[] = [
	{ value: 'past_week', label: 'Past week' },
	{ value: 'past_month', label: 'Past month' },
	{ value: 'past_year', label: 'Past year' },
	{ value: 'next_week', label: 'Next week' },
	{ value: 'next_month', label: 'Next month' },
	{ value: 'next_year', label: 'Next year' },
	{ value: 'this_week', label: 'This week' },
	{ value: 'this_month', label: 'This month' },
	{ value: 'this_year', label: 'This year' },
]

const DAY_SHIFT = new Map<string, [days: number, months: number]>([
	['today', [0, 0]],
	['tomorrow', [1, 0]],
	['yesterday', [-1, 0]],
	['one_week_ago', [-7, 0]],
	['one_week_from_now', [7, 0]],
	['one_month_ago', [0, -1]],
	['one_month_from_now', [0, 1]],
])

/** The day a name stands for on the day `now` falls on (`YYYY-MM-DD`); undefined when it isn't one of RELATIVE_DAYS. */
export function relativeDay(name: unknown, now: Date): string | undefined {
	const shift = typeof name === 'string' ? DAY_SHIFT.get(name) : undefined
	if (!shift) return undefined
	const [days, months] = shift
	const today = dayKey(now)
	return months ? addMonths(today, months) : addDays(today, days)
}

export type DateUnit = 'day' | 'week' | 'month' | 'year'
export type RelativeSpan = { dir: 'past' | 'next'; count: number; unit: DateUnit } | { dir: 'this'; unit: DateUnit }
type Span = RelativeSpan

/** A span's name read: `past_week`, `this_month`, `this_day`, or `past:2:week` / `next:10:day`. Undefined when it isn't one. */
export function readSpan(name: unknown): RelativeSpan | undefined {
	if (typeof name !== 'string') return undefined
	if (name === 'this_day') return { dir: 'this', unit: 'day' }
	const fixed = /^(past|next|this)_(week|month|year)$/.exec(name)
	if (fixed) return fixed[1] === 'this' ? { dir: 'this', unit: fixed[2] as DateUnit } : { dir: fixed[1] as 'past' | 'next', count: 1, unit: fixed[2] as DateUnit }
	const custom = /^(past|next):([1-9]\d{0,3}):(day|week|month|year)$/.exec(name)
	if (custom) return { dir: custom[1] as 'past' | 'next', count: Number(custom[2]), unit: custom[3] as DateUnit }
	return undefined
}

/** A custom span's name: the past or next `count` days, weeks, months or years, today included. */
export const relativeSpanName = (dir: 'past' | 'next', count: number, unit: DateUnit) => `${dir}:${Math.max(1, Math.floor(count))}:${unit}`

/** The most a custom span counts (the name holds four digits). */
export const MAX_SPAN_COUNT = 9999
/**
 * The name of the span Notion's "relative to today" builds from its three parts: This, Past or
 * Next; how many (Past and Next only); and day, week, month or year. One week, month or year
 * takes the listed name (`past_week`), so a rule built here and one picked from RELATIVE_SPANS
 * are the same rule; anything else is a custom span (`past:2:week`, `next:1:day`).
 */
export function spanName(dir: 'this' | 'past' | 'next', count: number, unit: DateUnit): string {
	if (dir === 'this') return `this_${unit}`
	const n = Math.min(MAX_SPAN_COUNT, Math.max(1, Math.floor(Number.isFinite(count) ? count : 1)))
	return n === 1 && unit !== 'day' ? `${dir}_${unit}` : relativeSpanName(dir, n, unit)
}

/**
 * Two fixed days as one value, for "is between": `2026-12-01/2026-12-09` (ISO 8601's interval),
 * first and last included. `dateRange` reads it back in order; undefined when it isn't two days.
 */
export const dateRangeName = (from: string, to: string) => (from <= to ? `${from}/${to}` : `${to}/${from}`)
export function dateRange(v: unknown): [string, string] | undefined {
	const m = typeof v === 'string' ? /^(\d{4}-\d{2}-\d{2})\/(\d{4}-\d{2}-\d{2})$/.exec(v) : null
	if (!m) return undefined
	return m[1] <= m[2] ? [m[1], m[2]] : [m[2], m[1]]
}

/**
 * The days a span covers on the day `now` falls on, first and last included: the past week is the
 * seven days before today and today, the next month today to the same day next month, this week
 * Sunday to Saturday (Monday to Sunday with `weekStart` 1). Undefined when the name isn't a span.
 */
export function relativeSpan(name: unknown, now: Date, weekStart: 0 | 1 = 0): [string, string] | undefined {
	const s = readSpan(name)
	if (!s) return undefined
	const today = dayKey(now)
	if (s.dir === 'this') {
		if (s.unit === 'day') return [today, today]
		if (s.unit === 'week') {
			const first = addDays(today, -((now.getDay() - weekStart + 7) % 7))
			return [first, addDays(first, 6)]
		}
		if (s.unit === 'month') {
			const first = today.slice(0, 8) + '01'
			return [first, addDays(addMonths(first, 1), -1)]
		}
		return [today.slice(0, 4) + '-01-01', today.slice(0, 4) + '-12-31']
	}
	const n = s.dir === 'past' ? -s.count : s.count
	const other = s.unit === 'day' ? addDays(today, n) : s.unit === 'week' ? addDays(today, n * 7) : addMonths(today, s.unit === 'month' ? n : n * 12)
	return s.dir === 'past' ? [other, today] : [today, other]
}

/** What a span is called: its RELATIVE_SPANS label, or a custom one's ("Past 2 weeks", "Next 1 day"). Undefined when it isn't one. */
export function relativeSpanLabel(name: unknown): string | undefined {
	const listed = RELATIVE_SPANS.find((c) => c.value === name)
	if (listed) return listed.label
	const s = readSpan(name)
	if (!s) return undefined
	if (s.dir === 'this') return s.unit === 'day' ? 'Today' : undefined
	return `${s.dir === 'past' ? 'Past' : 'Next'} ${s.count} ${s.unit}${s.count === 1 ? '' : 's'}`
}

/** Whether a rule's value names a day or a span relative to today, rather than a fixed date. */
export const isRelativeDate = (v: unknown) => relativeDay(v, new Date(0)) !== undefined || readSpan(v) !== undefined
