// The group heading held under the table's header while its rows scroll past, pushed up
// by the next one, and let go when its own heading shows.
import { describe, expect, it } from 'vitest'
import { stuckGroup, type Drawn } from './stuck-group'

const head = (key: string, top: number): Drawn => ({ key, head: true, top, bottom: top + 40 })
const row = (key: string, top: number): Drawn => ({ key, head: false, top, bottom: top + 30 })

describe('stuckGroup', () => {
	it('holds nothing while the first heading shows whole', () => {
		expect(stuckGroup([head('a', 36), row('a', 76)], 36, 40)).toBeNull()
	})
	it("holds the group whose rows cross the header's edge, even when its heading isn't drawn", () => {
		expect(stuckGroup([row('a', 20), row('a', 50), head('b', 300)], 36, 40)).toEqual({ key: 'a', shift: 0 })
	})
	it('holds a heading half under the header', () => {
		expect(stuckGroup([head('a', 20), row('a', 60)], 36, 40)?.key).toBe('a')
	})
	it('the next heading pushes the held one up', () => {
		expect(stuckGroup([row('a', 10), head('b', 56)], 36, 40)).toEqual({ key: 'a', shift: -20 })
	})
	it('holds nothing when nothing crosses the edge', () => {
		expect(stuckGroup([row('a', -100)], 36, 40)).toBeNull()
	})
})
