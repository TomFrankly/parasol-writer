import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { DataSource, Field } from '../core/model'
import { CalculatedSource } from './calculated.svelte'
import { MemorySource } from './memory.svelte'
import { PagedSource } from './paged.svelte'
import { persistSource } from './persist.svelte'
import { followWrites, transactAll } from './together'

// Several sources changed at once, and the sources that only show: nothing typed goes, whatever the order.
const FIELDS: Field[] = [{ id: 'name', name: 'Name', type: 'text', primary: true }]
const made = (id: string) => new MemorySource(structuredClone(FIELDS), [{ id, values: { name: id } }])
const state = (s: MemorySource) => JSON.stringify(s.rows.map((r) => [r, s.cell(r, 'name').value]))

beforeEach(() => localStorage.clear())
afterEach(() => vi.restoreAllMocks())

describe('followWrites', () => {
	const edit = (s: MemorySource, value: string) => s.write([{ row: 'a', field: 'name', value }])

	it('one that stops, in any order, leaves the others following', () => {
		const s = made('a')
		const heard: string[] = []
		const [first, second, third] = ['first', 'second', 'third'].map((name) => followWrites(s, () => void heard.push(name)))
		edit(s, '1')
		expect(heard.splice(0).sort()).toEqual(['first', 'second', 'third'])
		first()
		edit(s, '2')
		expect(heard.splice(0).sort()).toEqual(['second', 'third'])
		third()
		edit(s, '3')
		expect(heard.splice(0)).toEqual(['second'])
		second()
		edit(s, '4')
		expect(heard).toEqual([])
		expect(s.cell('a', 'name').value).toBe('4')
	})

	it('what was typed stays when the app’s follow-on fails, as a step to undo, and the error is told', () => {
		const [s, log] = [made('a'), made('b')]
		followWrites(s, () => {
			log.addRow()
			throw new Error('a bug in the app')
		}, { also: [log] })
		expect(() => edit(s, 'typed')).toThrow('a bug in the app')
		expect(s.cell('a', 'name').value).toBe('typed')
		// What it got to in the other source is taken back.
		expect(log.rows).toEqual(['b'])
		s.undo()
		expect(s.cell('a', 'name').value).toBe('a')
	})
})

it('a paste into a followed property still says what it left out', () => {
	const s: DataSource = new MemorySource([...structuredClone(FIELDS), { id: 'size', name: 'Size', type: 'number' }], [{ id: 'a', values: { name: 'a' } }])
	const paste = () => s.writeText([{ row: 'a', field: 'size', text: 'big' }])
	const says = paste()
	expect(says).toHaveLength(1)
	followWrites(s, () => {})
	expect(paste()).toEqual(says)
})

describe('transactAll', () => {
	it('at random, two sources: all undone is the start, all redone is the end, and both are saved', async () => {
		for (let seed = 1; seed <= 60; seed++) {
			localStorage.clear()
			let n = seed
			const next = (max: number) => ((n = (Math.imul(n, 1103515245) + 12345) >>> 0), Math.floor((n / 2 ** 32) * max))
			const saved = ['a', 'b'].map((id) => persistSource(made(id), { key: id, saveAfter: 0 }))
			const [a, b] = saved.map((s) => s.source as MemorySource)
			const start = [state(a), state(b)]
			for (let i = 0; i < 12; i++) {
				const s = next(2) ? a : b
				const change = (on: MemorySource) => () => {
					if (next(3) === 0) on.addRow()
					else if (next(4) === 0 && on.rows.length > 1) on.removeRows([on.rows[next(on.rows.length)]])
					else on.write([{ row: on.rows[next(on.rows.length)], field: 'name', value: `${seed} ${i}` }])
				}
				const what = next(5)
				if (what < 2) change(s)()
				else if (what < 4) transactAll([a, b], 'Both', () => (change(a)(), change(b)()))
				else s.undo()
			}
			while (a.canRedo || b.canRedo) (a.canRedo ? a : b).redo()
			const end = [state(a), state(b)]
			while (a.canUndo || b.canUndo) (a.canUndo ? a : b).undo()
			expect([state(a), state(b)], `seed ${seed}`).toEqual(start)
			while (a.canRedo || b.canRedo) (a.canRedo ? a : b).redo()
			expect([state(a), state(b)], `seed ${seed}`).toEqual(end)
			for (const s of saved) (await s.flush(), s.stop())
			for (const [i, id] of ['a', 'b'].entries()) {
				const again = persistSource(made(id), { key: id })
				expect(state(again.source as MemorySource), `seed ${seed}`).toBe(end[i])
				again.stop()
			}
		}
	})
})

describe('sources that only show', () => {
	it('CalculatedSource offers nothing that would take typing, and an edit made in code lasts until the next numbers', () => {
		const s = new CalculatedSource(FIELDS, [{ id: 'a', values: { name: 'a' } }])
		expect(s.can.edit).toBe(false)
		expect(s.fields.every((f) => f.readOnly)).toBe(true)
		const other = s as unknown as Record<string, unknown>
		for (const change of ['addRow', 'removeRows', 'setBody', 'addField', 'updateField', 'removeField', 'restoreRows', 'purgeRows', 'followUp', 'putImage']) expect(other[change], change).toBeUndefined()
		s.load([{ id: 'a', values: { name: 'b' } }])
		expect(s.cell('a', 'name').value).toBe('b')
	})

	it('PagedSource offers no editing', () => {
		const s = new PagedSource(FIELDS, async () => ({ total: 0, rows: [] }))
		expect(s.can).toMatchObject({ edit: false, addRow: false, moveRows: false, editFields: false, undo: false })
		for (const change of ['addRow', 'removeRows', 'setBody', 'putImage', 'updateField', 'addField']) expect((s as unknown as Record<string, unknown>)[change], change).toBeUndefined()
	})
})
