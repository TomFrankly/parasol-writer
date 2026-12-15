import { describe, expect, it } from 'vitest'
import { MemorySource } from './memory.svelte'
import type { Field } from '../core/model'

const fields: Field[] = [
	{ id: 'name', name: 'Name', type: 'text', primary: true },
	{ id: 'n', name: 'N', type: 'number' },
]
const make = () =>
	new MemorySource(
		structuredClone(fields),
		['a', 'b', 'c', 'd'].map((id, i) => ({ id, values: { name: id.toUpperCase(), n: i } })),
	)

// Undo puts values back into the rows that are there, and a move keeps only the order, so a
// view redraws what changed rather than every value.
describe('MemorySource undo at speed', () => {
	it('undoes and redoes a move by its order, keeping the row objects', () => {
		const s = make()
		const before = s.data.map((r) => r)
		s.moveRows(['a'], 3)
		expect(s.rows).toEqual(['b', 'c', 'd', 'a'])
		s.undo()
		expect(s.rows).toEqual(['a', 'b', 'c', 'd'])
		s.data.forEach((r, i) => expect(r).toBe(before[i]))
		s.redo()
		expect(s.rows).toEqual(['b', 'c', 'd', 'a'])
	})

	it('undoes an edit into the same row, values and all', () => {
		const s = make()
		const row = s.data[1]
		s.write([{ row: 'b', field: 'n', value: 42 }])
		s.writeText([{ row: 'b', field: 'name', text: '' }])
		expect(s.cell('b', 'name').origin).toBe('none')
		s.undo()
		s.undo()
		expect(s.cell('b', 'n').value).toBe(1)
		expect(s.cell('b', 'name').value).toBe('B')
		expect(s.data[1]).toBe(row)
		s.redo()
		expect(s.cell('b', 'n').value).toBe(42)
	})

	it('brings a deleted row back on undo, and a field change too', () => {
		const s = make()
		s.removeRows(['c'])
		s.updateField('n', { name: 'Count' })
		s.undo()
		expect(s.fields[1].name).toBe('N')
		s.undo()
		expect(s.rows).toEqual(['a', 'b', 'c', 'd'])
		expect(s.cell('c', 'name').value).toBe('C')
	})

	it('reads every value again when the rows are replaced from outside', () => {
		const s = make()
		s.load([{ id: 'a', values: { name: 'New A', n: 9 } }])
		expect(s.cell('a', 'name').value).toBe('New A')
		expect(s.canUndo).toBe(false)
	})
})

// A step keeps each row's last copy and shares it with the steps around it; a row that comes back
// from one must be its own object, or editing it would rewrite the other steps.
describe('MemorySource undo with shared row copies', () => {
	const n = (s: MemorySource, row: string) => s.cell(row, 'n').value

	it('a row brought back, edited and deleted again still undoes to what each step had', () => {
		const s = make()
		s.write([{ row: 'a', field: 'n', value: 10 }], 'Edit N')
		s.removeRows(['b'])
		s.undo()
		expect(s.rows).toEqual(['a', 'b', 'c', 'd'])
		// Edit the row that came back, then delete it and bring it back once more.
		s.write([{ row: 'b', field: 'n', value: 99 }], 'Edit N')
		s.removeRows(['b'])
		s.undo()
		expect(n(s, 'b')).toBe(99)
		s.undo()
		expect(n(s, 'b')).toBe(1)
		// Further back than the edit: the first step never saw 99.
		s.undo()
		expect(n(s, 'a')).toBe(0)
		expect(n(s, 'b')).toBe(1)
		expect(s.canUndo).toBe(false)
		// And forward again, step by step.
		s.redo()
		expect([n(s, 'a'), n(s, 'b')]).toEqual([10, 1])
		s.redo()
		expect(n(s, 'b')).toBe(99)
		s.redo()
		expect(s.rows).toEqual(['a', 'c', 'd'])
	})

	it('an edit to one row leaves the other rows of an older step as they were', () => {
		const s = make()
		s.write([{ row: 'a', field: 'n', value: 10 }], 'Edit N')
		s.write([{ row: 'b', field: 'n', value: 20 }], 'Edit N')
		s.write([{ row: 'a', field: 'n', value: 30 }], 'Edit N')
		s.undo()
		expect([n(s, 'a'), n(s, 'b')]).toEqual([10, 20])
		s.undo()
		expect([n(s, 'a'), n(s, 'b')]).toEqual([10, 1])
		s.undo()
		expect([n(s, 'a'), n(s, 'b')]).toEqual([0, 1])
	})

	it('new rows set from outside are copied afresh', () => {
		const s = make()
		s.write([{ row: 'a', field: 'n', value: 10 }], 'Edit N')
		s.data = ['a', 'b'].map((id) => ({ id, values: { name: id, n: 7 } }))
		s.write([{ row: 'b', field: 'n', value: 8 }], 'Edit N')
		s.undo()
		expect([n(s, 'a'), n(s, 'b')]).toEqual([7, 7])
	})
})

