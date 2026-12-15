import { describe, expect, it } from 'vitest'
import { dateGroup, dateGroupSpan } from './date-groups'
import { addDays } from './relative-dates'

const now = new Date(2026, 11, 13, 10) // Sunday, Dec 13, 2026, local time
const today = '2026-12-13'

describe('dateGroup', () => {
	it('groups by month unless told otherwise', () => {
		expect(dateGroup('2026-12-02')).toEqual({ key: '2026-12', label: expect.stringContaining('2026') })
	})

	it('by the day, the week (Sunday or Monday first) and the year', () => {
		expect(dateGroup('2026-12-02', 'day').key).toBe('2026-12-02')
		expect(dateGroup('2026-12-02', 'year')).toEqual({ key: '2026', label: '2026' })
		// Dec 2, 2026 is a Wednesday.
		expect(dateGroup('2026-12-02', 'week').key).toBe('w:2026-11-29')
		expect(dateGroup('2026-12-02', 'week', now, 1).key).toBe('w:2026-11-30')
		expect(dateGroup('2026-12-02', 'week').label).toMatch(/^Week of /)
	})

	it('relative to today: the near days by name, then by month', () => {
		const at = (n: number) => dateGroup(addDays(today, n), 'relative', now).label
		expect([at(0), at(-1), at(1)]).toEqual(['Today', 'Yesterday', 'Tomorrow'])
		expect([at(-2), at(-7), at(-8), at(-30)]).toEqual(['Previous 7 days', 'Previous 7 days', 'Previous 30 days', 'Previous 30 days'])
		expect([at(2), at(7), at(8), at(30)]).toEqual(['Next 7 days', 'Next 7 days', 'Next 30 days', 'Next 30 days'])
		expect(dateGroup(addDays(today, 31), 'relative', now).key).toBe('2027-01')
		expect(dateGroup(addDays(today, -31), 'relative', now).key).toBe('2026-11')
	})
})

describe('dateGroupSpan', () => {
	it('names the days each group holds, so a store can ask for them', () => {
		for (const by of ['relative', 'day', 'week', 'month', 'year'] as const) {
			for (let n = -400; n <= 400; n += 3) {
				const day = addDays(today, n)
				const g = dateGroup(day, by, now)
				const [first, after] = dateGroupSpan(g.key, by, now)!
				expect(day >= first && day < after, `${by} ${day} in ${g.key}`).toBe(true)
			}
		}
	})

	it('a month seen relative to today leaves out the days a nearer group has', () => {
		expect(dateGroupSpan('2027-01', 'relative', now)).toEqual(['2027-01-13', '2027-02-01'])
		expect(dateGroupSpan('2026-11', 'relative', now)).toEqual(['2026-11-01', '2026-11-13'])
		expect(dateGroupSpan('nope', 'day', now)).toBeUndefined()
	})
})
