// Undo and redo put back exactly what was there, step by step, through random writes, adds,
// removes, moves, field changes and new data, in deep and raw rows. Each step's snapshot reuses the
// last one's rows and copies only those written (MemorySource #snap): the reference here is a plain
// deep copy of the data taken before every step.
import { describe, expect, it } from 'vitest'
import { MemorySource, type MemoryRow } from './memory.svelte'
import type { Field } from '../core/model'

let seed = 7
const rnd = (m: number) => ((seed = (seed * 16807) % 2147483647), seed % m)

const FIELDS: Field[] = [
	{ id: 'name', name: 'Name', type: 'text', primary: true },
	{ id: 'n', name: 'N', type: 'number' },
	{ id: 'tags', name: 'Tags', type: 'multi', options: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }] },
]
const start = (): MemoryRow[] => Array.from({ length: 40 }, (_, i) => ({ id: `r${i}`, values: { name: `R${i}`, n: i, tags: i % 2 ? ['a'] : [] } }))
const state = (s: MemorySource) => JSON.stringify({ fields: s.fields.map((f) => f.id), rows: s.data.map((r) => [r.id, r.values]) })

function step(s: MemorySource) {
	const ids = s.rows
	const any = () => ids[rnd(ids.length)]
	switch (rnd(9)) {
		case 0:
		case 1:
		case 2:
			return s.write([{ row: any(), field: 'n', value: rnd(100) }])
		case 3:
			return s.write([{ row: any(), field: 'tags', value: rnd(2) ? ['a', 'b'] : ['b'] }, { row: any(), field: 'name', value: `w${rnd(50)}` }])
		case 4:
			return void s.addRow(rnd(ids.length + 1))
		case 5:
			return ids.length > 5 ? s.removeRows([any()]) : undefined
		case 6:
			return s.moveRows([any()], rnd(ids.length))
		case 7:
			return s.writeText([{ row: any(), field: 'n', text: String(rnd(9)) }])
		default:
			return s.transact('Two', () => (s.write([{ row: any(), field: 'n', value: -1 }]), s.write([{ row: any(), field: 'n', value: -2 }])))
	}
}

describe.each([false, true])('MemorySource undo (raw %s)', (raw) => {
	it('undoes and redoes every step back to what was there, as a plain copy says', () => {
		for (let round = 0; round < 6; round++) {
			const s = new MemorySource(structuredClone(FIELDS), start(), { raw })
			const seen: string[] = [state(s)]
			for (let i = 0; i < 60; i++) {
				const before = s.past.length
				step(s)
				// A new step, or one merged into the last (typing into the same cell).
				if (s.past.length > before) seen.push(state(s))
				else if (s.past.length) seen[seen.length - 1] = state(s)
				// Now and then: a few undos and redos in the middle.
				if (rnd(5) === 0 && s.past.length > 1) {
					s.undo()
					expect(state(s)).toBe(seen[seen.length - 2])
					s.redo()
					expect(state(s)).toBe(seen[seen.length - 1])
				}
			}
			const steps = Math.min(s.past.length, seen.length - 1)
			for (let k = 1; k <= steps; k++) {
				s.undo()
				expect(state(s)).toBe(seen[seen.length - 1 - k])
			}
			for (let k = steps - 1; k >= 0; k--) {
				s.redo()
				expect(state(s)).toBe(seen[seen.length - 1 - k])
			}
		}
	})
})
