// A board with sub-groups as data: its grid rows numbered once each, in reading order, and the
// board's arrow keys walked sub-group by sub-group.
import { describe, expect, it } from 'vitest'
import type { RowGroup, Subgroup } from '../core/query'
import { subgroupArrow, subgroupRows } from './subgroups'

const col = (key: string, rows: string[], more: Partial<RowGroup> = {}): RowGroup => ({ key, label: key, rows, collapsed: false, ...more })
const sub = (key: string, groups: RowGroup[], collapsed = false): Subgroup => ({ key, label: key, rows: [...new Set(groups.flatMap((g) => g.rows))], collapsed, groups })
const BOARD = [
	sub('red', [col('todo', ['a', 'b']), col('doing', []), col('done', ['c'])]),
	sub('blue', [col('todo', []), col('doing', ['d']), col('done', ['e', 'f'])]),
	sub('green', [col('todo', ['g']), col('doing', []), col('done', ['h'])]),
]

describe('subgroupRows', () => {
	it('numbers the heads, each heading, and each open column\'s cards, Load more and New', () => {
		const r = subgroupRows([sub('red', [col('todo', ['a', 'b'], { more: 3 }), col('done', ['c'])]), sub('blue', [col('todo', []), col('done', ['e'])])], true)
		// 1 heads · 2 Red · 3-4 a b · 5 Load more · 6 New · 7 c · 8 New · 9 Blue · 10 New · 11 e · 12 New
		expect(r.heading).toEqual(new Map([['red', 2], ['blue', 9]]))
		expect([...r.first.get('red')!]).toEqual([['todo', 3], ['done', 7]])
		expect([...r.first.get('blue')!]).toEqual([['todo', 10], ['done', 11]])
		expect(r.count).toBe(12)
	})

	it('counts a folded sub-group as its heading alone, and leaves folded columns out', () => {
		const r = subgroupRows([sub('red', [col('todo', ['a'])], true), sub('blue', [col('todo', ['b'], { collapsed: true }), col('done', ['c'])])], false)
		expect(r.heading).toEqual(new Map([['red', 2], ['blue', 3]]))
		expect(r.first.has('red')).toBe(false)
		expect([...r.first.get('blue')!]).toEqual([['done', 4]])
		expect(r.count).toBe(4)
	})
})

describe('subgroupArrow', () => {
	it('← → go to the card beside in the next column of the same sub-group, skipping empty columns', () => {
		expect(subgroupArrow(BOARD, 'a', 'ArrowRight')).toBe('c')
		expect(subgroupArrow(BOARD, 'c', 'ArrowLeft')).toBe('a')
		expect(subgroupArrow(BOARD, 'f', 'ArrowLeft')).toBe('d')
		// No column further that way: it stays, as on a board without sub-groups.
		expect(subgroupArrow(BOARD, 'c', 'ArrowRight')).toBe('c')
		expect(subgroupArrow(BOARD, 'd', 'ArrowLeft')).toBe('d')
	})

	it('↓ ↑ walk the column, then go on into the same column of the next sub-group with cards there', () => {
		expect(subgroupArrow(BOARD, 'a', 'ArrowDown')).toBe('b')
		expect(subgroupArrow(BOARD, 'b', 'ArrowDown')).toBe('g')
		expect(subgroupArrow(BOARD, 'g', 'ArrowUp')).toBe('b')
		expect(subgroupArrow(BOARD, 'c', 'ArrowDown')).toBe('e')
		expect(subgroupArrow(BOARD, 'e', 'ArrowUp')).toBe('c')
		expect(subgroupArrow(BOARD, 'f', 'ArrowDown')).toBe('h')
		// The board's first and last: it stays.
		expect(subgroupArrow(BOARD, 'a', 'ArrowUp')).toBe('a')
		expect(subgroupArrow(BOARD, 'h', 'ArrowDown')).toBe('h')
		expect(subgroupArrow(BOARD, 'd', 'ArrowDown')).toBe('d')
	})

	it('skips folded sub-groups and folded columns; a card that isn\'t drawn has nowhere to go', () => {
		const folded = BOARD.map((s) => (s.key === 'blue' ? { ...s, collapsed: true } : s))
		expect(subgroupArrow(folded, 'c', 'ArrowDown')).toBe('h')
		expect(subgroupArrow(folded, 'e', 'ArrowDown')).toBeUndefined()
		const shut = BOARD.map((s) => ({ ...s, groups: s.groups.map((g) => (g.key === 'done' ? { ...g, collapsed: true } : g)) }))
		expect(subgroupArrow(shut, 'a', 'ArrowRight')).toBe('a')
		expect(subgroupArrow(shut, 'c', 'ArrowLeft')).toBeUndefined()
	})
})
