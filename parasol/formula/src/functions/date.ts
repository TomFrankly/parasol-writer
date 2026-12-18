/** ISO 8601 dates, including Notion's short forms. Seconds are dropped. */
import type { FormulaCallContext, FormulaFunctionSpec, FormulaValue } from '../types'

import { localCalendarDay } from '../calendar-date'
import { FormatDateError, formatDatePattern } from '../format-date'
import { EMPTY, makeDate, makeNumber, makeText, textOf } from '../values'

const leap = (year: number) =>
	year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0)

export function parseISODate(input: string, now: Date): Date | null {
	const source = input.trim()
	const short = /^(\d{2})$/.exec(source)
	if (short) {
		const n = Number(short[1])
		const date = new Date(
			Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
		)
		if (n >= 24) date.setUTCDate(date.getUTCDate() + Math.floor(n / 24))
		else date.setUTCHours(n)
		return date
	}
	const match =
		/^(\d{4})(?:-?(\d{3})|-?W(\d{2})-?([1-7])|-?(\d{2})-?(\d{2}))(?:T(\d{2}):?(\d{2})(?::?\d{2}(?:\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?)?$/.exec(
			source,
		)
	if (!match) return null
	let year = Number(match[1])
	let month: number
	let day: number
	if (match[2]) {
		const ordinal = Number(match[2])
		if (ordinal < 1 || ordinal > (leap(year) ? 366 : 365)) return null
		const ordinalDate = new Date(Date.UTC(year, 0, ordinal))
		month = ordinalDate.getUTCMonth()
		day = ordinalDate.getUTCDate()
	} else if (match[3]) {
		const week = Number(match[3])
		if (week < 1 || week > 53) return null
		const jan4 = Date.UTC(year, 0, 4)
		const days =
			(week - 1) * 7 +
			(Number(match[4]) - 1) -
			((new Date(jan4).getUTCDay() + 6) % 7) +
			3
		const date = new Date(Date.UTC(year, 0, 1 + days))
		month = date.getUTCMonth()
		day = date.getUTCDate()
		year = date.getUTCFullYear()
	} else {
		month = Number(match[5]) - 1
		day = Number(match[6])
	}
	const hour = match[7] ? Number(match[7]) : 0
	const minute = match[8] ? Number(match[8]) : 0
	if (hour > 23 || minute > 59) return null
	let offset = 0
	if (match[9] && match[9] !== 'Z') {
		const sign = match[9][0] === '-' ? -1 : 1
		offset = sign * (Number(match[9].slice(1, 3)) * 60 + Number(match[9].slice(-2)))
		if (Math.abs(offset) > 14 * 60) return null
	}
	const date = new Date(Date.UTC(year, month, day, hour, minute) - offset * 60000)
	const shifted = new Date(date.getTime() + offset * 60000)
	const ok =
		shifted.getUTCFullYear() === year &&
		shifted.getUTCMonth() === month &&
		shifted.getUTCDate() === day
	if (!ok || Number.isNaN(date.getTime())) return null
	return date
}

const UNITS = {
	year: 'years',
	years: 'years',
	month: 'months',
	months: 'months',
	week: 'weeks',
	weeks: 'weeks',
	day: 'days',
	days: 'days',
	hour: 'hours',
	hours: 'hours',
	minute: 'minutes',
	minutes: 'minutes',
} as const

type DateUnit = (typeof UNITS)[keyof typeof UNITS]

const UNIT_MS: Record<Exclude<DateUnit, 'years' | 'months'>, number> = {
	weeks: 7 * 24 * 60 * 60 * 1000,
	days: 24 * 60 * 60 * 1000,
	hours: 60 * 60 * 1000,
	minutes: 60 * 1000,
}

function asDate(value: FormulaValue, name: string, ctx: FormulaCallContext): Date {
	if (value.type !== 'date') ctx.fail(`${name}() needs a date.`)
	const time = Date.parse(value.value.start)
	if (!Number.isFinite(time)) ctx.fail('That date is not valid.')
	return new Date(time)
}

function asAmount(value: FormulaValue | undefined, ctx: FormulaCallContext): number {
	if (!value || value.type !== 'number' || !Number.isFinite(value.value)) {
		ctx.fail('The amount needs to be a number.')
	}
	return value.value
}

function asUnit(value: FormulaValue | undefined, ctx: FormulaCallContext): DateUnit {
	const name = value && value.type !== 'empty' ? textOf(value).trim().toLowerCase() : ''
	const unit = UNITS[name as keyof typeof UNITS]
	if (!unit) {
		ctx.fail('The unit is years, months, weeks, days, hours, or minutes.')
	}
	return unit
}

/** Move by calendar months, keeping the day when that month has it. */
function addMonths(date: Date, months: number): Date {
	const day = date.getUTCDate()
	const next = new Date(
		Date.UTC(
			date.getUTCFullYear(),
			date.getUTCMonth() + months,
			1,
			date.getUTCHours(),
			date.getUTCMinutes(),
			date.getUTCSeconds(),
			date.getUTCMilliseconds(),
		),
	)
	const last = new Date(
		Date.UTC(next.getUTCFullYear(), next.getUTCMonth() + 1, 0),
	).getUTCDate()
	next.setUTCDate(Math.min(day, last))
	return next
}

function shiftDate(date: Date, amount: number, unit: DateUnit, ctx: FormulaCallContext): Date {
	if (unit === 'years' || unit === 'months') {
		if (!Number.isInteger(amount)) {
			ctx.fail('Years and months need a whole number.')
		}
		return addMonths(date, unit === 'years' ? amount * 12 : amount)
	}
	return new Date(date.getTime() + amount * UNIT_MS[unit])
}

function shiftValue(
	value: FormulaValue,
	amount: number,
	unit: DateUnit,
	name: string,
	ctx: FormulaCallContext,
): FormulaValue {
	const start = shiftDate(asDate(value, name, ctx), amount, unit, ctx)
	let end: string | null = null
	if (value.type === 'date' && value.value.end) {
		const endTime = Date.parse(value.value.end)
		if (Number.isFinite(endTime)) {
			end = shiftDate(new Date(endTime), amount, unit, ctx).toISOString()
		}
	}
	return makeDate(start.toISOString(), end)
}

function betweenDates(earlier: Date, later: Date, unit: DateUnit): number {
	if (unit === 'years' || unit === 'months') {
		const months =
			(later.getUTCFullYear() - earlier.getUTCFullYear()) * 12 +
			(later.getUTCMonth() - earlier.getUTCMonth())
		const count = unit === 'years' ? Math.trunc(months / 12) : months
		const span = unit === 'years' ? count * 12 : months
		const shifted = addMonths(earlier, span)
		if (shifted.getTime() <= later.getTime()) return count
		if (count > 0) return count - 1
		if (count < 0) return count + 1
		return 0
	}
	return Math.trunc((later.getTime() - earlier.getTime()) / UNIT_MS[unit])
}

function part(value: FormulaValue, name: string, ctx: FormulaCallContext, read: (date: Date) => number): FormulaValue {
	return makeNumber(read(asDate(value, name, ctx)))
}

const RANGE_MARK = /\s*(?:–|—|→)\s*|\s+-\s+|\s+->\s+/

function parseDateText(input: string, now: Date): Date | null {
	const iso = parseISODate(input, now)
	if (iso) return iso
	const slashed = /^(\d{4})\/(\d{2})\/(\d{2})$/.exec(input.trim())
	if (!slashed) return null
	return parseISODate(`${slashed[1]}-${slashed[2]}-${slashed[3]}`, now)
}

function splitRangeText(text: string): [string, string] | null {
	const marked = text.split(RANGE_MARK)
	if (marked.length === 2 && marked[0] && marked[1]) return [marked[0], marked[1]]
	const slash = /^([^/]+)\/([^/]+)$/.exec(text)
	if (!slash) return null
	return [slash[1], slash[2]]
}

/** A date value, or text that is one date or two dates written as a range. */
function readRange(
	value: FormulaValue,
	name: string,
	ctx: FormulaCallContext,
): { start: string; end: string | null } | null {
	if (value.type === 'empty') return null
	if (value.type === 'date') {
		if (!Number.isFinite(Date.parse(value.value.start))) ctx.fail('That date is not valid.')
		if (value.value.end && !Number.isFinite(Date.parse(value.value.end))) {
			ctx.fail('That date is not valid.')
		}
		return { start: value.value.start, end: value.value.end }
	}
	if (value.type !== 'text' && value.type !== 'richtext') ctx.fail(`${name}() needs a date.`)
	const text = textOf(value).trim()
	if (!text) return null
	const parts = splitRangeText(text)
	const start = parseDateText(parts ? parts[0] : text, ctx.now())
	if (!start) ctx.fail(`${name}() needs a date.`)
	if (!parts) return { start: start.toISOString(), end: null }
	const end = parseDateText(parts[1], ctx.now())
	if (!end) ctx.fail(`${name}() needs a date.`)
	return { start: start.toISOString(), end: end.toISOString() }
}

export const dateFunctions: FormulaFunctionSpec[] = [
	{
		name: 'now',
		category: 'date',
		description: 'Returns the current date and time.',
		params: [],
		returns: 'date',
		examples: [{ formula: 'now()', result: 'date' }],
		impl: (_args, ctx) => makeDate(ctx.now().toISOString()),
	},
	{
		name: 'today',
		category: 'date',
		description: 'Returns the current date.',
		params: [],
		returns: 'date',
		examples: [{ formula: 'today()', result: 'date' }],
		impl: (_args, ctx) => makeDate(localCalendarDay(ctx.now())),
	},
	{
		name: 'parseDate',
		category: 'date',
		description:
			'Turns an ISO 8601 date into a date. Returns empty if the text is not a date.',
		params: [
			{
				name: 'date',
				type: 'text',
				description: 'An ISO 8601 date, like 2024-03-12 or 2024-03-12T09:30Z',
			},
		],
		returns: 'date',
		examples: [
			{ formula: 'parseDate("2023-07-29")', result: '2023-07-29T00:00:00.000Z' },
			{ formula: 'parseDate("not a date")', result: 'empty' },
		],
		impl: (args, ctx) => {
			const date = parseISODate(textOf(args[0] as FormulaValue), ctx.now())
			return date ? makeDate(date.toISOString()) : EMPTY
		},
	},
	{
		name: 'dateRange',
		category: 'date',
		description: 'Builds a date range from a start date and an end date.',
		params: [
			{ name: 'start', type: 'date', description: 'The first date' },
			{ name: 'end', type: 'date', description: 'The last date' },
		],
		returns: 'date',
		examples: [
			{
				formula: 'dateRange(parseDate("2023-07-29"), parseDate("2023-07-30"))',
				result: 'date',
			},
		],
		impl: (args, ctx) =>
			makeDate(
				asDate(args[0] as FormulaValue, 'dateRange', ctx).toISOString(),
				asDate(args[1] as FormulaValue, 'dateRange', ctx).toISOString(),
			),
	},
	{
		name: 'dateStart',
		category: 'date',
		description:
			'The start of a date or date range, as its own date. A range string works too, such as 2023-07-29/2023-07-30.',
		params: [
			{
				name: 'date',
				type: ['date', 'text'],
				description: 'A date, or text that names a date or a range',
			},
		],
		returns: 'date',
		examples: [
			{
				formula:
					'dateStart(dateRange(parseDate("2023-07-29"), parseDate("2023-07-30")))',
				result: '2023-07-29T00:00:00.000Z',
			},
			{
				formula: 'dateStart("2023-07-29/2023-07-30")',
				result: '2023-07-29T00:00:00.000Z',
			},
		],
		impl: (args, ctx) => {
			const range = readRange(args[0] as FormulaValue, 'dateStart', ctx)
			return range ? makeDate(range.start) : EMPTY
		},
	},
	{
		name: 'dateEnd',
		category: 'date',
		description:
			'The end of a date range, as its own date. A date with no end returns that date. A range string works too.',
		params: [
			{
				name: 'date',
				type: ['date', 'text'],
				description: 'A date, or text that names a date or a range',
			},
		],
		returns: 'date',
		examples: [
			{
				formula:
					'dateEnd(dateRange(parseDate("2023-07-29"), parseDate("2023-07-30")))',
				result: '2023-07-30T00:00:00.000Z',
			},
			{
				formula: 'dateEnd("2023/07/29 – 2023/07/30")',
				result: '2023-07-30T00:00:00.000Z',
			},
		],
		impl: (args, ctx) => {
			const range = readRange(args[0] as FormulaValue, 'dateEnd', ctx)
			if (!range) return EMPTY
			return makeDate(range.end ?? range.start)
		},
	},
	{
		name: 'formatDate',
		category: 'date',
		description:
			'Formats a date as text. The pattern uses Unicode date fields: yyyy is the year, MM the month, dd the day, HH the hour from 00 to 23, and mm the minute. YYYY is the week-year, and D is the day of the year. Text in single quotes is copied as-is. Month and weekday names are English. An optional timezone is an IANA name, such as America/New_York, or an offset such as UTC-5. A date with no time stays on that calendar day. The result is text.',
		params: [
			{
				name: 'date',
				type: 'date',
				description: 'The date to format',
			},
			{
				name: 'pattern',
				type: 'text',
				description: 'Unicode date fields, such as yyyy/MM/dd',
			},
			{
				name: 'timezone',
				type: 'text',
				optional: true,
				description: 'An IANA time zone or a UTC offset. Omit it for the local zone.',
			},
		],
		returns: 'text',
		marks: 'plain',
		examples: [
			{
				formula: 'formatDate(parseDate("2023-07-29"), "yyyy/MM/dd")',
				result: '"2023/07/29"',
			},
			{
				formula: 'formatDate(parseDate("2023-07-29"), "MMMM d, yyyy")',
				result: '"July 29, 2023"',
			},
		],
		impl: (args, ctx) => {
			const date = args[0] as FormulaValue
			if (date.type !== 'date') return ctx.fail('formatDate() needs a date.')
			const pattern = textOf(args[1] as FormulaValue)
			const zone =
				args[2] ? textOf(args[2] as FormulaValue) : undefined
			try {
				return makeText(formatDatePattern(date.value.start, pattern, zone))
			} catch (error) {
				if (error instanceof FormatDateError) ctx.fail(error.message)
				throw error
			}
		},
	},
	{
		name: 'dateAdd',
		category: 'date',
		description:
			'Adds years, months, weeks, days, hours, or minutes to a date. A date with no time stays on that calendar day.',
		params: [
			{ name: 'date', type: 'date', description: 'The date' },
			{ name: 'amount', type: 'number', description: 'How many units to add' },
			{
				name: 'unit',
				type: 'text',
				description: 'years, months, weeks, days, hours, or minutes',
			},
		],
		returns: 'date',
		examples: [
			{
				formula: 'dateAdd(parseDate("2023-07-29"), 1, "days")',
				result: '2023-07-30T00:00:00.000Z',
			},
		],
		impl: (args, ctx) =>
			shiftValue(
				args[0] as FormulaValue,
				asAmount(args[1] as FormulaValue, ctx),
				asUnit(args[2] as FormulaValue, ctx),
				'dateAdd',
				ctx,
			),
	},
	{
		name: 'dateSubtract',
		category: 'date',
		description:
			'Subtracts years, months, weeks, days, hours, or minutes from a date. A date with no time stays on that calendar day.',
		params: [
			{ name: 'date', type: 'date', description: 'The date' },
			{ name: 'amount', type: 'number', description: 'How many units to subtract' },
			{
				name: 'unit',
				type: 'text',
				description: 'years, months, weeks, days, hours, or minutes',
			},
		],
		returns: 'date',
		examples: [
			{
				formula: 'dateSubtract(parseDate("2023-07-29"), 1, "months")',
				result: '2023-06-29T00:00:00.000Z',
			},
		],
		impl: (args, ctx) =>
			shiftValue(
				args[0] as FormulaValue,
				-asAmount(args[1] as FormulaValue, ctx),
				asUnit(args[2] as FormulaValue, ctx),
				'dateSubtract',
				ctx,
			),
	},
	{
		name: 'dateBetween',
		category: 'date',
		description:
			'How many units later is after earlier. The unit is years, months, weeks, days, hours, or minutes.',
		params: [
			{ name: 'earlier', type: 'date', description: 'The earlier date' },
			{ name: 'later', type: 'date', description: 'The later date' },
			{
				name: 'unit',
				type: 'text',
				description: 'years, months, weeks, days, hours, or minutes',
			},
		],
		returns: 'number',
		examples: [
			{
				formula:
					'dateBetween(parseDate("2023-07-29"), parseDate("2023-08-01"), "days")',
				result: '3',
			},
		],
		impl: (args, ctx) =>
			makeNumber(
				betweenDates(
					asDate(args[0] as FormulaValue, 'dateBetween', ctx),
					asDate(args[1] as FormulaValue, 'dateBetween', ctx),
					asUnit(args[2] as FormulaValue, ctx),
				),
			),
	},
	{
		name: 'year',
		category: 'date',
		description: 'The year of a date.',
		params: [{ name: 'date', type: 'date', description: 'The date' }],
		returns: 'number',
		examples: [{ formula: 'year(parseDate("2023-07-29"))', result: '2023' }],
		impl: (args, ctx) =>
			part(args[0] as FormulaValue, 'year', ctx, (date) => date.getUTCFullYear()),
	},
	{
		name: 'month',
		category: 'date',
		description: 'The month of a date. January is 1.',
		params: [{ name: 'date', type: 'date', description: 'The date' }],
		returns: 'number',
		examples: [{ formula: 'month(parseDate("2023-07-29"))', result: '7' }],
		impl: (args, ctx) =>
			part(args[0] as FormulaValue, 'month', ctx, (date) => date.getUTCMonth() + 1),
	},
	{
		name: 'day',
		category: 'date',
		description: 'The day of the week, from 1 for Monday to 7 for Sunday.',
		params: [{ name: 'date', type: 'date', description: 'The date' }],
		returns: 'number',
		examples: [{ formula: 'day(parseDate("2023-07-10"))', result: '1' }],
		impl: (args, ctx) =>
			part(args[0] as FormulaValue, 'day', ctx, (date) => {
				const weekday = date.getUTCDay()
				return weekday === 0 ? 7 : weekday
			}),
	},
	{
		name: 'date',
		category: 'date',
		description: 'The day of the month, from 1 to 31.',
		params: [{ name: 'date', type: 'date', description: 'The date' }],
		returns: 'number',
		examples: [{ formula: 'date(parseDate("2023-07-29"))', result: '29' }],
		impl: (args, ctx) =>
			part(args[0] as FormulaValue, 'date', ctx, (date) => date.getUTCDate()),
	},
	{
		name: 'hour',
		category: 'date',
		description: 'The hour of a date, from 0 to 23. This is the time written on the date.',
		params: [{ name: 'date', type: 'date', description: 'The date' }],
		returns: 'number',
		examples: [{ formula: 'hour(parseDate("2023-07-29T15:04Z"))', result: '15' }],
		impl: (args, ctx) =>
			part(args[0] as FormulaValue, 'hour', ctx, (date) => date.getUTCHours()),
	},
	{
		name: 'minute',
		category: 'date',
		description:
			'The minute of a date, from 0 to 59. This is the time written on the date.',
		params: [{ name: 'date', type: 'date', description: 'The date' }],
		returns: 'number',
		examples: [{ formula: 'minute(parseDate("2023-07-29T15:04Z"))', result: '4' }],
		impl: (args, ctx) =>
			part(args[0] as FormulaValue, 'minute', ctx, (date) => date.getUTCMinutes()),
	},
]
