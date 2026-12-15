// Empty groups. Hide empty groups (GroupRule.hideEmpty) is a plain switch: off, `false` and unset
// alike, a view shows its empty groups until a filter or search narrows the rows (a board keeps its
// columns). GroupRule.keepEmpty is the separate setting that keeps them even then and offers an
// empty "No …" group; Hide empty groups wins over it.
import { describe, expect, it } from 'vitest'
import { MemorySource } from '../sources/memory.svelte'
import { makeView, runQuery, type Field, type FilterRule, type GroupRule, type ViewConfig, type ViewKind } from '.'

const opt = (id: string, label: string) => ({ id, label, hue: 'gray' as const })
const FIELDS: Field[] = [
	{ id: 'name', name: 'Name', type: 'text', primary: true },
	{ id: 'stage', name: 'Stage', type: 'choice', options: [opt('todo', 'To do'), opt('doing', 'Doing'), opt('done', 'Done')] },
	{ id: 'urgent', name: 'Urgent', type: 'checkbox' },
	{ id: 'owner', name: 'Owner', type: 'text' },
]
const ROWS = [
	{ id: 'a', values: { name: 'Alpha', stage: 'todo', urgent: true, owner: 'Ann' } },
	{ id: 'b', values: { name: 'Beta', stage: 'todo', urgent: true, owner: 'Ann' } },
	{ id: 'c', values: { name: 'Gamma', stage: 'done', urgent: true, owner: 'Bo' } },
]
const src = () => new MemorySource(structuredClone(FIELDS), structuredClone(ROWS))
const view = (kind: ViewKind, group: Partial<GroupRule>, more: Partial<ViewConfig> = {}): ViewConfig => ({ ...makeView(FIELDS, { kind }), group: { field: 'stage', collapsed: [], ...group }, ...more })
const labels = (v: ViewConfig) => runQuery(src(), v).groups!.map((g) => `${g.label} ${g.rows.length}`)
const GAMMA: FilterRule[] = [{ id: 'f', field: 'name', op: 'contains', value: 'Gamma' }]
const NONE: FilterRule[] = [{ id: 'f', field: 'name', op: 'contains', value: 'zzz' }]

describe('Hide empty groups (GroupRule.hideEmpty)', () => {
	it('reads `false` as unset, in every layout, filtered or not', () => {
		for (const kind of ['table', 'list', 'board', 'gallery'] as ViewKind[]) {
			for (const more of [{}, { filters: GAMMA }, { filters: NONE }, { search: 'beta' }] as Partial<ViewConfig>[]) {
				const unset = runQuery(src(), view(kind, {}, more))
				const off = runQuery(src(), view(kind, { hideEmpty: false }, more))
				expect(off, `${kind} ${JSON.stringify(more)}`).toEqual(unset)
			}
		}
	})

	it('shows empty groups until a filter or search narrows a table; a board keeps its columns; neither adds an empty "No …"', () => {
		expect(labels(view('table', { hideEmpty: false }))).toEqual(['To do 2', 'Doing 0', 'Done 1'])
		expect(labels(view('table', { hideEmpty: false }, { filters: GAMMA }))).toEqual(['Done 1'])
		expect(labels(view('table', { hideEmpty: false }, { search: 'gamma' }))).toEqual(['Done 1'])
		expect(labels(view('board', { hideEmpty: false }))).toEqual(['To do 2', 'Doing 0', 'Done 1'])
		expect(labels(view('board', { hideEmpty: false }, { filters: GAMMA }))).toEqual(['To do 0', 'Doing 0', 'Done 1'])
	})

	it('hides them when on', () => {
		expect(labels(view('table', { hideEmpty: true }))).toEqual(['To do 2', 'Done 1'])
		expect(labels(view('board', { hideEmpty: true }, { filters: GAMMA }))).toEqual(['Done 1'])
	})
})

describe('GroupRule.keepEmpty', () => {
	it('keeps the groups a filter or search emptied, and offers an empty "No …" group', () => {
		expect(labels(view('table', { keepEmpty: true }))).toEqual(['To do 2', 'Doing 0', 'Done 1', 'No Stage 0'])
		expect(labels(view('table', { keepEmpty: true }, { filters: GAMMA }))).toEqual(['To do 0', 'Doing 0', 'Done 1', 'No Stage 0'])
		expect(labels(view('list', { keepEmpty: true }, { search: 'zzz' }))).toEqual(['To do 0', 'Doing 0', 'Done 0', 'No Stage 0'])
		expect(labels(view('board', { keepEmpty: true }))).toEqual(['To do 2', 'Doing 0', 'Done 1', 'No Stage 0'])
	})

	it('puts the empty "No …" group where noValue says', () => {
		expect(labels(view('board', { keepEmpty: true, noValue: 'first' }))).toEqual(['No Stage 0', 'To do 2', 'Doing 0', 'Done 1'])
	})

	it('does nothing while Hide empty groups is on', () => {
		for (const more of [{}, { filters: GAMMA }] as Partial<ViewConfig>[]) {
			expect(runQuery(src(), view('table', { hideEmpty: true, keepEmpty: true }, more))).toEqual(runQuery(src(), view('table', { hideEmpty: true }, more)))
		}
	})

	it('offers no "No …" group where every row has a value (a checkbox), or where the scope fixes the value', () => {
		expect(labels(view('table', { field: 'urgent', keepEmpty: true }))).toEqual(['Checked 3', 'Not checked 0'])
		expect(labels(view('table', { keepEmpty: true }, { scope: [{ id: 's', field: 'stage', op: 'is', value: 'done' }] }))).toEqual(['Done 1'])
	})

	it('offers "No …" for a property with no set groups, too', () => {
		expect(labels(view('table', { field: 'owner', keepEmpty: true }))).toEqual(['Ann 2', 'Bo 1', 'No Owner 0'])
	})
})
