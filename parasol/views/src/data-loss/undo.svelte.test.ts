// Undo and redo over a memory source: they bring back exactly what was there and never take away
// what the step didn't make.
import { describe, expect, it } from 'vitest'
import { MemorySource, type MemoryRow } from '../sources/memory.svelte'
import { ViewModel } from '../view-model.svelte'
import { makeView, NO_GROUP, type Field } from '../core'
import { NAME, opt, stored } from './helpers'

const FIELDS = (): Field[] => [structuredClone(NAME), { id: 'n', name: 'N', type: 'number' }, { id: 's', name: 'Status', type: 'choice', options: [opt('a', 'A'), opt('b', 'B')] }, { id: 'up', name: 'Parent', type: 'ref' }]
const ROWS = (): MemoryRow[] => [3, 1, 2].map((n, i) => ({ id: `r${i}`, values: { name: `Row ${i}`, n, s: i ? 'a' : 'b' } }))
function make(rows = ROWS()) {
	const source = new MemorySource(FIELDS(), rows)
	const vm = new ViewModel(source, makeView(source.fields, { kind: 'table' }))
	return { source, vm }
}

describe('undo', () => {
	it('of the row a page was written in does not lose the page without a word', () => {
		const { source, vm } = make()
		const id = vm.addRow()!
		vm.commitEdit('Meeting notes', null, { row: id, field: 'name' })
		source.setBody(id, { type: 'doc', content: 'an hour of typing' })
		while (source.canUndo) vm.undo()
		// The row may go, but then it's in the Trash with its page, or the person was told.
		const kept = source.rows.includes(id) || source.trashed().some((t) => t.id === id)
		expect(kept || /page/i.test(vm.note)).toBe(true)
	})
	it('after the app set new rows does not bring the old ones back over them', () => {
		const { source, vm } = make()
		vm.clear([{ row: 'r0', field: 'n' }])
		source.data = [{ id: 'new', values: { name: 'From the server' } }]
		vm.undo()
		expect(source.rows).toContain('new')
	})
	it('after typing in a page takes back only the last change to the rows', () => {
		const { source, vm } = make()
		vm.setAll([{ row: 'r0', field: 'n' }], '10')
		vm.view.sorts = [{ field: 'n', dir: 'asc' }]
		vm.sortViewOnce()
		source.setBody('r1', { a: 1 })
		source.setBody('r1', { a: 2 })
		// One undo for the sort: the rows' order and the sort rule are back, the value stays.
		vm.undo()
		expect(source.rows).toEqual(['r0', 'r1', 'r2'])
		expect(vm.view.sorts).toHaveLength(1)
		expect(source.cell('r0', 'n').value).toBe(10)
	})
	it('of an edit made before typing in a page leaves the page', () => {
		const { source, vm } = make()
		vm.setAll([{ row: 'r0', field: 'n' }], '10')
		source.setBody('r0', { a: 1 })
		vm.undo()
		expect(source.body('r0')).toEqual({ a: 1 })
		expect(source.cell('r0', 'n').value).toBe(3)
	})
	it('from the toast of a delete works after typing in a page', () => {
		const { source, vm } = make()
		let undo = () => {}
		vm.toaster = { show: (t: { action?: { onClick?: () => void } }) => ((undo = () => t.action?.onClick?.()), 'id'), dismiss() {} } as unknown as typeof vm.toaster
		vm.removeRows(['r0'])
		source.setBody('r1', { a: 1 })
		undo()
		expect(source.rows).toEqual(['r0', 'r1', 'r2'])
	})
	it('from the toast of a delete works after a row arrived from outside', () => {
		const { source, vm } = make()
		let undo = () => {}
		vm.toaster = { show: (t: { action?: { onClick?: () => void } }) => ((undo = () => t.action?.onClick?.()), 'id'), dismiss() {} } as unknown as typeof vm.toaster
		vm.removeRows(['r0'])
		source.put({ id: 'r2', values: { name: 'Changed elsewhere', n: 2, s: 'a' } })
		undo()
		expect(source.rows).toContain('r0')
	})
	it('of a deleted group brings back the option, its color, its rows and its place in the view', () => {
		const { source, vm } = make()
		vm.view.kind = 'board'
		vm.view.group = { field: 's', order: { by: 'manual', keys: ['b', 'a', NO_GROUP] }, collapsed: [] }
		const was = [stored(source), JSON.stringify(vm.view)]
		vm.deleteGroup('b')
		expect(source.cell('r0', 's').value ?? null).toBeNull()
		vm.undo()
		expect(stored(source)).toBe(was[0])
		expect(JSON.stringify(vm.view)).toBe(was[1])
	})
	it('of a deleted option, property and duplicate brings back exactly what was there', () => {
		const { source } = make()
		for (const act of [() => source.updateField('s', { options: [opt('a', 'A')] }), () => source.removeField('s'), () => source.duplicateField('s'), () => source.setFormula('n', '{Name}', 'replace'), () => source.moveField('s', 'n'), () => source.removeRows(['r1', 'r2'])]) {
			const was = stored(source)
			act()
			expect(stored(source)).not.toBe(was)
			source.undo()
			expect(stored(source)).toBe(was)
		}
	})
	it('of a page being loaded is not a step, and does not stamp the row as edited', () => {
		const { source } = make()
		source.addField('date', 'Edited', undefined, { auto: 'edited', readOnly: true })
		const f = source.fields.at(-1)!.id
		source.setBody('r0', { a: 1 }, { outside: true })
		expect(source.cell('r0', f).value).toBeNull()
		source.setBody('r0', { a: 2 })
		expect(source.cell('r0', f).value).not.toBeNull()
	})
	it('of a step that failed half way, with rows and properties added, a deep source too', () => {
		for (const raw of [true, false]) {
			const source = new MemorySource(FIELDS(), ROWS(), { raw })
			const was = stored(source)
			const fail = () =>
				source.transact('Import', () => {
					source.addField('text', 'More')
					source.write([{ row: source.addRow(), field: 'n', value: 1 }, { row: 'r0', field: 'n', value: 99 }])
					source.removeRows(['r1'])
					source.moveRows(['r2'], 0)
					void source.column('n')
					throw new Error('bad line')
				})
			expect(fail).toThrow('bad line')
			expect(stored(source)).toBe(was)
			expect(source.column('n')).toEqual([3, 1, 2])
			expect(source.canUndo).toBe(false)
			expect(source.trashed()).toEqual([])
		}
	})
	it('of a step that failed half way is there, or the half it did is taken back', () => {
		const { source } = make()
		const was = stored(source)
		expect(() =>
			source.transact('Import', () => {
				source.write([{ row: 'r0', field: 'n', value: 99 }])
				throw new Error('bad line')
			}),
		).toThrow('bad line')
		// What it reads as and what it stores agree, and the next edit doesn't carry the failed half in.
		if (source.cell('r0', 'n').value !== 3) source.undo()
		expect(source.cell('r0', 'n').value).toBe(3)
		source.write([{ row: 'r1', field: 'n', value: 7 }])
		source.undo()
		expect(stored(source)).toBe(was)
	})
})

describe('undoing past a new row', () => {
	it('puts it in the Trash as it was at its fullest, says so, and it comes back with its page after other edits', () => {
		const { source, vm } = make()
		const id = vm.addRow()!
		vm.commitEdit('Meeting notes', null, { row: id, field: 'name' })
		source.setBody(id, { type: 'doc', content: 'an hour of typing' })
		while (source.canUndo) vm.undo()
		expect(source.rows).not.toContain(id)
		expect(source.trashed().map((t) => t.values.name)).toEqual(['Meeting notes'])
		source.write([{ row: 'r0', field: 'n', value: 9 }])
		source.restoreRows([id])
		expect(source.cell(id, 'name').value).toBe('Meeting notes')
		expect(source.body(id)).toEqual({ type: 'doc', content: 'an hour of typing' })
	})
	it('says the row is in the Trash', () => {
		const { source, vm } = make()
		const said: (string | undefined)[] = []
		vm.toaster = { show: (t: { description?: string }) => (said.push(t.description), 'id'), dismiss() {} } as unknown as typeof vm.toaster
		const id = vm.addRow()!
		source.setBody(id, { a: 1 })
		vm.undo()
		// Trash is only named where the view offers it.
		expect(said.at(-1)).toBe('Redo brings back the row and what was in it')
		vm.redo()
		vm.more = { ...vm.more, trash: true }
		vm.undo()
		expect(said.at(-1)).toBe('The row is in the Trash')
	})
	it('leaves nothing in the Trash when nothing was put in the row, and a redo brings it back', () => {
		const { source, vm } = make()
		const id = vm.addRow()!
		vm.undo()
		expect(source.trashed()).toEqual([])
		vm.redo()
		expect(source.rows).toContain(id)
	})
	it('pasted rows undone in one go are not Trash', () => {
		const { source, vm } = make()
		vm.sel.pick({ row: 'r2', field: 'name' })
		vm.paste('a\nb\nc')
		expect(source.rows).toHaveLength(5)
		vm.undo()
		expect(source.rows).toHaveLength(3)
		expect(source.trashed()).toEqual([])
	})
})

describe('redo', () => {
	it('of an earlier step keeps a row that arrived, and leaves a deleted one deleted', () => {
		const { source } = make()
		source.write([{ row: 'r0', field: 'n', value: 9 }])
		source.put([{ id: 'x', values: { name: 'X' } }, { id: 'y', values: { name: 'Y' } }])
		source.removeRows(['x'])
		source.write([{ row: 'r0', field: 'n', value: 10 }])
		for (const rows of [['y'], ['y', 'x'], ['y', 'x']]) (source.undo(), expect(source.rows.filter((r) => r === 'x' || r === 'y').sort()).toEqual([...rows].sort()))
		for (const rows of [['x', 'y'], ['y'], ['y']]) (source.redo(), expect(source.rows.filter((r) => r === 'x' || r === 'y').sort()).toEqual(rows))
	})
	it('of deleting a row that arrived from outside deletes it again', () => {
		const { source, vm } = make()
		source.put({ id: 'new', values: { name: 'Arrived' } })
		vm.removeRows(['new'])
		source.undo()
		expect(source.rows).toContain('new')
		source.redo()
		expect(source.rows).not.toContain('new')
	})
})

describe('the Trash', () => {
	it('restores a row with its page, in its place', () => {
		const { source } = make()
		source.setBody('r1', { a: 1 })
		const was = stored(source)
		source.removeRows(['r1'])
		source.write([{ row: 'r0', field: 'n', value: 3.5 }])
		source.write([{ row: 'r0', field: 'n', value: 3 }])
		source.restoreRows(['r1'])
		expect(stored(source)).toBe(was)
		expect(source.body('r1')).toEqual({ a: 1 })
	})
	it('says when rows are deleted for good, so what an app saves lets them go', () => {
		const { source } = make()
		source.removeRows(['r1'])
		let told = 0
		source.subscribe(() => told++)
		source.purgeRows(['r1'])
		expect(told).toBeGreaterThan(0)
	})
	it('deleting a row for good leaves the undo of other changes', () => {
		const { source } = make()
		source.removeRows(['r1'])
		source.write([{ row: 'r0', field: 'n', value: 99 }])
		source.purgeRows(['r1'])
		expect(source.canUndo).toBe(true)
	})
	it('a row deleted for good does not come back with an undo or a redo', () => {
		const { source } = make()
		source.write([{ row: 'r1', field: 'n', value: 5 }])
		source.removeRows(['r1'])
		source.write([{ row: 'r0', field: 'n', value: 99 }])
		source.purgeRows(['r1'])
		while (source.canUndo) source.undo()
		expect(source.rows).toEqual(['r0', 'r2'])
		expect(source.cell('r0', 'n').value).toBe(3)
		while (source.canRedo) source.redo()
		expect(source.rows).toEqual(['r0', 'r2'])
		expect(source.cell('r0', 'n').value).toBe(99)
	})
	it('restores a choice by name into text, text into a choice, and leaves what does not fit as it was', () => {
		const { source } = make()
		source.removeRows(['r1', 'r2'])
		source.updateField('s', { type: 'text' })
		source.updateField('name', { type: 'number' })
		source.restoreRows(['r1'])
		expect(source.cell('r1', 's').value).toBe('A')
		expect(source.cell('r1', 'name').value).toBe('Row 1')
		source.updateField('s', { type: 'multi' })
		source.restoreRows(['r2'])
		expect(source.cell('r2', 's').value).toEqual(['a'])
	})
	it('restores values that fit the property as it is now', () => {
		const { source } = make()
		source.removeRows(['r1'])
		source.updateField('n', { type: 'text' })
		source.restoreRows(['r1'])
		expect(source.cell('r1', 'n').value).toBe('1')
	})
	it('a deleted parent and child both restored are parent and child again', () => {
		const rows = ROWS()
		rows[1].values.up = ['r0']
		const { source } = make(rows)
		source.removeRows(['r0'])
		source.removeRows(['r1'])
		source.restoreRows(['r1'])
		source.restoreRows(['r0'])
		expect(source.rows).toEqual(['r0', 'r1', 'r2'])
		expect(source.cell('r1', 'up').value).toEqual(['r0'])
	})
})

describe('what a source does not let people do', () => {
	it('delete: rows stay when values and rows can not be changed', () => {
		const { source, vm } = make()
		source.can = { ...source.can, edit: false }
		vm.removeRows(['r0'])
		expect(source.rows).toContain('r0')
	})
	it('delete: `removeRows` says so by itself, either way', () => {
		const { source, vm } = make()
		source.can = { ...source.can, edit: false, removeRows: true }
		vm.removeRows(['r0'])
		expect(source.rows).not.toContain('r0')
		source.can = { ...source.can, edit: true, removeRows: false }
		vm.removeRows(['r1'])
		expect(source.rows).toContain('r1')
	})
	it('a read-only view does not delete', () => {
		const source = new MemorySource(FIELDS(), ROWS())
		const vm = new ViewModel(source, makeView(source.fields, { kind: 'table' }), { readOnly: true })
		vm.removeRows(['r0'])
		expect(source.rows).toContain('r0')
	})
	it('new options: typing one does not make it when properties can not be changed', () => {
		const { source, vm } = make()
		source.can = { ...source.can, editFields: false }
		vm.setAll([{ row: 'r0', field: 's' }], 'Brand new')
		expect(source.fields[2].options).toHaveLength(2)
	})
	it('edit a value: typing, paste, clear and fill change nothing', () => {
		const { source, vm } = make()
		source.can = { ...source.can, edit: false }
		const was = stored(source)
		vm.startEdit({ row: 'r0', field: 'n' })
		vm.commitEdit('9', null)
		vm.sel.pick({ row: 'r0', field: 'n' })
		vm.sel.pick({ row: 'r2', field: 'n' }, true)
		vm.paste('9')
		vm.clear()
		vm.fillDown()
		expect(stored(source)).toBe(was)
	})
})
