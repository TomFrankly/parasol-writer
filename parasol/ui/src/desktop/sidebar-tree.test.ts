// sidebarTree: where a key moves focus, and where a drag over the rows lands.
import { describe, expect, it } from 'vitest'
import { treeDropSpot, treeKeyTarget } from './sidebar-tree'

describe('treeKeyTarget', () => {
	const rows = ['a', 'b', 'c'].map((id) => Object.assign(document.createElement('button'), { id }))
	const to = (from: number, key: string) => treeKeyTarget(rows, rows[from], key)?.id ?? null
	it('walks the rows that show, stopping at the ends', () => {
		expect([to(0, 'ArrowDown'), to(2, 'ArrowDown'), to(1, 'ArrowUp'), to(0, 'ArrowUp')]).toEqual(['b', 'c', 'a', 'a'])
		expect([to(1, 'Home'), to(1, 'End')]).toEqual(['a', 'c'])
	})
	it('leaves other keys to the row', () => {
		expect([to(1, 'ArrowRight'), to(1, 'Enter')]).toEqual([null, null])
		expect(treeKeyTarget(rows, document.createElement('button'), 'ArrowDown')).toBeNull()
	})
})

describe('treeDropSpot', () => {
	const rows = [
		{ id: 'a', top: 0, bottom: 20, open: false },
		{ id: 'b', top: 20, bottom: 40, open: true, first: 'b1' },
		{ id: 'b1', top: 40, bottom: 60, open: false },
	]
	it('drops before on the top quarter, inside in the middle, after on the bottom quarter', () => {
		expect(treeDropSpot(rows, 2)).toEqual({ to: 'a', zone: 'before' })
		expect(treeDropSpot(rows, 10)).toEqual({ to: 'a', zone: 'inside' })
		expect(treeDropSpot(rows, 18)).toEqual({ to: 'a', zone: 'after' })
	})
	it('after an open row lands first among its rows', () => {
		expect(treeDropSpot(rows, 38)).toEqual({ to: 'b1', zone: 'before' })
	})
	it('above or below every row, the nearest one', () => {
		expect(treeDropSpot(rows, -50)).toEqual({ to: 'a', zone: 'before' })
		expect(treeDropSpot(rows, 500)).toEqual({ to: 'b1', zone: 'after' })
		expect(treeDropSpot([], 5)).toBeNull()
	})
})
