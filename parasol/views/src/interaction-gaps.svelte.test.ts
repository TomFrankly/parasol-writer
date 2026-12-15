// What a view can do without a drag or a settings panel: move rows with keys or Move to,
// hide, reorder, rename, recolor and delete groups, add a row at the top,
// paste past the last row, restore deleted rows from the trash, and no row
// reordering where the source says rows can't be moved.
import { describe, expect, it, vi } from 'vitest'
import { ViewModel } from './view-model.svelte'
import { MemorySource } from './sources/memory.svelte'
import { makeView, NO_GROUP, type Field, type ViewConfig } from './core'
import { moreGroups } from './toolbar/more-items'

const FIELDS: Field[] = [
	{ id: 'name', name: 'Title', type: 'text', primary: true },
	{
		id: 'stage',
		name: 'Stage',
		type: 'choice',
		options: [
			{ id: 'todo', label: 'To do', hue: 'gray' },
			{ id: 'doing', label: 'Doing', hue: 'blue' },
			{ id: 'done', label: 'Done', hue: 'green' },
		],
	},
]
const ROWS = [
	{ id: 'a', values: { name: 'A', stage: 'todo' } },
	{ id: 'b', values: { name: 'B', stage: 'todo' } },
	{ id: 'c', values: { name: 'C', stage: 'doing' } },
	{ id: 'd', values: { name: 'D', stage: 'done' } },
]
function model(more: Partial<ViewConfig> = {}, kind: ViewConfig['kind'] = 'board') {
	const s = new MemorySource(structuredClone(FIELDS), structuredClone(ROWS))
	const view = $state({ ...makeView(s.fields, { kind }), group: { field: 'stage', collapsed: [] }, ...more })
	const vm = new ViewModel(s, view)
	return { s, vm }
}
const keys = (vm: ViewModel) => vm.result.groups!.map((g) => g.key)
const stage = (s: MemorySource, id: string) => s.cell(id, 'stage').value

describe('rows that can’t be moved', () => {
	it('can.moveRows or can.edit off: no reordering', () => {
		const { s, vm } = model({}, 'table')
		expect(vm.canMoveRows).toBe(true)
		s.can = { ...s.can, moveRows: false }
		expect(vm.canMoveRows).toBe(false)
		s.can = { ...s.can, moveRows: true, edit: false }
		expect(vm.canMoveRows).toBe(false)
	})
})

describe('moving without a drag', () => {
	it('right and left move a card to the next and previous column, one undo step', () => {
		const { s, vm } = model()
		vm.sel.pickRow('a')
		expect(vm.moveSelected('right')).toBe(true)
		expect(stage(s, 'a')).toBe('doing')
		expect(vm.moveSelected('left')).toBe(true)
		expect(stage(s, 'a')).toBe('todo')
		expect(vm.moveSelected('left')).toBe(false)
		vm.undo()
		expect(stage(s, 'a')).toBe('doing')
	})

	it('down and up move a row past its neighbor in its group', () => {
		const { s, vm } = model()
		vm.sel.pickRow('a')
		expect(vm.moveSelected('down')).toBe(true)
		expect(s.rows.indexOf('a')).toBeGreaterThan(s.rows.indexOf('b'))
		expect(vm.moveSelected('down')).toBe(false)
		expect(vm.moveSelected('up')).toBe(true)
		expect(s.rows.indexOf('a')).toBeLessThan(s.rows.indexOf('b'))
	})

	it('a source whose rows can’t be moved keeps them where they are', () => {
		const { s, vm } = model()
		s.can = { ...s.can, moveRows: false }
		vm.sel.pickRow('a')
		expect(vm.moveSelected('down')).toBe(false)
		expect(s.rows[0]).toBe('a')
	})
})

describe('a board’s groups', () => {
	it('hides one group, lists it as hidden, and shows it again', () => {
		const { vm } = model()
		vm.hideGroup('doing')
		expect(keys(vm)).not.toContain('doing')
		expect(vm.result.hiddenGroups?.map((g) => g.key)).toEqual(['doing'])
		vm.showGroup('doing')
		expect(keys(vm)).toContain('doing')
		expect(vm.view.group?.hidden).toBeUndefined()
	})

	it('moves a group, making the order manual', () => {
		const { vm } = model()
		const before = keys(vm)
		vm.moveGroup('done', 0)
		expect(vm.view.group?.order?.by).toBe('manual')
		expect(keys(vm)[0]).toBe('done')
		expect(keys(vm).slice(1)).toEqual(before.filter((k) => k !== 'done'))
	})

	it('renames and recolors a group, and won’t take a name already used', () => {
		const { s, vm } = model()
		expect(vm.canEditGroups).toBe(true)
		vm.renameGroup('doing', 'In progress')
		expect(s.fields[1].options?.find((o) => o.id === 'doing')?.label).toBe('In progress')
		vm.renameGroup('doing', 'done')
		expect(s.fields[1].options?.find((o) => o.id === 'doing')?.label).toBe('In progress')
		vm.colorGroup('doing', 'red')
		expect(s.fields[1].options?.find((o) => o.id === 'doing')?.hue).toBe('red')
	})

	it('deletes a group: its rows move to No Stage, in one undo step', () => {
		const { s, vm } = model()
		vm.deleteGroup('todo')
		expect(s.fields[1].options?.some((o) => o.id === 'todo')).toBe(false)
		expect(stage(s, 'a') ?? null).toBe(null)
		expect(keys(vm)).toContain(NO_GROUP)
		expect(vm.note).toContain('moved to No Stage')
		vm.undo()
		expect(stage(s, 'a')).toBe('todo')
		expect(s.fields[1].options?.some((o) => o.id === 'todo')).toBe(true)
	})
})

describe('a new row at the top', () => {
	it('goes first, in the first group', () => {
		const { s, vm } = model({}, 'table')
		vm.addRowFirst()
		expect(s.rows).toHaveLength(5)
		expect(stage(s, s.rows[0])).toBe(vm.result.groups![0].key === NO_GROUP ? null : vm.result.groups![0].key)
		const plain = model({ group: undefined }, 'table')
		plain.vm.addRowFirst()
		expect(plain.s.rows[0]).not.toBe('a')
	})
})

describe('paste past the last row', () => {
	it('adds rows for the lines left over, one undo step', () => {
		const { s, vm } = model({ group: undefined }, 'table')
		vm.sel.pick({ row: 'd', field: 'name' })
		vm.paste('D2\nE\nF')
		expect(s.rows).toHaveLength(6)
		expect(s.rows.slice(4).map((r) => s.cell(r, 'name').value)).toEqual(['E', 'F'])
		vm.undo()
		expect(s.rows).toHaveLength(4)
		expect(s.cell('d', 'name').value).toBe('D')
	})
})

describe('the trash', () => {
	it('keeps deleted rows, restores them where they were, and deletes them for good', () => {
		const s = new MemorySource(structuredClone(FIELDS), structuredClone(ROWS))
		vi.spyOn(Date, 'now').mockReturnValue(1000)
		s.removeRows(['b', 'c'])
		expect(s.trashed().map((t) => t.id)).toEqual(['c', 'b'])
		expect(s.trashed()[0]).toMatchObject({ deleted: 1000, values: { name: 'C' } })
		s.restoreRows(['b'])
		expect(s.rows).toEqual(['a', 'b', 'd'])
		expect(s.trashed().map((t) => t.id)).toEqual(['c'])
		s.purgeRows(['c'])
		expect(s.trashed()).toEqual([])
		vi.restoreAllMocks()
	})

	it('a row deleted and then undone isn’t in the trash', () => {
		const s = new MemorySource(structuredClone(FIELDS), structuredClone(ROWS))
		s.removeRows(['a'])
		s.undo()
		expect(s.trashed()).toEqual([])
	})

	it('shows in the ⋯ menu only when the app turns it on and the source keeps a trash', () => {
		const base = { view: makeView(FIELDS, { kind: 'table' }), paged: false, canImport: true, canEdit: true, phone: false }
		expect(moreGroups({ ...base, more: {}, trash: true })).toEqual([])
		expect(moreGroups({ ...base, more: { trash: true }, trash: false })).toEqual([])
		expect(moreGroups({ ...base, more: { trash: true }, trash: true })).toEqual([[{ kind: 'trash' }]])
	})
})
