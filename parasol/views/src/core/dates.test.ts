// Date values: a day (`YYYY-MM-DD`) or a moment (an ISO timestamp).
import { describe, expect, it } from 'vitest'
import type { Field } from './model'
import { dateInputText, dayOf, hasTime, parseDate, TYPES } from './types'

const f: Field = { id: 'd', name: 'When', type: 'date' }
const date = TYPES.date
const local = (y: number, m: number, d: number, h = 0, min = 0) => new Date(y, m - 1, d, h, min)

describe('date values', () => {
	it('shows a day, and a timestamp with its time (never blank)', () => {
		expect(date.format('2026-11-20', f)).toMatch(/Nov.*20.*2026/)
		const ts = local(2026, 11, 20, 15, 45).toISOString()
		const shown = date.format(ts, f)
		expect(shown).toMatch(/Nov.*20.*2026/)
		expect(shown).toMatch(/3:45|15:45/)
		expect(date.format('not a date', f)).toBe('')
	})
	it('keeps an ISO timestamp as typed, and gives typed text with a time a local moment', () => {
		expect(parseDate('2026-11-20T10:27:01Z')).toBe('2026-11-20T10:27:01Z')
		expect(parseDate('2026-11-20')).toBe('2026-11-20')
		expect(parseDate('Nov 12 2026')).toBe('2026-11-12')
		expect(parseDate('Nov 12 2026 3:45 PM')).toBe('2026-11-12T15:45')
		expect(parseDate('nonsense')).toBeUndefined()
	})

	it('reads the forms people write a date in, with no year as this year', () => {
		const now = new Date(2026, 5, 1)
		const reads: Record<string, string> = {
			'Mar 3': '2026-03-03', '3/3': '2026-03-03', 'march 3rd': '2026-03-03', '3 March': '2026-03-03', 'Nov 12, 2026': '2026-11-12', 'November 12 2026': '2026-11-12', 'Thu, Nov 12, 2026': '2026-11-12', 'Thursday, November 12, 2026': '2026-11-12',
			'12 Nov 2026': '2026-11-12', '12-Nov-26': '2026-11-12', '12-Nov-2026': '2026-11-12', '11/12/2026': '2026-11-12', '11-12-2026': '2026-11-12', '11/12/26': '2026-11-12', '1/2/99': '1999-01-02', '2026/11/12': '2026-11-12', '2026-1-5': '2026-01-05', 'Nov 2026': '2026-11-01',
			'Nov 12, 2026, 3:45\u202fPM': '2026-11-12T15:45', 'Nov 12 2026 at 3pm': '2026-11-12T15:00', '12 Nov 11pm': '2026-11-12T23:00', '12 Nov 10:30': '2026-11-12T10:30', '11/12/2026 12:05 am': '2026-11-12T00:05', '11/12/2026 15:45:30': '2026-11-12T15:45:30', '2026-11-12 3:45 PM': '2026-11-12T15:45',
		}
		for (const [t, v] of Object.entries(reads)) expect([t, parseDate(t, now)]).toEqual([t, v])
		const moment = (t: string) => new Date(parseDate(t)!).getTime()
		const at = Date.UTC(2026, 10, 12, 15, 45, 30)
		for (const t of ['Thu, 12 Nov 2026 15:45:30 GMT', 'Thu Nov 12 2026 17:45:30 GMT+0200 (Eastern European Standard Time)', '2026-11-12T15:45:30Z']) expect([t, moment(t)]).toEqual([t, at])
	})

	it('makes no date up from text that only has a number in it, or a day that is not there', () => {
		for (const t of ['007', '12', '2026', '0044 1', 'Item 5', 'May', 'Chapter 3', 'version 2', 'May 5 people came', '12 monkeys', '1.5', '10-12', '1/2 cup', 'Feb 30 2026', '2026-02-30', '13/12/2026', 'Nov 12 2026 25:00', 'Nov 12 2026 7', '5 marks', '+1 555 010 2030', '1/2/3/4', '192.168.1.1'])
			expect([t, parseDate(t)]).toEqual([t, undefined])
	})
	it('sorts days and moments together, empty last', () => {
		const vals = ['2026-11-21', local(2026, 11, 20, 9).toISOString(), null, '2026-11-20', local(2026, 11, 20, 18).toISOString()]
		const sorted = [...vals].sort((a, b) => date.compare(a, b, f))
		expect(sorted[0]).toBe('2026-11-20')
		expect(sorted[3]).toBe('2026-11-21')
		expect(sorted[4]).toBeNull()
		expect(new Date(sorted[1] as string).getHours()).toBe(9)
	})
	it('filters and groups a moment by the local day it falls on', () => {
		const ts = local(2026, 11, 20, 23, 30).toISOString()
		expect(dayOf(ts)).toBe('2026-11-20')
		const is = date.ops.find((o) => o.id === 'is')!
		const before = date.ops.find((o) => o.id === 'before')!
		expect(is.test(ts, '2026-11-20', f)).toBe(true)
		expect(before.test(ts, '2026-11-21', f)).toBe(true)
		expect(before.test(ts, '2026-11-20', f)).toBe(false)
		expect(date.groups(ts, f)[0].key).toBe('2026-11')
	})
	it('opens a moment in a datetime-local field, a day in a date field', () => {
		expect(hasTime('2026-11-20')).toBe(false)
		expect(hasTime('2026-11-20T10:27:01Z')).toBe(true)
		expect(dateInputText('2026-11-20')).toBe('2026-11-20')
		expect(dateInputText(local(2026, 11, 20, 8, 5).toISOString())).toBe('2026-11-20T08:05')
	})
})
