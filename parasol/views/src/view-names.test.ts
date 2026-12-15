// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { copyAs, newViewName } from './view-names'
import { makeView, setHidden, shownFields, groupBy, rememberLayout, syncFields, type ViewConfig } from './core/view'
import type { Field } from './core/model'
import { switchLayout } from './toolbar/board-group'
import { switchKind } from './toolbar/switch-kind'
import { draftOf, applyDraft, savedCopy } from './view-draft'
import type { ViewModel } from './view-model.svelte'

const FIELDS: Field[] = [
	{ id: 'title', name: 'Title', type: 'text', primary: true },
	{ id: 'status', name: 'Status', type: 'choice', options: [] },
	{ id: 'owner', name: 'Owner', type: 'text' },
	{ id: 'due', name: 'Due', type: 'date' },
	{ id: 'cover', name: 'Cover', type: 'image' },
]
const shown = (v: ViewConfig) => shownFields(v, FIELDS).map((f) => f.id)
/** The least of a view model switchKind reads. */
const vmOf = (view: ViewConfig) => ({ view, source: { fields: FIELDS }, panel: 'fields' }) as unknown as ViewModel

describe('view names (rule 100)', () => {
	it('names a new view after its layout, numbered when taken', () => {
		expect(newViewName('board', ['All'])).toBe('Board')
		expect(newViewName('board', ['Board'])).toBe('Board 2')
		expect(newViewName('board', ['Board', 'Board 2'])).toBe('Board 3')
	})

	it('a view keeps its name when its layout changes, even one called after its old layout', () => {
		for (const name of ['Board', 'Board 2', 'Mine']) {
			const view = makeView(FIELDS, { name, kind: 'board' })
			const vm = vmOf(view)
			switchKind(vm, 'table')
			expect(view.kind).toBe('table')
			expect(view.name).toBe(name)
			expect(vm.panel).toBeNull()
		}
	})

	it('a view saved with no name keeps the layout name it showed when its layout changes', () => {
		const view = makeView(FIELDS, { name: '', kind: 'gallery' })
		switchKind(vmOf(view), 'board')
		expect(view.name).toBe('Gallery')
	})

	it('Reset of a layout change keeps the name', () => {
		const view = makeView(FIELDS, { name: 'Board', kind: 'board' })
		const saved = draftOf(view)
		switchLayout(view, FIELDS, 'table')
		applyDraft(view, saved)
		expect(view.kind).toBe('board')
		expect(view.name).toBe('Board')
	})
})

describe('each layout keeps its own setup', () => {
	it('Table → Gallery → Table brings back the table’s properties, their order and widths', () => {
		const view = makeView(FIELDS, { name: 'Tasks' })
		setHidden(view, 'due', true)
		view.fields = [view.fields[0], view.fields[2], view.fields[1], ...view.fields.slice(3)]
		view.fields[1].width = 320
		const table = JSON.stringify(view.fields)
		switchLayout(view, FIELDS, 'gallery')
		// A layout shown for the first time starts from what the view had.
		expect(shown(view)).toEqual(['title', 'owner', 'status', 'cover'])
		setHidden(view, 'owner', true)
		setHidden(view, 'status', true)
		view.gallery.size = 'l'
		view.gallery.cover = 'cover'
		switchLayout(view, FIELDS, 'table')
		expect(JSON.stringify(view.fields)).toBe(table)
		switchLayout(view, FIELDS, 'gallery')
		expect(shown(view)).toEqual(['title', 'cover'])
		expect(view.gallery.size).toBe('l')
	})

	it('filters and sorts are the view’s in every layout; a board’s grouping is the board’s', () => {
		const view = makeView(FIELDS, { name: 'Work', filters: [{ id: 'f', field: 'owner', op: 'contains', value: 'a' }] })
		switchLayout(view, FIELDS, 'board')
		expect(view.group?.field).toBe('status')
		groupBy(view, FIELDS[2])
		view.sorts = [{ field: 'due', dir: 'asc' }]
		switchLayout(view, FIELDS, 'table')
		expect(view.group).toBeNull()
		expect(view.sorts).toEqual([{ field: 'due', dir: 'asc' }])
		expect(view.filters).toHaveLength(1)
		view.filters = []
		switchLayout(view, FIELDS, 'board')
		expect(view.group?.field).toBe('owner')
		expect(view.filters).toEqual([])
		expect(view.sorts).toHaveLength(1)
	})

	it('keeps what it put away across a save and reload, and only the layouts left are put away', () => {
		const view = makeView(FIELDS)
		setHidden(view, 'owner', true)
		switchLayout(view, FIELDS, 'list')
		expect(Object.keys(view.layouts ?? {})).toEqual(['table'])
		const reloaded: ViewConfig = JSON.parse(JSON.stringify(view))
		setHidden(reloaded, 'owner', false)
		switchLayout(reloaded, FIELDS, 'table')
		expect(shown(reloaded)).not.toContain('owner')
		expect(Object.keys(reloaded.layouts ?? {})).toEqual(['list'])
	})

	it('a property deleted while its layout was put away is gone from it, and a new one joins it', () => {
		const view = makeView(FIELDS)
		switchLayout(view, FIELDS, 'gallery')
		const fewer = FIELDS.filter((f) => f.id !== 'owner')
		syncFields(view, fewer)
		expect(view.layouts!.table!.fields.map((f) => f.id)).not.toContain('owner')
		const more: Field[] = [...fewer, { id: 'size', name: 'Size', type: 'number' }]
		switchLayout(view, more, 'table')
		expect(view.fields.map((f) => f.id)).toEqual(['title', 'status', 'due', 'cover', 'size'])
	})

	it('Reset of a layout change brings that layout’s properties back too', () => {
		const view = makeView(FIELDS)
		setHidden(view, 'status', true)
		const saved = draftOf(view)
		switchLayout(view, FIELDS, 'gallery')
		setHidden(view, 'status', false)
		// What a store keeps while the change is unsaved: the table as it was.
		expect(shown(savedCopy(view, saved))).not.toContain('status')
		applyDraft(view, saved)
		expect(view.kind).toBe('table')
		expect(shown(view)).not.toContain('status')
		expect(view.layouts!.gallery).toBeTruthy()
	})
})

describe('views saved before layouts kept their own setup', () => {
	it('load and draw unchanged, and their first switch starts from what they had', () => {
		// As a view was saved before (no `layouts`): a board with three cards' properties.
		const old = makeView(FIELDS, { name: 'Board', kind: 'board' })
		setHidden(old, 'due', true)
		groupBy(old, FIELDS[1])
		const json = JSON.stringify(old)
		expect(json).not.toContain('layouts')
		const loaded: ViewConfig = JSON.parse(json)
		syncFields(loaded, FIELDS)
		expect(JSON.stringify(loaded)).toBe(json)
		expect(loaded.name).toBe('Board')
		switchKind(vmOf(loaded), 'table')
		expect(loaded.name).toBe('Board')
		expect(shown(loaded)).toEqual(['title', 'status', 'owner', 'cover'])
		expect(loaded.group?.field).toBe('status')
	})

	it('rememberLayout to the layout in use changes nothing', () => {
		const view = makeView(FIELDS)
		expect(rememberLayout(view, 'table')).toBe(false)
		expect(view.layouts).toBeUndefined()
	})
})

describe('Duplicate as', () => {
	it('copies the filters and sorts into the layout, named after it and made unique', () => {
		const view = makeView(FIELDS, { name: 'Mine', icon: 'lucide:star', filters: [{ id: 'f', field: 'owner', op: 'contains', value: 'me' }], sorts: [{ field: 'due', dir: 'desc' }] })
		const copy = copyAs(view, 'board', FIELDS, ['Mine', 'Board'])
		expect(copy.id).not.toBe(view.id)
		expect(copy.name).toBe('Board 2')
		expect(copy.kind).toBe('board')
		expect(copy.icon).toBeUndefined()
		expect(copy.filters).toEqual(view.filters)
		expect(copy.sorts).toEqual(view.sorts)
		expect(copy.group?.field).toBe('status')
		// The view itself is as it was.
		expect(view.kind).toBe('table')
		expect(view.name).toBe('Mine')
		expect(view.layouts).toBeUndefined()
	})

	it('takes the layout’s own setup when the view has shown that layout', () => {
		const view = makeView(FIELDS, { name: 'Work' })
		switchLayout(view, FIELDS, 'gallery')
		setHidden(view, 'owner', true)
		switchLayout(view, FIELDS, 'table')
		const copy = copyAs(view, 'gallery', FIELDS, ['Work'])
		expect(copy.name).toBe('Gallery')
		expect(shown(copy)).not.toContain('owner')
		expect(shown(view)).toContain('owner')
	})
})
