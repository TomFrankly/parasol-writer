/**
 * Unicode date-field patterns (the same fields Intl uses).
 * yyyy is the calendar year. YYYY is the ISO week-year. D is the day of the year.
 * Text in single quotes is copied through. Names are English.
 */

import { storedCalendarDay } from './calendar-date'

const PATTERN_LIMIT = 200
const LOCALE = 'en-US'

export class FormatDateError extends Error {
	constructor(message: string) {
		super(message)
		this.name = 'FormatDateError'
	}
}

type Clock = {
	year: number
	month: number
	day: number
	hour: number
	minute: number
	second: number
	ms: number
	offsetMinutes: number
}

type Zone =
	| { kind: 'iana'; timeZone: string }
	| { kind: 'offset'; minutes: number; label: string }

const OFFSET =
	/^(?:(UTC|GMT)\s*)?([+-])(\d{1,2})(?::?(\d{2}))?$/i

function pad(value: number, width: number): string {
	return String(Math.abs(Math.trunc(value))).padStart(width, '0')
}

function ordinal(n: number): string {
	const teen = n % 100
	if (teen >= 11 && teen <= 13) return `${n}th`
	switch (n % 10) {
		case 1:
			return `${n}st`
		case 2:
			return `${n}nd`
		case 3:
			return `${n}rd`
		default:
			return `${n}th`
	}
}

function localZone(): string {
	return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
}

function resolveZone(input: string | undefined): Zone {
	const trimmed = input?.trim() ?? ''
	if (!trimmed) return { kind: 'iana', timeZone: localZone() }
	if (/^(?:UTC|GMT|Z)$/i.test(trimmed)) return { kind: 'iana', timeZone: 'UTC' }
	try {
		Intl.DateTimeFormat(LOCALE, { timeZone: trimmed })
		return { kind: 'iana', timeZone: trimmed }
	} catch {
		/* an offset, or not a zone */
	}
	const match = OFFSET.exec(trimmed.replace(/\s+/g, ''))
	if (!match) {
		throw new FormatDateError(
			`${trimmed} is not a time zone. Use an IANA name, such as America/New_York, or an offset, such as UTC-5.`,
		)
	}
	const hours = Number(match[3])
	const mins = match[4] ? Number(match[4]) : 0
	if (hours > 14 || mins > 59) {
		throw new FormatDateError(`${trimmed} is not a time zone.`)
	}
	const sign = match[2] === '-' ? -1 : 1
	const minutes = sign * (hours * 60 + mins)
	const prefix = (match[1] || 'UTC').toUpperCase()
	const label = `${prefix}${match[2]}${hours}${mins ? `:${pad(mins, 2)}` : ''}`
	return { kind: 'offset', minutes, label }
}

function wallClock(date: Date, timeZone: string): Clock {
	const fmt = new Intl.DateTimeFormat(LOCALE, {
		timeZone,
		hourCycle: 'h23',
		year: 'numeric',
		month: '2-digit',
		day: '2-digit',
		hour: '2-digit',
		minute: '2-digit',
		second: '2-digit',
	})
	const bag: Record<string, string> = {}
	for (const part of fmt.formatToParts(date)) {
		if (part.type !== 'literal') bag[part.type] = part.value
	}
	let hour = Number(bag.hour)
	if (hour === 24) hour = 0
	const clock: Clock = {
		year: Number(bag.year),
		month: Number(bag.month),
		day: Number(bag.day),
		hour,
		minute: Number(bag.minute),
		second: Number(bag.second),
		ms: date.getUTCMilliseconds(),
		offsetMinutes: 0,
	}
	const asUTC = Date.UTC(
		clock.year,
		clock.month - 1,
		clock.day,
		clock.hour,
		clock.minute,
		clock.second,
		clock.ms,
	)
	clock.offsetMinutes = Math.round((asUTC - date.getTime()) / 60000)
	return clock
}

function offsetClock(date: Date, minutes: number): Clock {
	const shifted = new Date(date.getTime() + minutes * 60000)
	const clock = wallClock(shifted, 'UTC')
	clock.offsetMinutes = minutes
	return clock
}

function clockFor(
	value: string,
	zone: Zone,
): { clock: Clock; zoneDate: Date; stamp: Date } {
	const instant = new Date(value)
	if (Number.isNaN(instant.getTime())) {
		throw new FormatDateError('That date is not valid.')
	}
	const calendar = storedCalendarDay(value)
	const probe =
		calendar ?
			new Date(Date.UTC(calendar.year, calendar.month - 1, calendar.day, 12))
		:	instant
	const zoned =
		zone.kind === 'offset' ? offsetClock(probe, zone.minutes) : wallClock(probe, zone.timeZone)
	if (!calendar) return { clock: zoned, zoneDate: instant, stamp: instant }
	return {
		clock: {
			...zoned,
			year: calendar.year,
			month: calendar.month,
			day: calendar.day,
			hour: 0,
			minute: 0,
			second: 0,
			ms: 0,
		},
		zoneDate: probe,
		stamp: new Date(Date.UTC(calendar.year, calendar.month - 1, calendar.day)),
	}
}

function isoWeek(year: number, month: number, day: number): {
	week: number
	year: number
} {
	const date = new Date(Date.UTC(year, month - 1, day))
	const weekday = date.getUTCDay() || 7
	date.setUTCDate(date.getUTCDate() + 4 - weekday)
	const weekYear = date.getUTCFullYear()
	const start = new Date(Date.UTC(weekYear, 0, 1))
	const week = Math.ceil(
		((date.getTime() - start.getTime()) / 86400000 + 1) / 7,
	)
	return { week, year: weekYear }
}

function dayOfYear(year: number, month: number, day: number): number {
	const start = Date.UTC(year, 0, 1)
	const current = Date.UTC(year, month - 1, day)
	return Math.floor((current - start) / 86400000) + 1
}

function fieldPart(
	date: Date,
	timeZone: string,
	options: Intl.DateTimeFormatOptions,
	type: Intl.DateTimeFormatPartTypes,
): string {
	const parts = new Intl.DateTimeFormat(LOCALE, { timeZone, ...options }).formatToParts(
		date,
	)
	return parts.find((part) => part.type === type)?.value ?? ''
}

function textOf(date: Date, timeZone: string, options: Intl.DateTimeFormatOptions): string {
	return new Intl.DateTimeFormat(LOCALE, { timeZone, ...options }).format(date)
}

function offsetText(minutes: number, width: number): string {
	const sign = minutes < 0 ? '-' : '+'
	const abs = Math.abs(minutes)
	const hours = Math.floor(abs / 60)
	const mins = abs % 60
	if (width >= 5) return `${sign}${pad(hours, 2)}:${pad(mins, 2)}`
	if (width === 4) return `GMT${sign}${pad(hours, 2)}:${pad(mins, 2)}`
	return `${sign}${pad(hours, 2)}${pad(mins, 2)}`
}

function yearText(value: number, width: number): string {
	if (width === 2) return pad(value % 100, 2)
	return pad(value, width)
}

function render(
	token: string,
	clock: Clock,
	nameDate: Date,
	zoneDate: Date,
	stamp: Date,
	zone: Zone,
): string {
	const kind = token[0]
	const width = token.length
	const timeZone = zone.kind === 'iana' ? zone.timeZone : 'UTC'
	const week = isoWeek(clock.year, clock.month, clock.day)
	switch (kind) {
		case 'y':
			return yearText(clock.year, width)
		case 'Y':
			return yearText(week.year, width)
		case 'M':
		case 'L':
			if (width === 1) return String(clock.month)
			if (width === 2) return pad(clock.month, 2)
			if (width === 3) return textOf(nameDate, 'UTC', { month: 'short' })
			if (width === 4) return textOf(nameDate, 'UTC', { month: 'long' })
			if (width === 5) return textOf(nameDate, 'UTC', { month: 'narrow' })
			break
		case 'd':
			return pad(clock.day, width)
		case 'D':
			return pad(dayOfYear(clock.year, clock.month, clock.day), width)
		case 'E':
			if (width <= 3) return textOf(nameDate, 'UTC', { weekday: 'short' })
			if (width === 4) return textOf(nameDate, 'UTC', { weekday: 'long' })
			if (width === 5) return textOf(nameDate, 'UTC', { weekday: 'narrow' })
			break
		case 'e':
			if (width <= 2) {
				const local = nameDate.getUTCDay() + 1
				return width === 2 ? pad(local, 2) : String(local)
			}
			if (width === 3) return textOf(nameDate, 'UTC', { weekday: 'short' })
			if (width === 4) return textOf(nameDate, 'UTC', { weekday: 'long' })
			if (width === 5) return textOf(nameDate, 'UTC', { weekday: 'narrow' })
			break
		case 'a':
			// AM or PM (a to aaaa), A or P (aaaaa), as in Unicode date patterns.
			if (width === 5) return clock.hour < 12 ? 'a' : 'p'
			return clock.hour < 12 ? 'AM' : 'PM'
		case 'h': {
			const hour = clock.hour % 12 || 12
			return width >= 2 ? pad(hour, 2) : String(hour)
		}
		case 'H':
			return width >= 2 ? pad(clock.hour, 2) : String(clock.hour)
		case 'K': {
			const hour = clock.hour % 12
			return width >= 2 ? pad(hour, 2) : String(hour)
		}
		case 'k': {
			const hour = clock.hour === 0 ? 24 : clock.hour
			return width >= 2 ? pad(hour, 2) : String(hour)
		}
		case 'm':
			return width >= 2 ? pad(clock.minute, 2) : String(clock.minute)
		case 's':
			return width >= 2 ? pad(clock.second, 2) : String(clock.second)
		case 'S': {
			const digits =
				width === 1 ? Math.floor(clock.ms / 100)
				: width === 2 ? Math.floor(clock.ms / 10)
				: clock.ms
			return pad(digits, Math.min(width, 3))
		}
		case 'Q': {
			const quarter = Math.floor((clock.month - 1) / 3) + 1
			if (width === 1) return String(quarter)
			if (width === 2) return pad(quarter, 2)
			if (width === 3) return `Q${quarter}`
			if (width === 4) return `${ordinal(quarter)} quarter`
			break
		}
		case 'w':
			return width >= 2 ? pad(week.week, 2) : String(week.week)
		case 'z':
			if (zone.kind === 'offset') return zone.label
			return fieldPart(
				zoneDate,
				timeZone,
				{
					year: 'numeric',
					timeZoneName: width >= 4 ? 'long' : 'short',
				},
				'timeZoneName',
			)
		case 'Z':
			if (width > 5) break
			return offsetText(clock.offsetMinutes, width)
		case 'X':
			return String(Math.floor(stamp.getTime() / 1000))
		case 'x':
			return String(stamp.getTime())
		case 'G':
			return fieldPart(
				nameDate,
				'UTC',
				{ year: 'numeric', era: width >= 4 ? 'long' : 'short' },
				'era',
			)
		default:
			throw new FormatDateError(`Unknown date field "${token}".`)
	}
	throw new FormatDateError(`Unknown date field "${token}".`)
}

function applyPattern(
	pattern: string,
	clock: Clock,
	zoneDate: Date,
	stamp: Date,
	zone: Zone,
): string {
	const nameDate = new Date(
		Date.UTC(
			clock.year,
			clock.month - 1,
			clock.day,
			clock.hour,
			clock.minute,
			clock.second,
		),
	)
	let out = ''
	let i = 0
	while (i < pattern.length) {
		const ch = pattern[i]
		if (ch === "'") {
			let j = i + 1
			let literal = ''
			let closed = false
			while (j < pattern.length) {
				if (pattern[j] === "'") {
					if (pattern[j + 1] === "'") {
						literal += "'"
						j += 2
						continue
					}
					j += 1
					closed = true
					break
				}
				literal += pattern[j]
				j += 1
			}
			if (!closed) throw new FormatDateError("This pattern has an unclosed '.")
			out += literal
			i = j
			continue
		}
		if (/[A-Za-z]/.test(ch)) {
			let j = i + 1
			while (j < pattern.length && pattern[j] === ch) j += 1
			out += render(pattern.slice(i, j), clock, nameDate, zoneDate, stamp, zone)
			i = j
			continue
		}
		out += ch
		i += 1
	}
	return out
}

/** Format a stored formula date. `value` is the date's start string. */
export function formatDatePattern(
	value: string,
	pattern: string,
	timeZone?: string,
): string {
	if (pattern.length > PATTERN_LIMIT) {
		throw new FormatDateError('This date pattern is too long.')
	}
	const asked = Boolean(timeZone?.trim())
	const zone = resolveZone(timeZone)
	const effective =
		!asked && storedCalendarDay(value) ?
			({ kind: 'iana', timeZone: 'UTC' } satisfies Zone)
		:	zone
	const { clock, zoneDate, stamp } = clockFor(value, effective)
	return applyPattern(pattern, clock, zoneDate, stamp, effective)
}
