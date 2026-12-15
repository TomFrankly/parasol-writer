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
