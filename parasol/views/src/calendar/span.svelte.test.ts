// The calendar reads only the rows on the days it shows: the same events in the same places as
// reading every row (checked against the placement it had when it read every row, kept below as
// the reference), and the work to open a month doesn't grow with the rows outside it.
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/svelte'
import { flushSync } from 'svelte'
import { addDays, daysBetween, todayKey } from '@parasolui/ui/date-picker'
import type { Value } from '../core/model'
import { dayOf } from '../core/types'
import { makeView, type Field } from '../core'
import ViewHost from '../ViewHost.svelte'
import { MemorySource } from '../sources/memory.svelte'
import { loadAll } from '../load-all'
import { atRow, DateReads, eventsByWeek, eventsIn, eventsOf, isTimed, layDay, layWeek, rowDates, stepAnchor, weeksFor, type CalEvent, type CalSpan } from './place'

// --- The reference: how the calendar placed rows when it read every row's date and laid each week from all of them.

function refEventsOf(rows: readonly string[], value: (row: string, field: string) => Value, field: string, endField: string | null): CalEvent[] {
	const out: CalEvent[] = []
	for (const id of rows) {
		const v = value(id, field)
		const start = dayOf(v)
		if (!start) continue
		const w = endField ? value(id, endField) : null
		const e = dayOf(w) ?? ''
		const time = typeof v === 'string' && v.includes('T') ? new Date(v) : null
		const endTime = typeof w === 'string' && w.includes('T') && e >= start ? new Date(w) : null
		out.push({ id, start, end: e && e > start ? e : start, time, endTime: endTime && time && endTime > time ? endTime : null })
	}
	return out
}

type RefBar = { ev: CalEvent; col: number; span: number; lane: number; before: boolean; after: boolean }
function refLayWeek(week: readonly string[], events: readonly CalEvent[], lanes: number): { bars: RefBar[]; more: number[]; hidden: CalEvent[][]; used: number } {
	const n = week.length
	const from = week[0]
	const to = week[n - 1]
	const cols = (e: CalEvent) => {
		const a = week.findIndex((d) => d >= e.start)
		let b = -1
		for (let i = n - 1; i >= 0; i--) if (week[i] <= e.end) { b = i; break }
		return a < 0 || b < a ? null : [a, b]
	}
	const inWeek = events.filter((e) => e.start <= to && e.end >= from && cols(e))
	const order = inWeek.map((e, i) => ({ e, i })).sort((a, b) => (a.e.start < b.e.start ? -1 : a.e.start > b.e.start ? 1 : daysBetween(b.e.start, b.e.end) - daysBetween(a.e.start, a.e.end) || a.i - b.i))
	const taken: boolean[][] = []
	const all: RefBar[] = []
	for (const { e } of order) {
		const [col, last] = cols(e)!
		let lane = 0
		while (taken[lane]?.slice(col, last + 1).some(Boolean)) lane++
		taken[lane] ??= Array(n).fill(false)
		for (let c = col; c <= last; c++) taken[lane][c] = true
		all.push({ ev: e, col, span: last - col + 1, lane, before: e.start < week[col], after: e.end > week[last] })
	}
	const used = taken.length
	const more = Array(n).fill(0)
	const hidden: CalEvent[][] = Array.from({ length: n }, (): CalEvent[] => [])
	if (used <= lanes) return { bars: all, more, hidden, used }
	const room = Math.max(0, lanes - 1)
	const bars: RefBar[] = []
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

// --- Comparing the two.

const evKey = (e: CalEvent) => [e.id, e.start, e.end, e.time ? e.time.getTime() : null, e.endTime ? e.endTime.getTime() : null]
const weekKey = (w: ReturnType<typeof layWeek>) => ({
	bars: w.bars.map((b) => [...evKey(b.ev), b.col, b.span, b.lane, b.before, b.after]),
	more: w.more,
	hidden: w.hidden.map((h) => h.map((e) => e.id)),
	used: w.used,
})
const slotKey = (s: ReturnType<typeof layDay>) => s.map((x) => [x.ev.id, x.top, x.length, x.col, x.cols])

/** What the month (or the hours) draws for `weeks`, from every row's events the old way and from the span's the new way. */
function drawn(weeks: string[][], span: CalSpan, events: readonly CalEvent[], lanes: number, lay: typeof layWeek, perWeek: CalEvent[][] | null) {
	const days = weeks.flat()
	if (span === 'month')
		return {
			weeks: weeks.map((w, i) => weekKey(lay(w, perWeek ? perWeek[i] : events, lanes))),
			// "+N more" lists every event on its day.
			lists: days.map((d) => events.filter((e) => e.start <= d && e.end >= d).map((e) => e.id)),
		}
	return {
		allDay: weekKey(lay(weeks[0], events.filter((e) => !isTimed(e)), 3)),
		slots: weeks[0].map((d) => slotKey(layDay(d, events))),
	}
}

// --- Rows made at random, around the edges where a date can land on another day.

function random(seed: number) {
	let s = seed
	const next = () => (s = (s * 16807) % 2147483647) / 2147483647
	return { next, int: (n: number) => Math.floor(next() * n), pick: <T,>(xs: readonly T[]): T => xs[Math.floor(next() * xs.length)] }
}

const pad = (n: number) => String(n).padStart(2, '0')
const ZONES = ['', '', '', 'Z', '+14:00', '-12:00', '+05:45', '-03:30', '+0100', '-23:59', '+23:59']
const TIMES = ['00:00', '00:30', '01:00', '02:30', '03:00', '11:59', '12:00', '22:00', '23:00', '23:30', '23:59']

function dateValue(r: ReturnType<typeof random>, around: string): Value {
	const k = r.next()
	if (k < 0.08) return r.pick([null, '', 'soon', 'next week', 42, ['a'], true, '2026-13-01', '2026-00-10', ' 2026-03-01', '20260301', '2026-3-1'])
	const day = addDays(around, r.int(140) - 70)
	if (k < 0.12) return r.pick(['1999-12-31', '2099-01-01', '1970-01-01T00:00Z', `${day.slice(0, 8)}31`, `${day.slice(0, 8)}30T23:30`, `${day.slice(0, 7)}-29`])
	if (k < 0.45) return day
	const time = r.pick(TIMES)
	const sec = r.next() < 0.1 ? `:${pad(r.int(60))}${r.next() < 0.5 ? '.250' : ''}` : ''
	return `${day}${r.pick(['T', 'T', 'T', ' ', 't'])}${time}${sec}${r.pick(ZONES)}`
}

/** Anchors at month, year and daylight-saving edges. */
const ANCHORS = ['2025-12-15', '2026-01-01', '2026-03-08', '2026-03-29', '2026-04-05', '2026-10-04', '2026-10-25', '2026-11-01', '2026-02-14', '2024-02-29', '2026-12-31']
const SPANS: CalSpan[] = ['month', 'month', 'month', 'week', '3day', 'day']
const TZS = ['UTC', 'America/New_York', 'Europe/London', 'Australia/Lord_Howe', 'Pacific/Kiritimati', 'Pacific/Pago_Pago', 'Asia/Kolkata', 'America/St_Johns', 'Pacific/Chatham']

describe('calendar: reading only the days shown', () => {
	const tz = process.env.TZ
	afterAll(() => {
		if (tz === undefined) delete process.env.TZ
		else process.env.TZ = tz
	})

	for (const zone of TZS)
		it(`places the same events in the same places as reading every row (${zone})`, () => {
			process.env.TZ = zone
			for (let seed = 1; seed <= 40; seed++) {
				const r = random(seed * 7919 + zone.length)
				const anchor0 = r.pick(ANCHORS)
				const span = r.pick(SPANS)
				const weekStart = r.pick([0, 1] as const)
				const weekends = r.next() < 0.75
				const withEnd = r.next() < 0.7
				const n = 30 + r.int(120)
				const values: Record<string, Record<string, Value>> = {}
				const pool: Value[] = []
				const value = (row: string, f: string) => values[row]?.[f] ?? null
				const make = (id: string) => {
					// Duplicates: some rows share another's values.
					const start = pool.length && r.next() < 0.15 ? r.pick(pool) : dateValue(r, anchor0)
					pool.push(start)
					let end: Value = null
					if (withEnd) {
						const k = r.next()
						const s = typeof start === 'string' ? start.slice(0, 10) : anchor0
						// Multi-day (across a week, month or year), reversed, a moment, or long ones from far away.
						end = k < 0.3 ? null : k < 0.55 ? addDays(/^\d{4}-\d{2}-\d{2}$/.test(s) ? s : anchor0, r.int(40)) : k < 0.7 ? addDays(anchor0, -r.int(60)) : k < 0.85 ? dateValue(r, anchor0) : r.pick(['2099-12-31', `${addDays(anchor0, r.int(10))}T${r.pick(TIMES)}${r.pick(ZONES)}`, 'junk', null])
					}
					values[id] = { start, end }
				}
				let rows = Array.from({ length: n }, (_, i) => `r${i}`)
				rows.forEach(make)
				// Duplicate ids in the rows given, as a source might list them.
				if (r.next() < 0.3) rows = [...rows, rows[r.int(rows.length)], rows[r.int(rows.length)]]
				const endField = withEnd ? 'end' : null
				const dates = new DateReads()
				let anchor = anchor0
				// The month shown and a few moves, rows changing between them; one cache throughout, as the calendar keeps it.
				for (let step = 0; step < 4; step++) {
					const lanes = 2 + r.int(5)
					const weeks = weeksFor(anchor, span, weekStart, weekends)
					const first = weeks[0][0]
					const last = weeks.at(-1)!.at(-1)!
					const all = refEventsOf(rows, value, 'start', endField)
					const shown = eventsIn(rows, atRow(rowDates(rows, value, 'start', endField)), 'start', endField, [first, last], dates)
					const label = `${zone} seed ${seed} step ${step} ${span} ${anchor}`
					expect(drawn(weeks, span, shown, lanes, layWeek, span === 'month' ? eventsByWeek(weeks, shown) : null), label).toEqual(drawn(weeks, span, all, lanes, refLayWeek, null))
					// The sidebar's list and the undated rows read every row.
					const every = eventsIn(rows, value, 'start', endField, null, dates)
					expect(every.map(evKey), label).toEqual(all.map(evKey))
					const byId = new Set(all.map((e) => e.id))
					expect(rows.filter((id) => !dates.read(value(id, 'start')).day), label).toEqual(rows.filter((id) => !byId.has(id)))
					for (let i = 0; i < 8; i++) make(r.pick(rows))
					anchor = stepAnchor(anchor, span, r.pick([1, -1, 2]))
				}
			}
		})

	it('runs a multi-day event across a month edge and a year edge', () => {
		const values: Record<string, Value> = { a: '2026-01-29', b: '2025-12-30', c: '2026-02-27T22:00' }
		const ends: Record<string, Value> = { a: '2026-02-03', b: '2026-01-02', c: '2026-03-02' }
		const value = (row: string, f: string) => (f === 'start' ? values[row] : ends[row])
		const dates = new DateReads()
		const feb = weeksFor('2026-02-10', 'month', 0)
		const shown = eventsIn(['a', 'b', 'c'], value, 'start', 'end', [feb[0][0], feb.at(-1)!.at(-1)!], dates)
		expect(shown.map((e) => e.id)).toEqual(['a', 'c'])
		const first = layWeek(feb[0], eventsByWeek(feb, shown)[0], 4)
		expect(first.bars.map((b) => [b.ev.id, b.col, b.span, b.before])).toEqual([['a', 0, 3, true]])
		const jan = weeksFor('2026-01-10', 'month', 1)
		const inJan = eventsIn(['a', 'b', 'c'], value, 'start', 'end', [jan[0][0], jan.at(-1)!.at(-1)!], dates)
		expect(inJan.map((e) => e.id)).toEqual(['a', 'b'])
		const top = layWeek(jan[0], eventsByWeek(jan, inJan)[0], 4)
		expect(top.bars.map((b) => [b.ev.id, b.col, b.span, b.before])).toEqual([['b', 1, 4, false]])
	})

	it('puts a moment near midnight on the day it falls on in the viewer’s zone', () => {
		const tz = process.env.TZ
		try {
			process.env.TZ = 'America/New_York'
			// 03:30 UTC on Mar 1 is 22:30 on Feb 28 in New York: the last day of February's month.
			const value = (row: string) => ({ late: '2026-03-01T03:30Z', early: '2026-02-28T23:30-14:00' })[row] ?? null
			const feb = weeksFor('2026-02-10', 'month', 0)
			const dates = new DateReads()
			const shown = eventsIn(['late', 'early'], value, 'start', null, [feb[0][0], feb.at(-1)!.at(-1)!], dates)
			expect(shown.map((e) => [e.id, e.start])).toEqual([['late', '2026-02-28']])
			// "early" (13:30 UTC on Mar 1) is on Mar 1 here, so it's in March's month instead (which starts on Sunday the 1st).
			const mar = weeksFor('2026-03-10', 'month', 0)
			expect(eventsIn(['late', 'early'], value, 'start', null, [mar[0][0], mar.at(-1)!.at(-1)!], dates).map((e) => [e.id, e.start])).toEqual([['early', '2026-03-01']])
			// Kiritimati (UTC+14): both land on Mar 1 (late at 17:30, early at 03:30 on Mar 2).
			process.env.TZ = 'Pacific/Kiritimati'
			expect(eventsOf(['late', 'early'], value, 'start', null).map((e) => [e.id, e.start])).toEqual([
				['late', '2026-03-01'],
				['early', '2026-03-02'],
			])
		} finally {
			if (tz === undefined) delete process.env.TZ
			else process.env.TZ = tz
		}
	})
})

let cells = 0
class Counting extends MemorySource {
	cell(row: string, field: string) {
		cells++
		return super.cell(row, field)
	}
}

describe('calendar: work to open a month', () => {
	/** `inside` rows this month, and `outside` rows years away from it, some running for weeks. */
	function rowsOf(inside: number, outside: number) {
		const mid = `${todayKey().slice(0, 7)}-10`
		const values: Record<string, Record<string, Value>> = {}
		const rows: string[] = []
		for (let i = 0; i < inside + outside; i++) {
			const id = `r${i}`
			const near = i < inside
			const day = near ? addDays(mid, (i % 15) - 7) : addDays(mid, (i % 2 ? 1 : -1) * (400 + (i % 900)))
			values[id] = { start: i % 3 ? day : `${day}T${pad(i % 24)}:15`, end: i % 4 ? null : addDays(day, i % 20) }
			rows.push(id)
		}
		return { rows, values, mid }
	}

	it("reads the dates of the month's rows only, and moving back reads none again", () => {
		const parsed = (outside: number) => {
			const { rows, values, mid } = rowsOf(200, outside)
			const value = (row: string, f: string) => values[row][f]
			const dates = new DateReads()
			const weeks = weeksFor(mid, 'month', 0)
			const span = [weeks[0][0], weeks.at(-1)!.at(-1)!] as const
			const shown = eventsIn(rows, value, 'start', 'end', span, dates)
			const opened = dates.parsed
			// To the next month and back: what was read is kept.
			const next = weeksFor(stepAnchor(mid, 'month', 1), 'month', 0)
			eventsIn(rows, value, 'start', 'end', [next[0][0], next.at(-1)!.at(-1)!], dates)
			const moved = dates.parsed
			eventsIn(rows, value, 'start', 'end', span, dates)
			return { shown: shown.length, opened, back: dates.parsed - moved }
		}
		const few = parsed(1_000)
		const many = parsed(100_000)
		expect(few.shown).toBe(200)
		expect(many.opened).toBe(few.opened)
		expect(many.opened).toBeLessThanOrEqual(200 * 2)
		expect(many.back).toBe(0)
	})

	it('keeps no more than two date texts per row and some to spare, however many edits came before', () => {
		const dates = new DateReads()
		const rows = 100
		for (let i = 0; i < 20_000; i++) {
			dates.fit(rows)
			dates.read(addDays('2026-01-01', i))
			expect(dates.size).toBeLessThanOrEqual(2 * rows + 1024 + 1)
		}
	})

	it("hands each event its own Date, so changing one can't move another", () => {
		const dates = new DateReads()
		const value = () => '2026-03-05T10:00'
		const [a, b] = eventsIn(['a', 'b'], value, 'start', null, null, dates)
		a.time!.setHours(23)
		expect(b.time!.getHours()).toBe(10)
		expect(eventsIn(['c'], value, 'start', null, null, dates)[0].time!.getHours()).toBe(10)
	})

	describe('in a view', () => {
		beforeAll(loadAll)
		afterEach(() => {
			cleanup()
			vi.restoreAllMocks()
		})
		const FIELDS: Field[] = [
			{ id: 'plan', name: 'Plan', type: 'text', primary: true },
			{ id: 'start', name: 'Start', type: 'date' },
			{ id: 'end', name: 'End', type: 'date' },
		]
		/** The cells read and dates parsed to open the month, with `outside` rows away from it, and the dates parsed coming back to it from the next. */
		function open(outside: number) {
			const { rows, values } = rowsOf(150, outside)
			cells = 0
			const source = new Counting(FIELDS, rows.map((id) => ({ id, values: { plan: id, ...values[id] } })))
			const view = $state(makeView(FIELDS, { kind: 'calendar' }))
			view.calendar = { field: 'start', end: 'end' }
			const parse = vi.spyOn(Date, 'parse')
			render(ViewHost, { source, view })
			flushSync()
			const parses = parse.mock.calls.length
			const items = document.querySelectorAll('[data-testid="calendar-item"]').length
			void fireEvent.click(screen.getByTestId('calendar-next'))
			flushSync()
			const next = parse.mock.calls.length
			void fireEvent.click(screen.getByTestId('calendar-prev'))
			flushSync()
			const out = { cells, parses, items, back: parse.mock.calls.length - next }
			cleanup()
			vi.restoreAllMocks()
			return out
		}

		it("doesn't grow with the rows outside the month", () => {
			const few = open(500)
			const many = open(20_000)
			expect(many.items).toBe(few.items)
			expect(many.parses).toBe(few.parses)
			expect(many.cells).toBe(few.cells)
		})

		it('parses nothing on moving to the next month and back', () => {
			expect(open(500).back).toBe(0)
		})
	})
})
