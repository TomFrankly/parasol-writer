import { describe, expect, it } from 'vitest'
import { flushSync } from 'svelte'
import { MemorySource, type MemoryRow } from './memory.svelte'
import type { Field, SourceChange } from '../core/model'

const fields: Field[] = [
	{ id: 'name', name: 'Name', type: 'text', primary: true },
	{ id: 'n', name: 'N', type: 'number' },
	{ id: 'tags', name: 'Tags', type: 'multi', options: [] },
]
const given = (): MemoryRow[] => ['a', 'b', 'c'].map((id, i) => ({ id, values: { name: id.toUpperCase(), n: i, tags: ['x'] } }))

// One row from outside (a saved document) updates that row only, deep or raw.
for (const raw of [false, true])
	describe(`MemorySource.put (${raw ? 'raw' : 'deep'})`, () => {
		const make = () => new MemorySource(structuredClone(fields), given(), { raw })
		const listen = (s: MemorySource) => {
			const seen: SourceChange[] = []
			s.subscribe((c) => seen.push(c))
			return seen
		}
		const watch = (s: MemorySource, field: string) => {
			const runs: Record<string, number> = {}
			const stop = $effect.root(() => {
				for (const id of ['a', 'b', 'c'])
					$effect(() => {
						void s.cell(id, field)
						runs[id] = (runs[id] ?? 0) + 1
					})
			})
			flushSync()
			return { runs, stop }
		}

		it('updates one row and says only what changed', () => {
			const s = make()
			const seen = listen(s)
			const rows = s.data
			s.put({ id: 'b', values: { name: 'B', n: 5, tags: ['x'] } })
			expect(s.cell('b', 'n').value).toBe(5)
			expect(seen).toEqual([{ outside: true, changes: [{ row: 'b', kind: 'update', fields: ['n'] }] }])
			// The other rows are the same objects.
			expect(s.data[0]).toBe(rows[0])
			expect(s.data[2]).toBe(rows[2])
		})

		it('redraws only the values of the row it changed', () => {
			const s = make()
			const { runs, stop } = watch(s, 'n')
			s.put({ id: 'c', values: { name: 'C', n: 9, tags: ['x'] } })
			flushSync()
			expect(runs.a).toBe(1)
			expect(runs.b).toBe(1)
			expect(runs.c).toBe(2)
			stop()
		})

		it('a value the row no longer has goes', () => {
			const s = make()
			s.put({ id: 'a', values: { name: 'A' } })
			expect(s.cell('a', 'n').origin).toBe('none')
			expect(s.cell('a', 'tags').value).toEqual([])
		})

		it('adds new rows where asked, last by default', () => {
			const s = make()
			const seen = listen(s)
			s.put([{ id: 'z', values: { name: 'Z' } }], { at: 0 })
			s.put([{ id: 'y', values: { name: 'Y' } }, { id: 'x', values: { name: 'X' } }])
			expect(s.rows).toEqual(['z', 'a', 'b', 'c', 'y', 'x'])
			expect(s.cell('x', 'name').value).toBe('X')
			expect(seen[0].changes).toEqual([{ row: 'z', kind: 'add', fields: ['name'] }])
		})

		it('a row that is the same changes nothing', () => {
			const s = make()
			const seen = listen(s)
			s.put(given()[1])
			expect(seen).toEqual([{ outside: true, changes: [] }])
		})

		it('is not an undo step and clears the history', () => {
			const s = make()
			s.write([{ row: 'a', field: 'n', value: 7 }])
			expect(s.canUndo).toBe(true)
			s.put({ id: 'a', values: { name: 'A', n: 8 } })
			expect(s.canUndo).toBe(false)
			expect(s.cell('a', 'n').value).toBe(8)
		})

		it('appends pages of rows, as a list loading in pages does', () => {
			const s = new MemorySource(structuredClone(fields), [], { raw })
			for (let p = 0; p < 3; p++) s.put(Array.from({ length: 200 }, (_, i) => ({ id: `r${p * 200 + i}`, values: { n: p * 200 + i } })))
			expect(s.rows.length).toBe(600)
			expect(s.cell('r599', 'n').value).toBe(599)
		})
	})
