// A ref property's full group list (RefResolver.groupList): a view grouped by a ref offers every
// thing the resolver lists as a group, rows in it or not, under the view's own rule for empty
// groups and its scope. A resolver without it is unchanged.
import { afterEach, describe, expect, it } from 'vitest'
import { MemorySource } from '../sources/memory.svelte'
import { makeView, runQuery, setRefResolver, type Field, type GroupRule, type RefResolver, type ViewConfig, type ViewKind } from '.'

const NAMES: Record<string, string> = { 'p:1': 'Website', 'p:2': 'App', 'p:3': 'Ops', 'q:1': 'Elsewhere' }
const resolve: RefResolver['resolve'] = (id) => (NAMES[id] ? { name: NAMES[id], kind: id.slice(0, 1) } : null)
const groupList: RefResolver['groupList'] = (kinds) => Object.keys(NAMES).filter((id) => !kinds || kinds.includes(id.slice(0, 1)))
const FIELDS: Field[] = [
	{ id: 'name', name: 'Name', type: 'text', primary: true },
	{ id: 'project', name: 'Project', type: 'ref', refKinds: ['p'] },
]
const ROWS = [
	{ id: 'a', values: { name: 'Home page', project: 'p:1' } },
	{ id: 'b', values: { name: 'Walk the dog', project: null } },
]
const src = () => new MemorySource(structuredClone(FIELDS), structuredClone(ROWS))
const view = (kind: ViewKind, group: Partial<GroupRule> = {}, more: Partial<ViewConfig> = {}): ViewConfig => ({ ...makeView(FIELDS, { kind }), group: { field: 'project', collapsed: [], ...group }, ...more })
const labels = (v: ViewConfig) => runQuery(src(), v).groups!.map((g) => `${g.label} ${g.rows.length}`)

afterEach(() => setRefResolver(null))

describe('RefResolver.groupList', () => {
	it('changes nothing for a resolver without it, whatever else it lists', () => {
		const before = runQuery(src(), view('board'))
		// It lists its things for a picker (search); that adds no group.
		setRefResolver({ resolve, search: () => Object.keys(NAMES).map((id) => ({ id, name: NAMES[id], kind: 'p' })) })
		expect(labels(view('board'))).toEqual(['Website 1', 'No Project 1'])
		expect(runQuery(src(), view('board')).groups!.map((g) => g.key)).toEqual(before.groups!.map((g) => g.key))
	})

	it('offers every listed thing of the field\'s kinds as a group, sorted by name with the rest', () => {
		setRefResolver({ resolve, groupList })
		expect(labels(view('board'))).toEqual(['App 0', 'Ops 0', 'Website 1', 'No Project 1'])
		expect(labels(view('table'))).toEqual(['App 0', 'Ops 0', 'Website 1', 'No Project 1'])
		expect(labels(view('table', { noValue: 'first' }))).toEqual(['No Project 1', 'App 0', 'Ops 0', 'Website 1'])
	})

	it('follows the view\'s rule for empty groups', () => {
		setRefResolver({ resolve, groupList })
		const filters = [{ id: 'f', field: 'name', op: 'contains', value: 'Home' }]
		expect(labels(view('table', { hideEmpty: true }))).toEqual(['Website 1', 'No Project 1'])
		// A filtered table drops the groups it emptied; a board keeps its columns; keepEmpty keeps them.
		expect(labels(view('table', {}, { filters }))).toEqual(['Website 1'])
		expect(labels(view('board', {}, { filters }))).toEqual(['App 0', 'Ops 0', 'Website 1'])
		expect(labels(view('table', { keepEmpty: true }, { filters }))).toEqual(['App 0', 'Ops 0', 'Website 1', 'No Project 0'])
	})

	it('keeps to the group a scope fixes, and offers them all under a scope on another property', () => {
		setRefResolver({ resolve, groupList })
		// Scoped to one project with no rows yet ("this page"): its group alone, empty.
		expect(labels(view('board', {}, { scope: [{ id: 's', field: 'project', op: 'is', value: 'p:3' }] }))).toEqual(['Ops 0'])
		expect(labels(view('board', { keepEmpty: true }, { scope: [{ id: 's', field: 'project', op: 'is', value: 'p:3' }] }))).toEqual(['Ops 0'])
		expect(labels(view('board', {}, { scope: [{ id: 's', field: 'project', op: 'is', value: 'p:1' }] }))).toEqual(['Website 1'])
		expect(labels(view('board', {}, { scope: [{ id: 's', field: 'name', op: 'contains', value: 'Home' }] }))).toEqual(['App 0', 'Ops 0', 'Website 1'])
	})
})
