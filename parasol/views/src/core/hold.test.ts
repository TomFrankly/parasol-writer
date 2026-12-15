// pinRows puts a row being edited back where it was, whatever the fresh result says.
import { describe, expect, it } from 'vitest'
import { pinList, pinRows } from './hold'
import type { QueryResult, RowGroup } from './query'

const flat = (rows: string[], filteredOut = 0): QueryResult => ({ rows, groups: null, filteredOut, hidden: 0 })
const g = (key: string, rows: string[]): RowGroup => ({ key, label: key, rows, collapsed: false })
const grouped = (groups: RowGroup[]): QueryResult => ({ rows: groups.flatMap((x) => x.rows), groups, filteredOut: 0, hidden: 0 })

describe('pinList', () => {
	it('puts a moved row back at its place', () => {
		expect(pinList(['b', 'c', 'a', 'd'], ['a', 'b', 'c', 'd'], new Set(['a']))).toEqual(['a', 'b', 'c', 'd'])
		expect(pinList(['b', 'c', 'd', 'a'], ['b', 'a', 'c', 'd'], new Set(['a']))).toEqual(['b', 'a', 'c', 'd'])
	})
	it('keeps a row the filter now leaves out', () => {
		expect(pinList(['a', 'c'], ['a', 'b', 'c'], new Set(['b']))).toEqual(['a', 'b', 'c'])
	})
	it('stays at its place on screen while rows above it go', () => {
		expect(pinList(['c', 'd', 'a'], ['a', 'b', 'c', 'd'], new Set(['b']))).toEqual(['c', 'b', 'd', 'a'])
		expect(pinList(['x'], ['p', 'q', 'a'], new Set(['a']))).toEqual(['x', 'a'])
	})
	it('two held rows keep their places', () => {
		expect(pinList(['c', 'a', 'b', 'd'], ['a', 'b', 'c', 'd'], new Set(['a', 'b']))).toEqual(['a', 'b', 'c', 'd'])
	})
	it('leaves out a held row that came into a list it was not in', () => {
		expect(pinList(['a', 'z', 'b'], ['a', 'b'], new Set(['z']))).toEqual(['a', 'b'])
	})
	it('returns the same list when nothing moved', () => {
		const fresh = ['a', 'b', 'c']
		expect(pinList(fresh, ['a', 'b', 'c'], new Set(['b']))).toBe(fresh)
	})
})

describe('pinRows', () => {
	it('a held row the filter drops still shows, and is not counted as filtered out', () => {
		const out = pinRows(flat(['a', 'c'], 1), flat(['a', 'b', 'c']), new Set(['b']))
		expect(out.rows).toEqual(['a', 'b', 'c'])
		expect(out.filteredOut).toBe(0)
	})
	it('a held row stays in its group and out of the one its new value puts it in', () => {
		const was = grouped([g('todo', ['a', 'b']), g('done', ['c'])])
		const fresh = grouped([g('todo', ['b']), g('done', ['a', 'c'])])
		const out = pinRows(fresh, was, new Set(['a']))
		expect(out.groups?.map((x) => [x.key, x.rows])).toEqual([
			['todo', ['a', 'b']],
			['done', ['c']],
		])
		expect(out.rows).toEqual(['a', 'b', 'c'])
	})
	it('a group the edit emptied (and the view dropped) stays, with the held row, in its place', () => {
		const was = grouped([g('todo', ['a']), g('doing', ['b']), g('done', ['c'])])
		const fresh = grouped([g('doing', ['b']), g('done', ['a', 'c'])])
		const out = pinRows(fresh, was, new Set(['a']))
		expect(out.groups?.map((x) => [x.key, x.rows])).toEqual([
			['todo', ['a']],
			['doing', ['b']],
			['done', ['c']],
		])
	})
	it('leaves a row made since alone', () => {
		const fresh = flat(['n', 'a'])
		expect(pinRows(fresh, flat(['a']), new Set(['n']))).toBe(fresh)
	})
	it('holds a board’s sub-groups too', () => {
		const sub = (key: string, groups: RowGroup[]) => ({ ...g(key, groups.flatMap((x) => x.rows)), groups })
		const was = { ...grouped([g('todo', ['a', 'b'])]), subgroups: [sub('me', [g('todo', ['a', 'b']), g('done', [])])] }
		const fresh = { ...grouped([g('todo', ['b']), g('done', ['a'])]), subgroups: [sub('me', [g('todo', ['b']), g('done', ['a'])])] }
		const out = pinRows(fresh, was, new Set(['a']))
		expect(out.subgroups?.[0].groups.map((x) => [x.key, x.rows])).toEqual([
			['todo', ['a', 'b']],
			['done', []],
		])
	})
})
