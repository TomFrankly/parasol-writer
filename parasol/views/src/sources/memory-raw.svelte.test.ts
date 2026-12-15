import { describe, expect, it } from 'vitest'
import { flushSync } from 'svelte'
import { MemorySource, type MemoryRow } from './memory.svelte'
import type { Field } from '../core/model'

const fields: Field[] = [
	{ id: 'name', name: 'Name', type: 'text', primary: true },
	{ id: 'n', name: 'N', type: 'number' },
	{ id: 'twice', name: 'Twice', type: 'text', formula: '{Name}{Name}' },
]
const given = (): MemoryRow[] => ['a', 'b', 'c', 'd'].map((id, i) => ({ id, values: { name: id.toUpperCase(), n: i } }))
const make = (rows = given()) => new MemorySource(structuredClone(fields), rows, { raw: true })
const n = (s: MemorySource, row: string) => s.cell(row, 'n').value

/** Counts how often each row's `n` is read again, as a table's cells would. */
function watch(s: MemorySource) {
	const runs: Record<string, number> = {}
	const stop = $effect.root(() => {
		for (const id of ['a', 'b', 'c', 'd'])
			$effect(() => {
				void s.cell(id, 'n')
				runs[id] = (runs[id] ?? 0) + 1
			})
	})
	flushSync()
	return { runs, stop }
}

// A raw source keeps the given rows as plain objects, never proxies them, and never writes to them.
describe('MemorySource raw rows', () => {
	it('is raw unless asked for deep state', () => {
		expect(new MemorySource(fields, given()).raw).toBe(true)
		expect(new MemorySource(fields, given(), { raw: false }).raw).toBe(false)
		expect(make().raw).toBe(true)
	})

	it('keeps the given rows as they are and never writes to them', () => {
		const rows = given()
		const s = make(rows)
		expect(s.data[0]).toBe(rows[0])
		s.write([{ row: 'a', field: 'n', value: 10 }])
		s.writeText([{ row: 'b', field: 'name', text: '' }])
		s.removeField('n')
		expect(rows[0].values).toEqual({ name: 'A', n: 0 })
		expect(rows[1].values).toEqual({ name: 'B', n: 1 })
		expect(s.cell('b', 'name').origin).toBe('none')
	})

	it('reads, edits and works out formulas as deep state does', () => {
		const s = make()
		expect(s.cell('a', 'twice').value).toBe('AA')
		s.write([{ row: 'a', field: 'name', value: 'X' }])
		expect(s.cell('a', 'twice').value).toBe('XX')
		expect(s.cell('a', 'twice').origin).toBe('formula')
	})

	it('redraws only the row a change touched', () => {
		const s = make()
		const { runs, stop } = watch(s)
		s.write([{ row: 'b', field: 'n', value: 42 }])
		flushSync()
		expect(runs).toEqual({ a: 1, b: 2, c: 1, d: 1 })
		s.moveRows(['a'], 3)
		flushSync()
		expect(runs).toEqual({ a: 1, b: 2, c: 1, d: 1 })
		s.undo()
		flushSync()
		expect(runs).toEqual({ a: 1, b: 2, c: 1, d: 1 })
		s.undo()
		flushSync()
		expect(runs.b).toBe(3)
		expect(n(s, 'b')).toBe(1)
		stop()
	})

	it('new rows from outside redraw every value', () => {
		const s = make()
		const { runs, stop } = watch(s)
		s.load(given().map((r) => ({ ...r, values: { ...r.values, n: 5 } })))
		flushSync()
		expect(runs).toEqual({ a: 2, b: 2, c: 2, d: 2 })
		expect(n(s, 'c')).toBe(5)
		stop()
	})

	it('a value written and written back in one step ends where it started', () => {
		const s = make()
		s.transact('Twice', () => {
			s.write([{ row: 'a', field: 'n', value: 7 }])
			expect(n(s, 'a')).toBe(7)
			s.write([{ row: 'a', field: 'n', value: 0 }])
		})
		expect(n(s, 'a')).toBe(0)
	})

	it('undoes and redoes edits, adds, deletes and moves', () => {
		const s = make()
		s.write([{ row: 'a', field: 'n', value: 10 }], 'Edit N')
		const id = s.addRow(1)
		s.write([{ row: id, field: 'name', value: 'New' }], 'Edit Name')
		s.removeRows(['c'])
		s.moveRows(['d'], 0)
		expect(s.rows).toEqual(['d', 'a', id, 'b'])
		s.undo()
		s.undo()
		expect(s.rows).toEqual(['a', id, 'b', 'c', 'd'])
		s.undo()
		expect(s.cell(id, 'name').origin).toBe('none')
		s.undo()
		s.undo()
		expect(s.rows).toEqual(['a', 'b', 'c', 'd'])
		expect(n(s, 'a')).toBe(0)
		for (let i = 0; i < 5; i++) s.redo()
		expect(s.rows).toEqual(['d', 'a', id, 'b'])
		expect(n(s, 'a')).toBe(10)
		expect(s.cell(id, 'name').value).toBe('New')
	})

	it('tells listeners which values changed', () => {
		const s = make()
		const seen: unknown[] = []
		s.subscribe((c) => seen.push(c.changes))
		s.write([{ row: 'a', field: 'n', value: 0 }])
		s.write([{ row: 'a', field: 'n', value: 3 }])
		expect(seen.at(-1)).toEqual([{ row: 'a', kind: 'update', fields: ['n'] }])
	})
})

// Coordinator's runtime finding: a value's read looked its row up in a $derived map read
// under untrack, which was worked out again on every read, so a sort or filter cost rows × rows.
describe('MemorySource reads at scale', () => {
	const timeAll = (n: number, raw: boolean) => {
		const s = new MemorySource([{ id: 'n', name: 'N', type: 'number' }], Array.from({ length: n }, (_, i) => ({ id: 'r' + i, values: { n: (i * 7919) % 1000 } })), { raw })
		const t = performance.now()
		const stop = $effect.root(() => {
			const sorted = $derived([...s.rows].sort((a, b) => (s.cell(a, 'n').value as number) - (s.cell(b, 'n').value as number)))
			$effect(() => void sorted.length)
		})
		flushSync()
		stop()
		return performance.now() - t
	}
	for (const raw of [false, true])
		it(`grows with the rows, not their square (${raw ? 'raw' : 'deep'})`, () => {
			timeAll(500, raw)
			// The best of three: one run on a busy machine (a full test run in CI) can be several times slow.
			const best = (n: number) => Math.min(timeAll(n, raw), timeAll(n, raw), timeAll(n, raw))
			const small = best(1000)
			const big = best(4000)
			// Linear is about 4× (a sort a little more); rows × rows was 16×.
			expect(big / small).toBeLessThan(9)
		})
})
