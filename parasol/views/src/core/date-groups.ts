/**
 * The groups a date property's rows fall in, by the view's "Date by" (GroupRule.dateBy, Notion's):
 * by the day, the week, the month (the default), the year, or relative to today (Today, Yesterday,
 * Next 7 days, … and then by month). Every key names a span of days, so a source that groups in its
 * own store (core/sql) can ask for one group's rows with `dateGroupSpan`.
 */
import { addDays } from './relative-dates'

export type DateBy = 'relative' | 'day' | 'week' | 'month' | 'year'

/** The choices, as Notion's Group panel lists them. */
export const DATE_BY: { id: DateBy; label: string }[] = [
	{ id: 'relative', label: 'Relative' },
	{ id: 'day', label: 'Day' },
	{ id: 'week', label: 'Week' },
	{ id: 'month', label: 'Month' },
	{ id: 'year', label: 'Year' },
]

const pad = (n: number) => String(n).padStart(2, '0')
const localDay = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const utc = (day: string) => new Date(`${day}T00:00:00Z`)
const MONTH = new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric', timeZone: 'UTC' })
const DAY = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })
const daysBetween = (a: string, b: string) => Math.round((utc(b).getTime() - utc(a).getTime()) / 86_400_000)
const nextMonth = (month: string) => {
	const [y, m] = month.split('-').map(Number)
	return m === 12 ? `${y + 1}-01` : `${y}-${pad(m + 1)}`
}

/** Relative groups, nearest first on each side of today: [key, label, first offset, last offset]. */
const RELATIVE: [string, string, number, number][] = [
	['r:past-30', 'Previous 30 days', -30, -8],
	['r:past-7', 'Previous 7 days', -7, -2],
	['r:yesterday', 'Yesterday', -1, -1],
	['r:today', 'Today', 0, 0],
	['r:tomorrow', 'Tomorrow', 1, 1],
	['r:next-7', 'Next 7 days', 2, 7],
	['r:next-30', 'Next 30 days', 8, 30],
]

/** The first day of the week `day` is in. */
const weekOf = (day: string, weekStart: 0 | 1) => addDays(day, -((utc(day).getUTCDay() - weekStart + 7) % 7))

/** The group a day (`YYYY-MM-DD`) falls in. */
export function dateGroup(day: string, by: DateBy = 'month', now = new Date(), weekStart: 0 | 1 = 0): { key: string; label: string } {
	if (by === 'day') return { key: day, label: DAY.format(utc(day)) }
	if (by === 'year') return { key: day.slice(0, 4), label: day.slice(0, 4) }
	if (by === 'week') {
		const first = weekOf(day, weekStart)
		return { key: `w:${first}`, label: `Week of ${DAY.format(utc(first))}` }
	}
	if (by === 'relative') {
		const off = daysBetween(localDay(now), day)
		const r = RELATIVE.find(([, , a, b]) => off >= a && off <= b)
		if (r) return { key: r[0], label: r[1] }
	}
	return { key: day.slice(0, 7), label: MONTH.format(utc(`${day.slice(0, 7)}-01`)) }
}

/**
 * The days a group's key covers, `[first, after)` (`after` is the day past its last), or undefined
 * for a key that isn't one. A month seen relative to today leaves out the days a nearer group has.
 */
export function dateGroupSpan(key: string, by: DateBy = 'month', now = new Date()): [string, string] | undefined {
	const today = localDay(now)
	const rel = RELATIVE.find(([k]) => k === key)
	if (rel) return [addDays(today, rel[2]), addDays(today, rel[3] + 1)]
	if (key.startsWith('w:')) return [key.slice(2), addDays(key.slice(2), 7)]
	if (/^\d{4}-\d{2}-\d{2}$/.test(key)) return [key, addDays(key, 1)]
	if (/^\d{4}$/.test(key)) return [`${key}-01-01`, `${Number(key) + 1}-01-01`]
	if (!/^\d{4}-\d{2}$/.test(key)) return undefined
	let span: [string, string] = [`${key}-01`, `${nextMonth(key)}-01`]
	if (by === 'relative') {
		const near = [addDays(today, -30), addDays(today, 31)]
		if (span[0] < near[0] && span[1] > near[0]) span = [span[0], near[0]]
		else if (span[0] < near[1] && span[1] > near[1]) span = [near[1], span[1]]
	}
	return span
}
