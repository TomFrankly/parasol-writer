// The calendar view's placement: the weeks a month shows, rows as events on their days, lanes and
// "+N more", and moving a date by whole days.
import { describe, expect, it } from 'vitest'
import { atMinutes, eventsOf, fitLanes, LANE_GAP, laneTops, layDay, layWeek, shiftDate, shiftMinutes, stepAnchor, weeksFor, weekStartOf, type CalEvent } from './place'
import { calendarOf, makeView } from '../core/view'
import type { Field } from '../core/model'

const ev = (id: string, start: string, end = start): CalEvent => ({ id, start, end, time: null })

describe('calendar placement', () => {
	it('shows a month as whole weeks, starting Sunday or Monday', () => {
		const weeks = weeksFor('2026-11-23', 'month', 0)
		expect(weeks.length).toBe(5)
		expect(weeks[0][0]).toBe('2026-11-01')
		expect(weeks.at(-1)![6]).toBe('2026-12-05')
		const mon = weeksFor('2026-11-23', 'month', 1)
		expect(mon[0][0]).toBe('2026-10-26')
		expect(mon.length).toBe(6)
		expect(weeksFor('2026-11-25', 'week', 0)).toEqual([['2026-11-22', '2026-11-23', '2026-11-24', '2026-11-25', '2026-11-26', '2026-11-27', '2026-11-28']])
		expect(weekStartOf('2026-11-22', 1)).toBe('2026-11-16')
	})

	it('steps by month without skipping one, and by week', () => {
		expect(stepAnchor('2026-01-31', 'month', 1)).toBe('2026-02-01')
		expect(stepAnchor('2026-01-15', 'month', -1)).toBe('2025-12-01')
		expect(stepAnchor('2026-11-23', 'week', 1)).toBe('2026-11-30')
	})

	it('makes events of rows with a date, spanning to an end date', () => {
		const values: Record<string, Record<string, string | null>> = {
			a: { due: '2026-11-10', until: '2026-11-12' },
			b: { due: null },
			c: { due: '2026-11-11T09:30', until: '2026-11-01' },
		}
		const evs = eventsOf(['a', 'b', 'c'], (r, f) => values[r][f] ?? null, 'due', 'until')
		expect(evs.map((e) => [e.id, e.start, e.end])).toEqual([
			['a', '2026-11-10', '2026-11-12'],
			['c', '2026-11-11', '2026-11-11'],
		])
		expect(evs[1].time?.getHours()).toBe(9)
	})

	it('lays a week in lanes, bars spanning their days and running on past the week', () => {
		const week = weeksFor('2026-11-23', 'week', 0)[0]
		const { bars, used } = layWeek(week, [ev('a', '2026-11-20', '2026-11-24'), ev('b', '2026-11-24'), ev('c', '2026-11-25', '2026-12-02')], 5)
		const by = Object.fromEntries(bars.map((b) => [b.ev.id, b]))
		expect(by.a).toMatchObject({ col: 0, span: 3, lane: 0, before: true, after: false })
		expect(by.b).toMatchObject({ col: 2, span: 1, lane: 1 })
		expect(by.c).toMatchObject({ col: 3, span: 4, lane: 0, after: true })
		expect(used).toBe(2)
	})

	it('makes each lane as tall as its tallest bar, and fits as many lanes as the room holds', () => {
		const week = weeksFor('2026-11-23', 'week', 0)[0]
		const evs = [ev('a', '2026-11-23', '2026-11-25'), ev('b', '2026-11-24'), ev('c', '2026-11-27'), ev('d', '2026-11-24')]
		const all = layWeek(week, evs, evs.length)
		const tall: Record<string, number> = { a: 22, b: 40, c: 58, d: 22 }
		const tops = laneTops(all.bars, (b) => tall[b.ev.id])
		// Lane 0 holds a and c (58 the taller), lane 1 b, lane 2 d.
		expect(tops).toEqual([0, 58 + LANE_GAP, 58 + 40 + 2 * LANE_GAP, 58 + 40 + 22 + 3 * LANE_GAP])
		expect(fitLanes(tops, 1000, 24)).toEqual({ lanes: 3, keep: 3 })
		// Room for two lanes, and one with "+N more" under it.
		expect(fitLanes(tops, 110, 24)).toEqual({ lanes: 2, keep: 1 })
		// Bars of one height: the lanes the room divides into.
		const even = laneTops(all.bars, () => 22)
		expect(fitLanes(even, 80, 24)).toEqual({ lanes: Math.floor(80 / 24), keep: Math.floor((80 - 24) / 24) })
		// Unmeasured, two lanes and one kept.
		expect(fitLanes(tops, -32, 24)).toEqual({ lanes: 2, keep: 1 })
	})

	it('keeps the last lane for "+N more" when a day overflows', () => {
		const week = weeksFor('2026-11-23', 'week', 0)[0]
		const evs = ['a', 'b', 'c', 'd'].map((id) => ev(id, '2026-11-24'))
		const { bars, more, hidden } = layWeek(week, evs, 3)
		expect(bars.map((b) => b.ev.id)).toEqual(['a', 'b'])
		expect(more).toEqual([0, 0, 2, 0, 0, 0, 0])
		expect(hidden[2].map((e) => e.id)).toEqual(['c', 'd'])
		// With room for all, nothing is held back.
		expect(layWeek(week, evs, 4).more.every((n) => n === 0)).toBe(true)
		// Events taller than the "+N more" line: fewer rows stay, so the count still has its room.
		const tall = layWeek(week, evs, 3, 1)
		expect(tall.bars.map((b) => b.ev.id)).toEqual(['a'])
		expect(tall.more).toEqual([0, 0, 3, 0, 0, 0, 0])
	})

	it('shows three days or a day, and leaves weekends out when asked', () => {
		expect(weeksFor('2026-11-23', '3day', 0)).toEqual([['2026-11-23', '2026-11-24', '2026-11-25']])
		expect(weeksFor('2026-11-23', 'day', 0)).toEqual([['2026-11-23']])
		expect(weeksFor('2026-11-25', 'week', 1, false)).toEqual([['2026-11-23', '2026-11-24', '2026-11-25', '2026-11-26', '2026-11-27']])
		expect(stepAnchor('2026-11-23', '3day', -1)).toBe('2026-11-20')
		// A bar over a hidden weekend covers the days shown either side of it.
		const days = weeksFor('2026-11-25', 'week', 1, false)[0]
		const { bars } = layWeek(days, [ev('a', '2026-11-27', '2026-11-30'), ev('b', '2026-11-28')], 3)
		expect(bars.map((b) => [b.ev.id, b.col, b.span, b.after])).toEqual([['a', 4, 1, true]])
	})

	it('lays timed rows in a day’s hours, overlapping ones side by side', () => {
		const at = (id: string, from: string, to?: string): CalEvent => ({ id, start: '2026-11-23', end: '2026-11-23', time: new Date(`2026-11-23T${from}`), endTime: to ? new Date(`2026-11-23T${to}`) : null })
		const slots = layDay('2026-11-23', [at('a', '09:00', '10:30'), at('b', '10:00'), at('c', '12:00', '12:05'), at('d', '09:30', '09:45')])
		const by = Object.fromEntries(slots.map((s) => [s.ev.id, s]))
		expect(by.a).toMatchObject({ top: 540, length: 90, col: 0, cols: 2 })
		expect(by.d).toMatchObject({ top: 570, length: 15, col: 1, cols: 2 })
		expect(by.b).toMatchObject({ top: 600, length: 60, col: 1, cols: 2 })
		expect(by.c).toMatchObject({ top: 720, length: 15, col: 0, cols: 1 })
		expect(atMinutes('2026-11-23', 1530)).toBe('2026-11-24T01:30')
		expect(shiftMinutes('2026-11-23T23:30', 90)).toBe('2026-11-24T01:00')
		expect(shiftMinutes('2026-11-23', 2 * 1440)).toBe('2026-11-25')
	})

	it('moves a date by whole days, a day as a day and a time keeping its time', () => {
		expect(shiftDate('2026-11-30', 2)).toBe('2026-12-02')
		expect(shiftDate('2026-11-30T09:15', -1)).toBe('2026-11-29T09:15')
	})

	it('reads the view’s calendar settings, falling back to the first date property', () => {
		const fields: Field[] = [
			{ id: 'name', name: 'Name', type: 'text', primary: true },
			{ id: 'due', name: 'Due', type: 'date' },
			{ id: 'until', name: 'Until', type: 'date' },
		]
		const v = makeView(fields, { kind: 'calendar' })
		expect(calendarOf(v, fields)).toMatchObject({ field: { id: 'due' }, end: null, span: 'month', weekStart: 0, weekends: true })
		v.calendar = { field: 'until', end: 'until', span: 'week', mondays: true }
		expect(calendarOf(v, fields)).toMatchObject({ field: { id: 'until' }, end: null, span: 'week', weekStart: 1 })
		v.calendar = { field: 'gone', end: 'until' }
		expect(calendarOf(v, fields)).toMatchObject({ field: { id: 'due' }, end: { id: 'until' } })

		// Color by: a choice property; anything else (gone, a date) is none. The sidebar is closed until opened.
		const withTeam: Field[] = [...fields, { id: 'team', name: 'Team', type: 'choice', options: [{ id: 'a', label: 'A', hue: 'blue' }] }]
		expect(calendarOf(v, withTeam)).toMatchObject({ color: null, sidebar: false })
		v.calendar = { color: 'team', sidebar: true }
		expect(calendarOf(v, withTeam)).toMatchObject({ color: { id: 'team' }, sidebar: true })
		v.calendar = { color: 'due' }
		expect(calendarOf(v, withTeam).color).toBeNull()
		// Title lines: one unless set to 2 or 3.
		expect(calendarOf(v, fields).titleLines).toBe(1)
		v.calendar = { titleLines: 2 }
		expect(calendarOf(v, fields).titleLines).toBe(2)
		v.calendar = { titleLines: 'auto' }
		expect(calendarOf(v, fields).titleLines).toBe('auto')
	})
})
