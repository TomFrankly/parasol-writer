/**
 * Where a calendar view puts its rows, as plain data: the weeks a month or a week shows, each row as
 * an event on its days (a start date, and an end when the view has an End date property), and each
 * week's events laid in lanes, a bar spanning its days, with "+N more" where a day runs out of room.
 * Only the rows on the days shown are read as dates: the rest are passed over by their text.
 */
import { addDays, dayDate, dayKey, daysBetween } from '@parasolui/ui/date-picker'
import { positionsOf } from '../core/columns'
import type { DataSource, Value } from '../core/model'
import { dayOf } from '../core/types'
import { lineStep } from '../parts/line-step'

/**
 * A row on the calendar: the days it runs (`start` to `end`, both `YYYY-MM-DD`), its time if it
 * has one, and its end's time if the end has one.
 */
export type CalEvent = { id: string; start: string; end: string; time: Date | null; endTime?: Date | null }

/** The calendar's spans: a month, a week, three days, a day. All but a month show the hours. */
export type CalSpan = 'month' | 'week' | '3day' | 'day'

/**
 * A date value as the calendar reads it: its local day (`''` when it isn't a date), and its moment in
 * ms when it's written with a time. A number rather than a Date, so a kept read can't be changed
 * through one event's Date: each event gets its own.
 */
export type DateRead = { readonly day: string; readonly ms: number | null }

const NO_DATE: DateRead = { day: '', ms: null }

/** Texts kept beyond two per row (a start and an end), so a small calendar isn't started over every few edits. */
const KEEP_SPARE = 1024

/**
 * Date values as the calendar reads them, each worked out once and kept by its text (the same text
 * is always the same day and moment), so moving to another month reads nothing it has read before.
 * `parsed` counts the values worked out. `fit` bounds it: texts no row holds any more (after edits)
 * don't pile up past two per row.
 */
export class DateReads {
	#kept = new Map<string, DateRead>()
	parsed = 0
	get size(): number {
		return this.#kept.size
	}
	/** Starts over once it holds more than two texts per row, and some to spare. A search that narrows the rows can clear it, so clearing the search parses the month's rows once more. */
	fit(rows: number) {
		if (this.#kept.size > 2 * rows + KEEP_SPARE) this.#kept.clear()
	}
	read(v: Value): DateRead {
		if (typeof v !== 'string') return NO_DATE
		let r = this.#kept.get(v)
		if (!r) {
			this.parsed++
			const day = dayOf(v)
			r = day ? { day, ms: v.includes('T') ? new Date(v).getTime() : null } : NO_DATE
			this.#kept.set(v, r)
		}
		return r
	}
}

/**
 * Days a date value's text can be from the day it falls on: a moment's zone and the viewer's (a day
 * at most each) and a day past the month's end that rolls over (three at most), with room to spare.
 */
const SLACK = 7

/**
 * The rows that have a date, as events, in the order given (the view's). An end before the start is
 * ignored. With `span` (the first and last day shown), only the events on those days: a row whose
 * date is written well outside them (its text starts with a day more than a week away, and so does
 * its end's) is passed over before its date is read. `value` gets each row's place in `rows` too.
 */
export function eventsIn(rows: readonly string[], value: (row: string, field: string, at: number) => Value, field: string, endField: string | null, span: readonly [string, string] | null, dates: DateReads): CalEvent[] {
	const out: CalEvent[] = []
	// Every date value starts with its `YYYY-MM-DD`, so comparing the text with these finds the far ones.
	const lo = span ? addDays(span[0], -SLACK) : ''
	const hi = span ? addDays(span[1], SLACK + 1) : ''
	for (let at = 0; at < rows.length; at++) {
		const id = rows[at]
		const v = value(id, field, at)
		let w: Value | undefined
		if (span) {
			if (typeof v !== 'string' || v >= hi) continue
			if (v < lo) {
				if (!endField) continue
				w = value(id, endField, at)
				if (typeof w !== 'string' || w < lo) continue
			}
		}
		const s = dates.read(v)
		const start = s.day
		if (!start) continue
		if (w === undefined) w = endField ? value(id, endField, at) : null
		const r = dates.read(w)
		const e = r.day
		const time = s.ms === null ? null : new Date(s.ms)
		const endTime = typeof w === 'string' && w.includes('T') && e >= start && r.ms !== null ? new Date(r.ms) : null
		const end = e && e > start ? e : start
		if (span && (start > span[1] || end < span[0])) continue
		out.push({ id, start, end, time, endTime: endTime && time && endTime > time ? endTime : null })
	}
	return out
}

/** The rows that have a date, as events, in the order given (the view's). An end before the start is ignored. */
export function eventsOf(rows: readonly string[], value: (row: string, field: string) => Value, field: string, endField: string | null): CalEvent[] {
	return eventsIn(rows, value, field, endField, null, new DateReads())
}

/**
 * Reads a field's values for rows: from the source's column (DataSource.column) by each row's place
 * in its rows, else a cell at a time. Cells wherever the column could answer otherwise than `cell`:
 * rows kept as deep state (`raw: false`), which change in place without renewing a column, and rows
 * that repeat an id (the column holds each, `cell` answers for one).
 */
export function columnReader(source: DataSource): (row: string, field: string) => Value {
	const cells = (row: string, field: string) => source.cell(row, field).value
	if (!source.column || (source as { raw?: boolean }).raw === false) return cells
	const at = positionsOf(source.rows)
	if (at.size !== source.rows.length) return cells
	const cols = new Map<string, readonly Value[]>()
	return (row, field) => {
		const i = at.get(row)
		if (i === undefined) return source.cell(row, field).value
		let col = cols.get(field)
		if (!col) cols.set(field, (col = source.column!(field)))
		return col[i]
	}
}

/** The rows' date and end values, in `rows`' order, read once (an end only where the date is text). */
export type RowDates = { rows: readonly string[]; field: string; endField: string | null; start: Value[]; end: Value[] | null }

/** Reads the rows' dates once, so moving to another month reads no cell again (eventsIn over `atRow`). */
export function rowDates(rows: readonly string[], read: (row: string, field: string) => Value, field: string, endField: string | null): RowDates {
	const start = rows.map((id) => read(id, field))
	const end = endField ? rows.map((id, i) => (typeof start[i] === 'string' ? read(id, endField) : null)) : null
	return { rows, field, endField, start, end }
}

/** A reader over `rowDates`' values, for eventsIn. */
export const atRow = (d: RowDates) => (_row: string, field: string, at: number): Value => (field === d.field ? d.start[at] : field === d.endField && d.end ? d.end[at] : null)

/** Each week's events (those on its days), in the order given: one pass over the events, not one per week. */
export function eventsByWeek(weeks: readonly (readonly string[])[], events: readonly CalEvent[]): CalEvent[][] {
	const out = weeks.map((): CalEvent[] => [])
	for (const e of events)
		for (let i = 0; i < weeks.length; i++) {
			const w = weeks[i]
			if (w.length && e.start <= w[w.length - 1] && e.end >= w[0]) out[i].push(e)
		}
	return out
}

/** The first day of the week `day` is in. */
export function weekStartOf(day: string, weekStart: 0 | 1): string {
	const dow = dayDate(day).getDay()
	return addDays(day, -((dow - weekStart + 7) % 7))
}

/** Saturday or Sunday. */
export const isWeekend = (day: string) => dayDate(day).getDay() % 6 === 0

/**
 * The days shown around `anchor`, in rows: its month's (whole weeks, four to six of them), its
 * week, three days from it, or the day. With `weekends` off, a month or a week leaves out
 * Saturdays and Sundays.
 */
export function weeksFor(anchor: string, span: CalSpan, weekStart: 0 | 1, weekends = true): string[][] {
	const keep = (days: string[]) => (weekends ? days : days.filter((d) => !isWeekend(d)))
	const week = (from: string) => keep(Array.from({ length: 7 }, (_, i) => addDays(from, i)))
	if (span === 'day') return [[anchor]]
	if (span === '3day') return [[anchor, addDays(anchor, 1), addDays(anchor, 2)]]
	if (span === 'week') return [week(weekStartOf(anchor, weekStart))]
	const first = `${anchor.slice(0, 7)}-01`
	const d = dayDate(first)
	const last = dayKey(new Date(d.getFullYear(), d.getMonth() + 1, 0))
	const weeks: string[][] = []
	for (let from = weekStartOf(first, weekStart); from <= last; from = addDays(from, 7)) weeks.push(week(from))
	return weeks
}

/** The day `n` steps on from `anchor`: months, weeks, three days or days (a month step keeps to the 1st, so it never skips one). */
export function stepAnchor(anchor: string, span: CalSpan, n: number): string {
	if (span === 'week') return addDays(anchor, 7 * n)
	if (span === '3day') return addDays(anchor, 3 * n)
	if (span === 'day') return addDays(anchor, n)
	const d = dayDate(`${anchor.slice(0, 7)}-01`)
	return dayKey(new Date(d.getFullYear(), d.getMonth() + n, 1))
}

/** The space under each lane of events, in px. */
export const LANE_GAP = 2

/** The most lines an event's title takes: an hour block's, and any event's with Title lines on Auto. */
export const MAX_TITLE_LINES = 4

/** A bar in a week: its event, the column it starts in (0–6), how many days it covers there, its lane, and whether it runs on from the week before or into the next. */
export type Bar = { ev: CalEvent; col: number; span: number; lane: number; before: boolean; after: boolean }

/**
 * A week's events in lanes: each takes the lowest lane free across its days (earlier starts first,
 * then longer ones). With `lanes` rows of room, everything fits, or `keep` rows of events stay (by
 * default all but the last, whose room "+N more" takes; fewer when an event is taller than that
 * line) and the events that don't fit in them are counted on each of their days (`more`), and
 * listed there (`hidden`).
 */
export function layWeek(week: readonly string[], events: readonly CalEvent[], lanes: number, keep = lanes - 1): { bars: Bar[]; more: number[]; hidden: CalEvent[][]; used: number } {
	const n = week.length
	const from = week[0]
	const to = week[n - 1]
	// The columns an event covers: the days shown from its start to its end (a week without its
	// weekend skips them, and an event only on a hidden day isn't shown).
	const cols = (e: CalEvent) => {
		const a = week.findIndex((d) => d >= e.start)
		let b = -1
		for (let i = n - 1; i >= 0; i--) if (week[i] <= e.end) { b = i; break }
		return a < 0 || b < a ? null : [a, b]
	}
	const order: { e: CalEvent; i: number; days: number; at: number[] }[] = []
	for (const e of events) {
		if (e.start > to || e.end < from) continue
		const at = cols(e)
		// Its length in days, worked out once rather than in every comparison.
		if (at) order.push({ e, i: order.length, days: e.start === e.end ? 0 : daysBetween(e.start, e.end), at })
	}
	order.sort((a, b) => (a.e.start < b.e.start ? -1 : a.e.start > b.e.start ? 1 : b.days - a.days || a.i - b.i))
	const taken: boolean[][] = []
	const all: Bar[] = []
	// Lanes past `lanes` are never drawn: an event that finds none free below it only needs to be
	// known as one that doesn't fit, so the search stops there.
	let over = false
	for (const { e, at } of order) {
		const [col, last] = at
		let lane = 0
		const free = (l: number) => {
			const row = taken[l]
			if (!row) return true
			for (let c = col; c <= last; c++) if (row[c]) return false
			return true
		}
		while (lane < lanes && !free(lane)) lane++
		if (lane < lanes) {
			taken[lane] ??= Array(n).fill(false)
			for (let c = col; c <= last; c++) taken[lane][c] = true
		} else over = true
		all.push({ ev: e, col, span: last - col + 1, lane, before: e.start < week[col], after: e.end > week[last] })
	}
	const used = over ? lanes + 1 : taken.length
	const more = Array(n).fill(0)
	const hidden: CalEvent[][] = Array.from({ length: n }, (): CalEvent[] => [])
	if (used <= lanes) return { bars: all, more, hidden, used }
	const room = Math.max(0, Math.min(keep, lanes))
	const bars: Bar[] = []
	for (const b of all) {
		if (b.lane < room) bars.push(b)
		else
			for (let c = b.col; c < b.col + b.span; c++) {
				more[c]++
				hidden[c].push(b.ev)
			}
	}
	return { bars, more, hidden, used: room }
}

/** An event in a day's hours: where it starts and how long it runs (minutes from midnight), and its column among the ones it overlaps. */
export type Slot = { ev: CalEvent; top: number; length: number; col: number; cols: number }

/** Whether an event goes in the hours (a time, ending the same day) rather than the all-day strip. */
export const isTimed = (e: CalEvent) => !!e.time && !Number.isNaN(e.time.getTime()) && e.start === e.end

/** Minutes from midnight. */
export const minutesOf = (d: Date) => d.getHours() * 60 + d.getMinutes()

/** How long an event with no end time runs in the hours. */
export const DEFAULT_LENGTH = 60

/**
 * A day's timed events in the hours: each from its time to its end's (an hour when it has none, a
 * quarter at least), side by side where they overlap, as calendars do: a run of overlapping events
 * shares the width, each in the first column free when it starts.
 */
export function layDay(day: string, events: readonly CalEvent[]): Slot[] {
	const list = events
		.filter((e) => isTimed(e) && e.start === day)
		.map((e) => {
			const top = minutesOf(e.time!)
			const end = e.endTime ? minutesOf(e.endTime) : top + DEFAULT_LENGTH
			return { ev: e, top, length: Math.max(15, Math.min(24 * 60, end) - top), col: 0, cols: 1 }
		})
		.sort((a, b) => a.top - b.top || b.length - a.length)
	let run: Slot[] = []
	let runEnd = -1
	const close = () => {
		const n = Math.max(1, ...run.map((s) => s.col + 1))
		for (const s of run) s.cols = n
		run = []
	}
	for (const s of list) {
		if (s.top >= runEnd) close()
		const ends: number[] = []
		for (const o of run) ends[o.col] = Math.max(ends[o.col] ?? -1, o.top + o.length)
		let col = 0
		while (ends[col] !== undefined && ends[col] > s.top) col++
		s.col = col
		run.push(s)
		runEnd = Math.max(runEnd, s.top + s.length)
	}
	close()
	return list
}

/** A day and minutes from midnight as a value, `YYYY-MM-DDTHH:mm` (minutes past the day roll on to the next). */
export function atMinutes(day: string, minutes: number): string {
	const d = addDays(day, Math.floor(minutes / 1440))
	const m = ((minutes % 1440) + 1440) % 1440
	return `${d}T${pad(Math.floor(m / 60))}:${pad(m % 60)}`
}

const pad = (n: number) => String(n).padStart(2, '0')

/**
 * A moment written as `v` was: with seconds (and what's under one) when it had them, and in its time
 * zone when it had one (`Z`, `+02:00`), else as local `YYYY-MM-DDTHH:mm`.
 */
function writtenAs(v: string, d: Date): string {
	const [, sec = '', part = '', zone = ''] = /(:\d{2}(\.\d+)?)?(z|[+-]\d{2}:?\d{2})?$/i.exec(v.slice(16)) ?? []
	const [, sign, h, m] = /([+-])(\d{2}):?(\d{2})/.exec(zone) ?? []
	const off = zone ? (sign ? (sign === '-' ? -1 : 1) * (Number(h) * 60 + Number(m)) : 0) : -d.getTimezoneOffset()
	const iso = new Date(d.getTime() + off * 60_000).toISOString()
	return `${iso.slice(0, 16)}${sec ? `${iso.slice(16, 19)}${part}` : ''}${zone}`
}

/**
 * A date value `minutes` on, as it was written: a moment moves by them (keeping its seconds and time
 * zone), a day by the whole days in them.
 */
export function shiftMinutes(v: string, minutes: number): string {
	if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return addDays(v, Math.round(minutes / 1440))
	const d = new Date(v)
	if (Number.isNaN(d.getTime())) return v
	d.setMinutes(d.getMinutes() + minutes)
	return writtenAs(v, d)
}

/**
 * A date value `n` days on, as it was written: a day stays a day; a moment keeps its time of day
 * (local), its seconds and its time zone.
 */
export function shiftDate(v: string, n: number): string {
	if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return addDays(v, n)
	const d = new Date(v)
	if (Number.isNaN(d.getTime())) return v
	d.setDate(d.getDate() + n)
	return writtenAs(v, d)
}

/** A new moment (a day and minutes from midnight) for a value that holds `v`: in the time zone `v` was written in, if it had one. */
export function momentLike(v: unknown, day: string, minutes: number): string {
	const at = atMinutes(day, minutes)
	return typeof v === 'string' && /T.*(z|[+-]\d{2}:?\d{2})$/i.test(v) ? writtenAs(v, new Date(at)) : at
}

/**
 * Where an arrow key goes from the event `from`. In a month, ↓ ↑ go to the nearest event a
 * week on or back (the same weekday when there is one) and ← → to the next or previous event by
 * date. In the hours (a week, three days, a day), ← → go to the next or previous day with events,
 * nearest in time, and ↓ ↑ to the next event that day, stopping at its ends. Events the calendar
 * doesn't draw (all on hidden weekends) are skipped; undefined when `from` isn't on the calendar.
 */
export function calendarArrow(events: readonly CalEvent[], from: string, key: string, span: CalSpan, weekStart: 0 | 1, weekends = true): string | undefined {
	const shown = events.filter((e) => weekends || !allWeekend(e))
	// By date, then time (all day first), then the view's order: the order the calendar draws them in.
	const order = shown.map((e, i) => ({ e, i, t: e.time && !Number.isNaN(e.time.getTime()) ? minutesOf(e.time) : -1 }))
	order.sort((a, b) => (a.e.start < b.e.start ? -1 : a.e.start > b.e.start ? 1 : a.t - b.t || a.i - b.i))
	const ids = order.map((o) => o.e.id)
	const at = ids.indexOf(from)
	if (at < 0) return undefined
	const by = key === 'ArrowDown' || key === 'ArrowRight' ? 1 : -1
	const across = key === 'ArrowLeft' || key === 'ArrowRight'
	/** The events in lines: by week in a month, by day in the hours. */
	const linesBy = (lineOf: (e: CalEvent) => string) => {
		const lines = new Map<string, string[]>()
		for (const o of order) {
			const k = lineOf(o.e)
			lines.set(k, [...(lines.get(k) ?? []), o.e.id])
		}
		return [...lines.values()]
	}
	const ev = new Map(order.map((o) => [o.e.id, o]))
	if (span === 'month') {
		if (across) return ids[Math.max(0, Math.min(ids.length - 1, at + by))]
		const week = (e: CalEvent) => weekStartOf(e.start, weekStart)
		return lineStep(linesBy(week), from, by, (id) => daysBetween(week(ev.get(id)!.e), ev.get(id)!.e.start))
	}
	const days = linesBy((e) => e.start)
	if (across) return lineStep(days, from, by, (id) => ev.get(id)!.t)
	const day = days.find((d) => d.includes(from))!
	return day[Math.max(0, Math.min(day.length - 1, day.indexOf(from) + by))]
}

/** Every day of the event is a Saturday or Sunday. */
function allWeekend(e: CalEvent) {
	for (let d = e.start; d <= e.end; d = addDays(d, 1)) if (!isWeekend(d)) return false
	return true
}

/**
 * Each lane's top in a week, in px from the first lane's: a lane is as tall as its tallest bar
 * (`height`), with LANE_GAP under it. It has one entry more than the lanes: the last is where they end.
 */
export function laneTops(bars: readonly Bar[], height: (b: Bar) => number): number[] {
	const tall: number[] = []
	for (const b of bars) tall[b.lane] = Math.max(tall[b.lane] ?? 0, height(b))
	const tops = [0]
	for (let l = 0; l < tall.length; l++) tops.push(tops[l] + (tall[l] ?? 0) + LANE_GAP)
	return tops
}

/**
 * How many of a week's lanes (their `tops`, from laneTops) `room` px holds, and how many leave room
 * for a "+N more" line `more` px tall under them: layWeek's `lanes` and `keep`. Two lanes and one
 * kept at the least, the room the CSS gives a week before it's measured.
 */
export function fitLanes(tops: readonly number[], room: number, more: number): { lanes: number; keep: number } {
	let lanes = 0
	let keep = 0
	for (let l = 1; l < tops.length; l++) {
		if (tops[l] <= room) lanes = l
		if (tops[l] + more <= room) keep = l
	}
	lanes = Math.max(2, lanes)
	return { lanes, keep: Math.max(1, Math.min(lanes, keep)) }
}
