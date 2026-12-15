import { flushSync } from 'svelte'
import { describe, expect, it } from 'vitest'
import type { CellData, DataSource, Field, SourceChange } from './core/model'
import { MemorySource } from './sources/memory.svelte'
import { tracked } from './tracked.svelte'

/** A source over plain data, as a store over JSON files would be: no Svelte state in it. */
class PlainSource implements DataSource {
	fields: Field[] = [{ id: 'name', name: 'Name', type: 'text', primary: true }]
	rows = ['a']
	can = {}
	#values: Record<string, string> = { a: 'Before' }
	#listeners = new Set<(c: SourceChange) => void>()
	cell(row: string, _field: string): CellData {
		return { value: this.#values[row] ?? null, origin: 'typed' }
	}
	write() {}
	writeText() {}
	subscribe(l: (c: SourceChange) => void): () => void {
		this.#listeners.add(l)
		return () => void this.#listeners.delete(l)
	}
	/** The file changed on disk. */
	outside(row: string, text: string) {
		this.#values[row] = text
		if (!this.rows.includes(row)) this.rows = [...this.rows, row]
		for (const l of this.#listeners) l({ outside: true, rows: [row] })
	}
}

describe('sources that change from outside', () => {
	it('rerun what read them when they call their listeners', () => {
		const plain = new PlainSource()
		const s = tracked(plain)
		const seen: string[] = []
		const stop = $effect.root(() => {
			$effect(() => void seen.push(`${s.rows.length}:${s.cell('a', 'name').value}`))
		})
		flushSync()
		plain.outside('a', 'After')
		flushSync()
		plain.outside('b', 'New')
		flushSync()
		stop()
		expect(seen).toEqual(['1:Before', '1:After', '2:After'])
	})

	it('hand out each method bound once, still reading the source', () => {
		const plain = new PlainSource()
		const s = tracked(plain)
		const cell = s.cell
		expect(s.cell).toBe(cell)
		expect(cell('a', 'name').value).toBe('Before')
		plain.outside('a', 'After')
		expect(s.cell('a', 'name').value).toBe('After')
		// A method set anew on the source is the new one.
		const mine = (): CellData => ({ value: 'mine', origin: 'typed' })
		plain.cell = mine
		expect(s.cell('a', 'name').value).toBe('mine')
	})

	it('leave a source without subscribe as it is', () => {
		const s: DataSource = { fields: [], rows: [], can: {}, cell: (): CellData => ({ value: null, origin: 'none' }), write() {}, writeText() {} }
		expect(tracked(s)).toBe(s)
	})

	it('MemorySource tells listeners about edits and loads from outside without undo', () => {
		const src = new MemorySource([{ id: 'n', name: 'N', type: 'text', primary: true }], [{ id: 'r1', values: { n: 'One' } }])
		const changes: SourceChange[] = []
		const stop = src.subscribe((c) => changes.push(c))
		src.writeText([{ row: 'r1', field: 'n', text: 'Uno' }])
		src.load([{ id: 'r1', values: { n: 'Eins' } }])
		stop()
		src.writeText([{ row: 'r1', field: 'n', text: 'Ein' }])
		// Each change names the row and field it touched.
		const n = [{ row: 'r1', kind: 'update', fields: ['n'] }]
		expect(changes).toEqual([{ changes: n }, { outside: true, fields: false, changes: n }])
		expect(src.cell('r1', 'n').value).toBe('Ein')
		expect(src.past.length).toBe(1)
	})
})
