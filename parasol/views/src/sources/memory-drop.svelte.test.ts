import { describe, expect, it } from 'vitest'
import { flushSync } from 'svelte'
import { MemorySource, type MemoryRow } from './memory.svelte'
import type { Field, SourceChange } from '../core/model'

const fields: Field[] = [
	{ id: 'name', name: 'Name', type: 'text', primary: true },
	{ id: 'n', name: 'N', type: 'number' },
]
const given = (): MemoryRow[] => ['a', 'b', 'c'].map((id, i) => ({ id, values: { name: id.toUpperCase(), n: i } }))

// A row deleted outside (the app's delete, the server's) goes without reloading the rest, the
// counterpart of put.
for (const raw of [false, true])
	describe(`MemorySource.drop (${raw ? 'raw' : 'deep'})`, () => {
		const make = () => new MemorySource(structuredClone(fields), given(), { raw })
		const listen = (s: MemorySource) => {
			const seen: SourceChange[] = []
			s.subscribe((c) => seen.push(c))
			return seen
		}

		it('takes the rows away and says only those', () => {
			const s = make()
			const seen = listen(s)
			const rows = s.data
			s.drop('b')
			expect(s.rows).toEqual(['a', 'c'])
			expect(seen).toEqual([{ outside: true, changes: [{ row: 'b', kind: 'remove', fields: [] }] }])
			expect(s.data[0]).toBe(rows[0])
			expect(s.data[1]).toBe(rows[2])
			expect(s.cell('b', 'n').origin).toBe('none')
		})

		it('takes several, and skips ids it does not have', () => {
			const s = make()
			const seen = listen(s)
			s.drop(['a', 'zz', 'c'])
			expect(s.rows).toEqual(['b'])
			expect(seen[0].changes?.map((c) => c.row)).toEqual(['a', 'c'])
		})

		it('none it has sends nothing', () => {
			const s = make()
			const seen = listen(s)
			s.write([{ row: 'a', field: 'n', value: 7 }])
			s.drop('zz')
			expect(seen.length).toBe(1)
			expect(s.canUndo).toBe(true)
		})

		it('is not an undo step and clears the history', () => {
			const s = make()
			s.write([{ row: 'a', field: 'n', value: 7 }])
			s.drop('a')
			expect(s.canUndo).toBe(false)
			s.undo()
			expect(s.rows).toEqual(['b', 'c'])
		})

		it('does not redraw the values of the rows it kept', () => {
			const s = make()
			const runs: Record<string, number> = {}
			const stop = $effect.root(() => {
				for (const id of ['a', 'c'])
					$effect(() => {
						void s.cell(id, 'n')
						runs[id] = (runs[id] ?? 0) + 1
					})
			})
			flushSync()
			s.drop('b')
			flushSync()
			expect(runs).toEqual({ a: 1, c: 1 })
			stop()
		})
	})
