// Edit property (PropertyEditor): against MemorySource (every method, undoable), and against a
// source that has only some of the methods (each missing one hides its control).
import '@testing-library/jest-dom/vitest'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/svelte'
import { flushSync, tick } from 'svelte'

vi.mock('@parasolui/ui/icon', async (real) => ({ ...(await real<object>()), ParasolIcon: (await import('./IconNameFixture.test.svelte')).default }))

import PropertyEditor from './PropertyEditor.svelte'
import PropertyPopover from './PropertyPopover.svelte'
import FieldsPanel from '../toolbar/FieldsPanel.svelte'
import { MemorySource } from '../sources/memory.svelte'
import { ViewModel } from '../view-model.svelte'
import { makeView, TYPES, type Field, type RelationTarget } from '../core'
import { loadAll } from '../load-all'

beforeAll(loadAll)
vi.setConfig({ testTimeout: 20_000 })
afterEach(cleanup)

const FIELDS: Field[] = [
	{ id: 'name', name: 'Name', type: 'text', primary: true },
	{ id: 'state', name: 'State', type: 'choice', options: [{ id: 'todo', label: 'To do', hue: 'gray' }] },
	{ id: 'cost', name: 'Cost', type: 'number' },
	{ id: 'due', name: 'Due', type: 'date' },
	{ id: 'project', name: 'Project', type: 'ref', refKinds: ['projects'] },
]
const ROWS = [
	{ id: 'a', values: { name: 'Alpha', state: 'todo', cost: 1234.5, due: '2026-03-04' } },
	{ id: 'b', values: { name: 'Beta', cost: 2 } },
]
function model<S extends MemorySource>(make: (f: Field[], r: typeof ROWS) => S = (f, r) => new MemorySource(f, r) as S) {
	const s = make(structuredClone(FIELDS), structuredClone(ROWS))
	const view = $state(makeView(s.fields, { kind: 'table' }))
	return { s, vm: new ViewModel(s, view) }
}
const settle = async () => {
	flushSync()
	await tick()
	flushSync()
}
const field = (s: MemorySource, id: string) => s.fields.find((f) => f.id === id)

describe('Edit property on a MemorySource', () => {
	it('renames and describes a property, one undo step each', async () => {
		const { s, vm } = model()
		render(PropertyEditor, { vm, field: 'cost' })
		const name = screen.getByTestId('prop-name') as HTMLInputElement
		expect(name.value).toBe('Cost')
		await fireEvent.input(name, { target: { value: 'Price' } })
		await fireEvent.blur(name)
		expect(field(s, 'cost')?.name).toBe('Price')
		const desc = screen.getByTestId('prop-description') as HTMLInputElement
		await fireEvent.input(desc, { target: { value: 'What it costs' } })
		await fireEvent.keyDown(desc, { key: 'Enter' })
		expect(field(s, 'cost')?.description).toBe('What it costs')
		s.undo?.()
		expect(field(s, 'cost')?.description).toBeUndefined()
		expect(field(s, 'cost')?.name).toBe('Price')
	})

	it("shows each type's own settings", async () => {
		const { vm } = model()
		const n = render(PropertyEditor, { vm, field: 'cost' })
		for (const id of ['prop-number-format', 'prop-decimals', 'prop-unit']) expect(screen.getByTestId(id)).toBeInTheDocument()
		expect(screen.queryByTestId('prop-options')).toBeNull()
		n.unmount()
		const d = render(PropertyEditor, { vm, field: 'due' })
		expect(screen.getByTestId('prop-date-format')).toBeInTheDocument()
		expect(screen.getByTestId('prop-time-format')).toBeInTheDocument()
		d.unmount()
		render(PropertyEditor, { vm, field: 'state' })
		expect(screen.getByTestId('option-pill-todo')).toBeInTheDocument()
		expect(screen.getByTestId('prop-option-sort')).toBeInTheDocument()
	})

	it("adds, renames and removes a choice's options", async () => {
		const { s, vm } = model()
		render(PropertyEditor, { vm, field: 'state' })
		// Add an option is placeholder text until clicked, then a field that stays open for the next.
		expect(screen.queryByTestId('prop-option-new')).toBeNull()
		await fireEvent.click(screen.getByTestId('option-add'))
		const add = screen.getByTestId('prop-option-new') as HTMLInputElement
		await fireEvent.input(add, { target: { value: 'Done' } })
		await fireEvent.keyDown(add, { key: 'Enter' })
		await settle()
		expect(field(s, 'state')?.options?.map((o) => o.label)).toEqual(['To do', 'Done'])
		await fireEvent.dblClick(screen.getByTestId('option-pill-todo'))
		await settle()
		const rename = screen.getByTestId('option-rename') as HTMLInputElement
		await fireEvent.input(rename, { target: { value: 'Next' } })
		await fireEvent.keyDown(rename, { key: 'Enter' })
		expect(field(s, 'state')?.options?.[0].label).toBe('Next')
		await fireEvent.pointerDown(screen.getByTestId('option-menu-todo'), { button: 0, pointerType: 'mouse' })
		await fireEvent.pointerUp(screen.getByTestId('option-menu-todo'), { button: 0, pointerType: 'mouse' })
		await fireEvent.click(screen.getByTestId('option-menu-todo'))
		await settle()
		await fireEvent.click(await screen.findByTestId('option-delete'))
		expect(field(s, 'state')?.options?.map((o) => o.label)).toEqual(['Done'])
		// The row that held the option it removed holds nothing now.
		expect(s.cell('a', 'state').value ?? undefined).toBeUndefined()
	})

	it('duplicates a property with its values, just after it', async () => {
		const { s, vm } = model()
		render(PropertyEditor, { vm, field: 'cost' })
		await fireEvent.click(screen.getByTestId('prop-duplicate'))
		const at = s.fields.findIndex((f) => f.id === 'cost')
		const copy = s.fields[at + 1]
		expect(copy.name).toBe('Cost 2')
		expect(s.cell('a', copy.id).value).toBe(1234.5)
		expect(s.cell('b', copy.id).value).toBe(2)
		s.undo?.()
		expect(s.fields.map((f) => f.id)).toEqual(FIELDS.map((f) => f.id))
	})

	it('deletes at once with Undo where the source can undo it (no question)', async () => {
		const { s, vm } = model()
		const done = vi.fn()
		render(PropertyEditor, { vm, field: 'cost', ondone: done })
		await fireEvent.click(screen.getByTestId('prop-delete'))
		expect(field(s, 'cost')).toBeUndefined()
		expect(done).toHaveBeenCalled()
		expect(vm.note).toBe('Deleted Cost')
		s.undo?.()
		expect(field(s, 'cost')?.name).toBe('Cost')
	})

	it('moves a property in the table’s own order, so a new view starts in it', () => {
		const { s } = model()
		s.moveField('due', 'state')
		expect(s.fields.map((f) => f.id)).toEqual(['name', 'due', 'state', 'cost', 'project'])
		s.moveField('name', null)
		expect(s.fields.at(-1)?.id).toBe('name')
		expect(makeView(s.fields, { kind: 'table' }).fields.map((f) => f.id)[0]).toBe('due')
	})

	it("opens a property's page in the view settings from the Properties list", async () => {
		const { vm } = model()
		render(FieldsPanel, { vm, fill: true })
		await fireEvent.click(screen.getByTestId('field-edit-cost'))
		expect(vm.settings).toBe('property')
		expect(vm.settingsField).toBe('cost')
	})
})

/** A source with no duplicate, no move and no undo for properties: what an app's server source might be. */
class Limited extends MemorySource {
	declare duplicateField: undefined
	declare moveField: undefined
	reversed: unknown[] = []
	removed: unknown[] = []
	constructor(f: Field[], r: typeof ROWS) {
		super(f, r)
		this.can = { ...this.can, undoFields: false }
		Object.defineProperty(this, 'duplicateField', { value: undefined })
		Object.defineProperty(this, 'moveField', { value: undefined })
	}
	relationTargets(): RelationTarget[] {
		return [
			{ kind: 'projects', db: 'projects', name: 'Projects' },
			{ kind: 'tasks', db: 'tasks', name: 'Tasks', self: true },
		]
	}
	setReverse(id: string, reverse: { name: string } | null) {
		this.reversed.push([id, reverse])
		this.updateField(id, { reverse: reverse ? { db: 'projects', id: 'tasks', name: reverse.name } : undefined })
	}
	override removeField(id: string, opts?: { reverse?: 'delete' | 'keep' }) {
		this.removed.push([id, opts])
		super.removeField(id)
	}
}

describe('Edit property on a source with some of the methods', () => {
	it('hides what the source has no method for', () => {
		const { vm } = model((f, r) => new Limited(f, r))
		render(PropertyEditor, { vm, field: 'cost' })
		expect(screen.queryByTestId('prop-duplicate')).toBeNull()
		expect(screen.getByTestId('prop-delete')).toBeInTheDocument()
	})

	it('shows nothing to edit on a source whose properties are fixed', () => {
		const { s, vm } = model()
		s.can = { ...s.can, editFields: false }
		render(PropertyEditor, { vm, field: 'cost' })
		expect(screen.getByTestId('prop-name')).toBeDisabled()
		for (const id of ['prop-description', 'prop-number-format', 'prop-duplicate', 'prop-delete']) expect(screen.queryByTestId(id)).toBeNull()
	})

	it('makes a relation two-way: Show on <database>, then its name there', async () => {
		const { s, vm } = model((f, r) => new Limited(f, r))
		render(PropertyEditor, { vm, field: 'project' })
		expect(screen.getByTestId('prop-related')).toHaveTextContent('Projects')
		expect(screen.getByTestId('prop-limit')).toBeInTheDocument()
		await fireEvent.click(screen.getByTestId('prop-two-way'))
		await settle()
		// Named for the database it's in (the target marked `self`).
		expect(s.reversed).toEqual([['project', { name: 'Tasks' }]])
		const rev = screen.getByTestId('prop-reverse-name') as HTMLInputElement
		await fireEvent.input(rev, { target: { value: 'Open tasks' } })
		await fireEvent.blur(rev)
		expect(s.reversed.at(-1)).toEqual(['project', { name: 'Open tasks' }])
	})

	it("asks before a delete it can't undo, and asks about a two-way relation's other side", async () => {
		const { s, vm } = model((f, r) => new Limited(f, r))
		render(PropertyPopover, { vm })
		expect(vm.deleteProperty('cost')).toBe(false)
		await settle()
		expect(field(s, 'cost')).toBeDefined()
		expect(screen.getByText('Delete Cost?')).toBeInTheDocument()
		await fireEvent.click(screen.getByRole('button', { name: 'Delete property' }))
		await settle()
		expect(field(s, 'cost')).toBeUndefined()
		s.setReverse('project', { name: 'Tasks' })
		vm.deleteProperty('project')
		await settle()
		await fireEvent.click(screen.getByTestId('prop-delete-keep'))
		expect(s.removed.at(-1)).toEqual(['project', { reverse: 'keep' }])
	})
})

describe("a number's and a date's format", () => {
	const num = (v: number, f: Partial<Field>) => TYPES.number.format(v, { id: 'n', name: 'N', type: 'number', ...f })
	const date = (v: string, f: Partial<Field>) => TYPES.date.format(v, { id: 'd', name: 'D', type: 'date', ...f })
	it('reads Number format and Decimal places', () => {
		expect(num(1234.5, {})).toBe(new Intl.NumberFormat(undefined, { maximumFractionDigits: 6 }).format(1234.5))
		expect(num(1234.5, { numberFormat: 'plain' })).not.toMatch(/[,  .](?=\d{3})/)
		expect(num(2, { decimals: 2 })).toBe(new Intl.NumberFormat(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(2))
	})
	it('reads Date format and Time format', () => {
		expect(date('2026-03-04', { dateFormat: 'mdy' })).toBe('03/04/2026')
		expect(date('2026-03-04', { dateFormat: 'dmy' })).toBe('04/03/2026')
		expect(date('2026-03-04', { dateFormat: 'ymd' })).toBe('2026/03/04')
		expect(date('2026-03-04T16:05', { dateFormat: 'ymd', timeFormat: '24h' })).toBe('2026/03/04 16:05')
		expect(date('2026-03-04T16:05', { dateFormat: 'ymd', timeFormat: '12h' })).toMatch(/^2026\/03\/04 4:05\s?PM$/)
	})
})

// Nitpick qoqxy2dq7l: one left edge, no sideways scroll. jsdom has no layout, so this holds the
// structure that gives it: the popover scrolls only up and down, the type icon sits inside the name
// field (whose box starts at the edge), and Groups and default…, Duplicate and Delete are menu rows
// (their marks at the edge, only their hover fill past it).
describe('Edit property: its edges', () => {
	it('the popover scrolls up and down only; the name field holds the type icon; the actions are menu rows', async () => {
		const { vm } = model()
		render(PropertyPopover, { vm })
		vm.editProperty('state', null)
		await settle()
		const pop = await screen.findByTestId('property-popover')
		expect(pop).toHaveClass('overflow-x-hidden', 'overflow-y-auto')
		const name = screen.getByTestId('prop-name')
		expect(name).toHaveClass('dvpe-name-field', 'min-w-0')
		expect(name.parentElement?.querySelector('.dvpe-name-icon')).not.toBeNull()
		for (const id of ['prop-duplicate', 'prop-delete']) {
			const row = screen.queryByTestId(id)
			if (!row) continue
			expect(row.tagName).toBe('BUTTON')
			expect(row).toHaveClass('dvpe-row')
		}
		expect(screen.getByTestId('prop-duplicate')).toHaveClass('dvpe-row')
		// A long option list's fields shrink with the popover rather than widening it.
		for (const input of screen.getByTestId('prop-options').querySelectorAll('input')) expect(input).toHaveClass('min-w-0')
	})
})
