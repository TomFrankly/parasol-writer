// The graph view's placement: arrows from a ref field, columns by depth, saved places, and writing links.
import { describe, expect, it } from 'vitest'
import { depthsOf, edgesOf, placeAll, refIs, withLink, withoutLink } from './place'
import { graphOf, makeView } from '../core/view'
import type { Field } from '../core/model'

const after: Record<string, string[]> = { one: [], two: ['mix:one'], three: ['two', 'one'], four: ['ghost'] }
const rows = ['one', 'two', 'three', 'four']

describe('graph placement', () => {
	it('matches refs with or without their kind', () => {
		expect(refIs('mix:one', 'one')).toBe(true)
		expect(refIs('one', 'one')).toBe(true)
		expect(refIs('mix:one', 'on')).toBe(false)
	})

	it('draws an arrow from each shown row a row names, once', () => {
		const edges = edgesOf(rows, (id) => after[id])
		expect(edges).toEqual([
			{ from: 'one', to: 'two' },
			{ from: 'two', to: 'three' },
			{ from: 'one', to: 'three' },
		])
	})

	it('puts each row one column past the deepest row before it, and survives a loop', () => {
		const d = depthsOf(rows, edgesOf(rows, (id) => after[id]))
		expect([...d.entries()]).toEqual([['one', 0], ['two', 1], ['three', 2], ['four', 0]])
		const loop = depthsOf(['a', 'b'], [{ from: 'a', to: 'b' }, { from: 'b', to: 'a' }])
		expect(Math.max(loop.get('a')!, loop.get('b')!)).toBeLessThanOrEqual(2)
	})

	it('stacks a column in order and keeps a saved place', () => {
		const edges = edgesOf(rows, (id) => after[id])
		const p = placeAll(rows, edges, { card: 200, colGap: 60, gap: 10, heightOf: () => 50, saved: { three: { x: 5, y: 900 } } })
		expect(p.at.get('one')).toEqual({ x: 0, y: 0 })
		expect(p.at.get('four')).toEqual({ x: 0, y: 60 })
		expect(p.at.get('two')).toEqual({ x: 260, y: 0 })
		expect(p.at.get('three')).toEqual({ x: 5, y: 900 })
		expect(p.height).toBe(950)
	})

	it('adds and removes links the way the field holds them', () => {
		const many: Field = { id: 'after', name: 'After', type: 'ref', many: true, refKinds: ['mix'] }
		const one: Field = { id: 'parent', name: 'Parent', type: 'ref' }
		expect(withLink(many, ['mix:one'], 'two')).toEqual(['mix:one', 'mix:two'])
		expect(withLink(many, ['mix:one'], 'one')).toBeNull()
		expect(withLink(one, 'a', 'b')).toBe('b')
		expect(withoutLink(many, ['mix:one', 'two'], 'one')).toEqual(['two'])
		expect(withoutLink(one, 'b', 'b')).toBeNull()
	})

	it('reads its settings: the first ref field unless one is picked', () => {
		const fields: Field[] = [
			{ id: 'name', name: 'Name', type: 'text', primary: true },
			{ id: 'after', name: 'After', type: 'ref', many: true },
			{ id: 'owner', name: 'Owner', type: 'ref' },
		]
		const view = makeView(fields, { kind: 'graph' })
		expect(graphOf(view, fields).field?.id).toBe('after')
		view.graph = { field: 'owner' }
		expect(graphOf(view, fields).field?.id).toBe('owner')
		view.graph = { field: 'gone' }
		expect(graphOf(view, fields).field?.id).toBe('after')
	})
})
