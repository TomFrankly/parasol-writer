import { describe, expect, it } from 'vitest'
import type { Field } from '../core/model'
import { makeView, setWidth } from '../core/view'
import { ADD_COLUMN, columns, tableWidth, template } from './layout'

const FIELDS: Field[] = [
	{ id: 'title', name: 'Title', type: 'text', primary: true },
	{ id: 'n', name: 'Count', type: 'number' },
	{ id: 'notes', name: 'Notes', type: 'text' },
]

describe('frozen columns', () => {
	it('freezes none in a new view, until the view says how many', () => {
		expect(makeView(FIELDS).frozen).toBe(0)
		expect(columns(makeView(FIELDS), FIELDS).some((c) => c.frozen || c.lastFrozen)).toBe(false)
		const cols = columns(makeView(FIELDS, { frozen: 1 }), FIELDS)
		expect(cols.map((c) => c.frozen)).toEqual([true, false, false])
		expect(cols[0].lastFrozen).toBe(true)
	})
})

describe('table columns fill the pane (rule 78)', () => {
	it('keeps its widths with no room given or too little room', () => {
		const v = makeView(FIELDS)
		const base = columns(v, FIELDS).map((c) => c.width)
		expect(columns(v, FIELDS, 0).map((c) => c.width)).toEqual(base)
		expect(columns(v, FIELDS, 100).map((c) => c.width)).toEqual(base)
	})
	it('grows the title column to exactly the room, and no other', () => {
		const v = makeView(FIELDS)
		const base = columns(v, FIELDS)
		const room = tableWidth(base) + 300
		const cols = columns(v, FIELDS, room)
		expect(tableWidth(cols)).toBe(room)
		expect(cols[0].width).toBe(base[0].width + 300)
		expect(cols[1].width).toBe(base[1].width)
		expect(cols[2].width).toBe(base[2].width)
	})
	// New properties in a table view came out extremely wide. A new
	// text or formula property took a share of the blank (the whole of it once the others were sized).
	it('starts a property added later at its type’s width, however wide the pane', () => {
		const v = makeView(FIELDS)
		const added: Field[] = [...FIELDS, { id: 'formula', name: 'Formula', type: 'text', formula: '1', readOnly: true }]
		for (const room of [1200, 2400]) expect(columns(v, added, room)[3].width).toBe(columns(v, added)[3].width)
		for (const f of FIELDS) setWidth(v, f.id, 150)
		expect(columns(v, added, 2400).map((c) => c.width)).toEqual([150, 150, 150, columns(v, added)[3].width])
	})
	it('leaves the blank blank once the title is sized by hand: the add column runs on to the edge', () => {
		const v = makeView(FIELDS)
		setWidth(v, 'title', 200)
		const cols = columns(v, FIELDS, 2000)
		expect(cols.map((c) => c.width)).toEqual([200, ...columns(v, FIELDS).slice(1).map((c) => c.width)])
		expect(template(cols)).toMatch(new RegExp(`minmax\\(${ADD_COLUMN}px, 1fr\\)$`))
	})
	it('never stretches the last column, with no text title', () => {
		const nums: Field[] = [
			{ id: 'a', name: 'A', type: 'number', primary: true },
			{ id: 'b', name: 'B', type: 'number' },
		]
		const v = makeView(nums)
		expect(columns(v, nums, 1200).map((c) => c.width)).toEqual(columns(v, nums).map((c) => c.width))
	})
})
