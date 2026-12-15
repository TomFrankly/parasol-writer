// CSV import: the imported rows are selected and scrolled into view, the toast says what
// came in on one line and what else happened under it, and its Undo takes the import back.
import { describe, expect, it, vi } from 'vitest'
import { tick } from 'svelte'
import { ToasterStore } from '@parasolui/ui/toast'
import { MemorySource } from './sources/memory.svelte'
import { ViewModel, importDetails } from './view-model.svelte'
import { makeView } from './core/view'
import type { Field } from './core/model'

const FIELDS: Field[] = [
	{ id: 'name', name: 'Name', type: 'text', primary: true },
	{ id: 'points', name: 'Points', type: 'number' },
	{ id: 'status', name: 'Status', type: 'choice', options: [{ id: 'idea', label: 'Idea' }] },
	{ id: 'made', name: 'Made', type: 'text', readOnly: true },
]
function make() {
	const s = new MemorySource(structuredClone(FIELDS), [{ id: 'a', values: { name: 'A' } }])
	const view = $state(makeView(s.fields))
	const vm = new ViewModel(s, view)
	vm.toaster = new ToasterStore()
	return { s, vm }
}
const CSV = 'Name,Points,Status,Made,Owner\nOne,3,Idea,x,Tom\nTwo,abc,Bogus,y,\n'

describe('importing a CSV', () => {
	it('says what it skipped and added, under a one-line title', () => {
		const { vm } = make()
		vm.importCSV(CSV)
		const t = vm.toaster!.active[0]
		expect(t.title).toBe('Imported 2 rows')
		expect(t.description).toBe('New property: Owner. New option: Bogus. Skipped column: Made. Left 1 value blank that didn’t fit: “abc” in Points.')
	})

	it('writes no details when everything fit', () => {
		expect(importDetails({ rows: 2, added: [], skipped: [], options: [], blank: [] })).toBeUndefined()
	})

	it('selects the new rows and brings the first into view', async () => {
		const { s, vm } = make()
		const reveal = vi.fn()
		vm.reveal = reveal
		vm.importCSV(CSV)
		const made = s.rows.slice(-2)
		expect(made.every((id) => vm.sel.isRow(id))).toBe(true)
		await tick()
		expect(reveal).toHaveBeenCalledWith(made[0])
	})

	it('the toast’s Undo takes the whole import back', () => {
		const { s, vm } = make()
		vm.importCSV(CSV)
		const undo = vm.toaster!.active[0].action!
		expect(undo.label).toBe('Undo')
		undo.onClick()
		expect(s.rows).toEqual(['a'])
		expect(s.fields.map((f) => f.name)).not.toContain('Owner')
		expect(s.fields.find((f) => f.id === 'status')!.options!.map((o) => o.label)).toEqual(['Idea'])
	})
})
