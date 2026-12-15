import { describe, expect, it } from 'vitest'
import type { Field } from '../core/model'
import { addGroup, addTab, dropProperty, hiddenFields, hiddenTabs, hideField, moveTabBefore, placeOf, withoutMissing, canBeTab, currentTab, editTab, hasTabs, isOriginal, keptLayout, listedFields, moveField, moveGroup, moveTab, originalLayout, propertiesAt, pageRelation, tabViewSettings, thisPageRule, removeGroup, removeTab, renameGroup, setDefaultTab, setPropertiesAt, shownGroups, shownTabs, splitOut, tabCandidates, MAX_GROUP_FIELDS } from './layout'

const tasks: Field = { id: 'tasks', name: 'Tasks', type: 'ref', reverse: { db: 'tasks', id: 'project', name: 'Project' } }
const docs: Field = { id: 'docs', name: 'Docs', type: 'ref', reverse: { db: 'docs', id: 'project', name: 'Project' } }
const owner: Field = { id: 'owner', name: 'Owner', type: 'ref' }
const note: Field = { id: 'note', name: 'Note', type: 'text' }
const fields = [tasks, docs, owner, note]

describe('page layout', () => {
	it('a database without a layout shows only the Content tab', () => {
		const tabs = shownTabs(null, fields)
		expect(tabs.map((t) => t.id)).toEqual(['content'])
		expect(hasTabs(tabs)).toBe(false)
		expect(isOriginal(null)).toBe(true)
		expect(keptLayout(originalLayout())).toBeNull()
	})

	it('only two-way relations can be tabs', () => {
		expect(canBeTab(tasks)).toBe(true)
		expect(canBeTab(owner)).toBe(false)
		expect(canBeTab(note)).toBe(false)
		expect(tabCandidates(originalLayout(), fields).map((f) => f.id)).toEqual(['tasks', 'docs'])
	})

	it('adds, renames, hides, moves and removes tabs', () => {
		let { layout, id } = addTab(originalLayout(), tasks, { kind: 'table' })
		expect(id).toBe('tasks')
		expect(layout.tabs[1]).toEqual({ id: 'tasks', kind: 'relation', field: 'tasks', view: { kind: 'table' } })
		expect(tabCandidates(layout, fields).map((f) => f.id)).toEqual(['docs'])
		layout = addTab(layout, docs).layout
		expect(shownTabs(layout, fields).map((t) => t.name)).toEqual(['Content', 'Tasks', 'Docs'])

		layout = editTab(layout, 'tasks', { name: 'To do', icon: 'lucide:check' })
		expect(shownTabs(layout, fields)[1]).toMatchObject({ name: 'To do', icon: 'lucide:check' })
		layout = editTab(layout, 'tasks', { name: '' })
		expect(layout.tabs[1].name).toBeUndefined()

		layout = moveTab(layout, 'docs', 0)
		expect(layout.tabs.map((t) => t.id)).toEqual(['docs', 'content', 'tasks'])

		layout = editTab(layout, 'docs', { hidden: true })
		expect(shownTabs(layout, fields).map((t) => t.id)).toEqual(['content', 'tasks'])
		layout = editTab(layout, 'docs', { hidden: false })
		expect(layout.tabs[0].hidden).toBeUndefined()

		layout = setDefaultTab(layout, 'tasks')
		expect(layout.default).toBe('tasks')
		layout = removeTab(layout, 'tasks')
		expect(layout.default).toBeUndefined()
		expect(layout.tabs.map((t) => t.id)).toEqual(['docs', 'content'])
		expect(removeTab(layout, 'content')).toBe(layout)
	})

	it('gives a second tab on the same id a fresh one', () => {
		const a = addTab(originalLayout(), tasks).layout
		expect(addTab(a, tasks).id).toBe('tasks-2')
	})

	it('hides a tab whose relation is gone, one-way, or not readable', () => {
		const layout = addTab(addTab(originalLayout(), tasks).layout, docs).layout
		expect(shownTabs(layout, [docs]).map((t) => t.id)).toEqual(['content', 'docs'])
		expect(shownTabs(layout, [{ ...tasks, reverse: undefined }, docs]).map((t) => t.id)).toEqual(['content', 'docs'])
		expect(shownTabs(layout, fields, { canOpen: (f) => f.id !== 'tasks' }).map((t) => t.id)).toEqual(['content', 'docs'])
	})

	it('always keeps the Content tab', () => {
		const layout = editTab(addTab(originalLayout(), tasks).layout, 'content', { hidden: true })
		expect(shownTabs(layout, fields).map((t) => t.id)).toEqual(['content', 'tasks'])
	})

	it('opens on the picked tab, else the default, else the first', () => {
		const layout = setDefaultTab(addTab(addTab(originalLayout(), tasks).layout, docs).layout, 'docs')
		const tabs = shownTabs(layout, fields)
		expect(currentTab(tabs, 'tasks', layout)).toBe('tasks')
		expect(currentTab(tabs, 'gone', layout)).toBe('docs')
		expect(currentTab(tabs, null, { tabs: layout.tabs })).toBe('content')
		expect(setDefaultTab(layout, 'content').default).toBeUndefined()
	})

	it("picks the relation back to the page for a tab's This Page filter", () => {
		const project = { id: 'project', name: 'Project', type: 'ref', refKinds: ['projects'] } as Field
		const other = { id: 'parent', name: 'Parent project', type: 'ref', refKinds: ['projects'] } as Field
		// The tab relation's other end, whatever else points at the page's database.
		expect(pageRelation(tasks)).toBe('project')
		expect(pageRelation(tasks, [other, project])).toBe('project')
		// Its other end gone: the first relation to the page's kind; none, no filter.
		const lost = { ...tasks, reverse: { db: 'tasks', id: 'gone' } } as Field
		expect(pageRelation(lost, [other, project], 'projects')).toBe('parent')
		expect(pageRelation(lost, [other, project], 'people')).toBeNull()
		expect(pageRelation(owner, [])).toBeNull()
		expect(thisPageRule('project')).toEqual({ id: 'this-page', field: 'project', op: 'is', value: '@this-page' })
	})

	it('reads a tab kept before This Page with the rule it stood for, once', () => {
		const old = { kind: 'table', filters: [{ id: 'f1', field: 'status', op: 'is', value: 'done' }], match: 'all' }
		const now = tabViewSettings(old, tasks)!
		expect(now.pageFilter).toBe(true)
		expect(now.filters).toEqual([thisPageRule('project'), old.filters[0]])
		// Marked: as it is, so a rule the reader took away stays away.
		const taken = { ...now, filters: [] as unknown[] }
		expect(tabViewSettings(taken, tasks)).toBe(taken)
		// An "any" filter of several rules keeps meaning what it did, after the rule.
		const any = tabViewSettings({ filters: [old.filters[0], { id: 'f2', field: 'status', op: 'is', value: 'open' }], match: 'any' }, tasks)!
		expect(any.match).toBe('all')
		expect(any.filters).toEqual([thisPageRule('project'), { id: 'this-page-view', match: 'any', rules: [old.filters[0], { id: 'f2', field: 'status', op: 'is', value: 'open' }] }])
		expect(tabViewSettings(undefined, tasks)).toBeUndefined()
	})

	it('puts the properties list at the top of the page or in the right pane', () => {
		expect(propertiesAt(null)).toBe('page')
		const panel = setPropertiesAt(originalLayout(), 'panel')
		expect(propertiesAt(panel)).toBe('panel')
		expect(isOriginal(panel)).toBe(false)
		expect(setPropertiesAt(panel, 'page')).toEqual(originalLayout())
	})

	it('groups properties in rows, out of the properties list', () => {
		let { layout, id } = addGroup(originalLayout(), { name: ' Top ' })
		expect(layout.groups).toEqual([{ id: 'g1', kind: 'row', name: 'Top', fields: [] }])
		expect(shownGroups(layout, fields)).toEqual([])
		layout = moveField(layout, 'note', id)
		layout = moveField(layout, 'owner', id, 0)
		expect(layout.groups![0].fields).toEqual(['owner', 'note'])
		expect(shownGroups(layout, fields).map((g) => g.fields.map((f) => f.id))).toEqual([['owner', 'note']])
		expect(listedFields(layout, fields).map((f) => f.id)).toEqual(['tasks', 'docs'])
		// Reordered within the row, then moved to another row.
		layout = moveField(layout, 'owner', id, 1)
		expect(layout.groups![0].fields).toEqual(['note', 'owner'])
		const second = addGroup(layout)
		layout = moveField(second.layout, 'note', second.id)
		expect(layout.groups!.map((g) => g.fields)).toEqual([['owner'], ['note']])
		layout = moveGroup(layout, second.id, 0)
		expect(layout.groups!.map((g) => g.id)).toEqual(['g2', 'g1'])
		// Back to the list, and a group deleted gives its properties back.
		layout = moveField(layout, 'note', null)
		expect(layout.groups!.map((g) => g.fields)).toEqual([[], ['owner']])
		layout = removeGroup(layout, 'g1')
		expect(listedFields(layout, fields).map((f) => f.id)).toEqual(fields.map((f) => f.id))
		layout = renameGroup(renameGroup(layout, 'g2', 'Dates'), 'g2', '')
		expect(layout.groups![0].name).toBeUndefined()
		expect(keptLayout(removeGroup(layout, 'g2'))).toBeNull()
	})

	it('splits a property out into a module of its own', () => {
		let layout = addGroup(originalLayout(), { fields: ['note', 'owner'] }).layout
		const split = splitOut(layout, 'note')
		layout = split.layout
		expect(layout.groups).toEqual([
			{ id: 'g1', kind: 'row', fields: ['owner'] },
			{ id: 'g2', kind: 'module', fields: ['note'] },
		])
		// A module holds one property: another moved in takes its place.
		layout = moveField(layout, 'owner', split.id)
		expect(layout.groups).toEqual([
			{ id: 'g1', kind: 'row', fields: [] },
			{ id: 'g2', kind: 'module', fields: ['owner'] },
		])
		// Moved out, the module goes.
		layout = moveField(layout, 'owner', 'g1')
		expect(layout.groups).toEqual([{ id: 'g1', kind: 'row', fields: ['owner'] }])
	})

	it('keeps a row to its most properties', () => {
		const many = Array.from({ length: MAX_GROUP_FIELDS }, (_, i) => `f${i}`)
		const { layout, id } = addGroup(originalLayout(), { fields: many })
		expect(moveField(layout, 'one-more', id)).toBe(layout)
	})
})

describe('editing a page layout in place', () => {
	it('hides a property from pages, out of its group, and shows it again in the list', () => {
		let { layout, id } = addGroup(originalLayout(), { fields: ['note', 'owner'] })
		layout = hideField(layout, 'note')
		expect(layout.hidden).toEqual(['note'])
		expect(layout.groups?.[0].fields).toEqual(['owner'])
		expect(placeOf(layout, 'note')).toBe('hidden')
		expect(listedFields(layout, fields).map((f) => f.id)).toEqual(['tasks', 'docs'])
		expect(hiddenFields(layout, fields).map((f) => f.id)).toEqual(['note'])
		expect(isOriginal(hideField(originalLayout(), 'note'))).toBe(false)
		expect(hideField(layout, 'note')).toBe(layout)

		layout = hideField(layout, 'note', false)
		expect(layout.hidden).toBeUndefined()
		expect(placeOf(layout, 'note')).toBe('list')
		expect(placeOf(layout, 'owner')).toBe(id)
	})

	it('a hidden property put in a group shows again', () => {
		let { layout, id } = addGroup(hideField(originalLayout(), 'note'))
		layout = moveField(layout, 'note', id)
		expect(layout.hidden).toBeUndefined()
		expect(shownGroups(layout, fields)[0].fields.map((f) => f.id)).toEqual(['note'])
	})

	it('a hidden property in an old group is left out of it on pages', () => {
		const layout = { ...addGroup(originalLayout(), { fields: ['note', 'owner'] }).layout, hidden: ['note'] }
		expect(shownGroups(layout, fields)[0].fields.map((f) => f.id)).toEqual(['owner'])
	})

	it('drops a property into a group, a new group, a section, the list or the hidden ones', () => {
		let { layout, id } = addGroup(originalLayout(), { fields: ['owner', 'tasks'] })
		layout = dropProperty(layout, 'note', { to: 'group', group: id, index: 1 })
		expect(layout.groups?.[0].fields).toEqual(['owner', 'note', 'tasks'])
		layout = dropProperty(layout, 'note', { to: 'group', group: id, index: 0 })
		expect(layout.groups?.[0].fields).toEqual(['note', 'owner', 'tasks'])

		layout = dropProperty(layout, 'tasks', { to: 'new-group' })
		expect(layout.groups?.map((g) => [g.kind, g.fields])).toEqual([['row', ['note', 'owner']], ['row', ['tasks']]])
		layout = dropProperty(layout, 'owner', { to: 'section' })
		expect(layout.groups?.[2]).toMatchObject({ kind: 'module', fields: ['owner'] })
		layout = dropProperty(layout, 'owner', { to: 'list' })
		expect(layout.groups?.length).toBe(2)
		expect(placeOf(layout, 'owner')).toBe('list')
		layout = dropProperty(layout, 'note', { to: 'hidden' })
		expect(placeOf(layout, 'note')).toBe('hidden')
		expect(layout.groups?.[0].fields).toEqual([])
	})

	it('drops what was deleted since from groups and hidden properties', () => {
		let layout = addGroup(originalLayout(), { fields: ['note', 'gone'] }).layout
		layout = splitOut(layout, 'gone2').layout
		layout = { ...layout, hidden: ['gone3', 'owner'] }
		const out = withoutMissing(layout, fields)
		expect(out.groups).toEqual([{ id: 'g1', kind: 'row', fields: ['note'] }])
		expect(out.hidden).toEqual(['owner'])
		expect(withoutMissing({ ...layout, hidden: ['gone3'] }, fields).hidden).toBeUndefined()
	})

	it('moves a tab before another, or to the end', () => {
		let layout = addTab(addTab(originalLayout(), tasks).layout, docs).layout
		layout = moveTabBefore(layout, 'docs', 'content')
		expect(layout.tabs.map((t) => t.id)).toEqual(['docs', 'content', 'tasks'])
		layout = moveTabBefore(layout, 'docs', null)
		expect(layout.tabs.map((t) => t.id)).toEqual(['content', 'tasks', 'docs'])
		expect(moveTabBefore(layout, 'nope', null)).toBe(layout)
	})

	it('reads a tab hidden by an older layout as hidden, and lists it to show again', () => {
		const layout = editTab(addTab(originalLayout(), tasks).layout, 'tasks', { hidden: true })
		expect(shownTabs(layout, fields).map((t) => t.id)).toEqual(['content'])
		expect(hiddenTabs(layout).map((t) => t.id)).toEqual(['tasks'])
		expect(hiddenTabs(editTab(layout, 'tasks', { hidden: false }))).toEqual([])
	})
})
