// This Page (core/view THIS_PAGE, Notion's "This page"): a relation rule's value that stands for the
// page the view sits on (ViewConfig.page). The views put the page in its place when they ask for
// rows, in memory (runQuery) and from a server (pageQueryOf); on a view with no page the rule
// matches nothing. A new row takes the page, and the filter editor offers it only on a page.
import { describe, expect, it } from 'vitest'
import { MemorySource } from '../sources/memory.svelte'
import { filterValues, hasThisPage, makeView, newRowValues, THIS_PAGE, viewForPage, withThisPage, type FilterItem, type ViewConfig } from './view'
import { runQuery } from './query'
import { pageQueryOf } from './paged'
import type { Field } from './model'
import { pickedLabel, refRows } from '../toolbar/pick-values'
import { ruleSummary } from '../toolbar/rule-summary'
import { typeOf } from './types'

const FIELDS: Field[] = [
	{ id: 'name', name: 'Name', type: 'text', primary: true },
	{ id: 'project', name: 'Project', type: 'ref', refKinds: ['project'], reverse: { db: 'projects', id: 'tasks' } } as Field,
	{ id: 'status', name: 'Status', type: 'text' },
]
const ROWS = [
	{ id: 't1', values: { name: 'Plan', project: 'project:a', status: 'open' } },
	{ id: 't2', values: { name: 'Build', project: 'project:a', status: 'done' } },
	{ id: 't3', values: { name: 'Ship', project: 'project:b', status: 'open' } },
	{ id: 't4', values: { name: 'Loose', project: null, status: 'open' } },
]
const src = () => new MemorySource(structuredClone(FIELDS), structuredClone(ROWS))
const RULE = { id: 'this-page', field: 'project', op: 'is', value: THIS_PAGE }
const view = (more: Partial<ViewConfig> = {}): ViewConfig => ({ ...makeView(FIELDS, { kind: 'table' }), filters: [RULE], ...more })

describe('This Page', () => {
	it('is the page the view sits on when the rows are asked for', () => {
		const s = src()
		expect(runQuery(s, view({ page: 'project:a' })).rows).toEqual(['t1', 't2'])
		expect(runQuery(s, view({ page: 'project:b' })).rows).toEqual(['t3'])
		// The view itself keeps the symbol: one view serves every page.
		const v = view({ page: 'project:a' })
		expect(viewForPage(v).filters).toEqual([{ ...RULE, value: 'project:a' }])
		expect(v.filters).toEqual([RULE])
		// Inside a group, among other picks, and in "does not contain".
		expect(runQuery(s, view({ page: 'project:a', filters: [{ id: 'g', match: 'all', rules: [RULE, { id: 's', field: 'status', op: 'is', value: 'open' }] }] })).rows).toEqual(['t1'])
		expect(runQuery(s, view({ page: 'project:a', filters: [{ ...RULE, value: [THIS_PAGE, 'project:b'] }] })).rows).toEqual(['t1', 't2', 't3'])
		expect(runQuery(s, view({ page: 'project:a', filters: [{ ...RULE, op: 'is-not' }] })).rows).toEqual(['t3', 't4'])
	})

	it('matches nothing on a view with no page', () => {
		const s = src()
		expect(runQuery(s, view()).rows).toEqual([])
		expect(withThisPage([RULE] as FilterItem[], undefined)).toEqual([RULE])
		expect(hasThisPage(THIS_PAGE)).toBe(true)
		expect(hasThisPage(['project:a', THIS_PAGE])).toBe(true)
		expect(hasThisPage('project:a')).toBe(false)
	})

	it('a page with none of its rows yet is "Nothing here yet", not filtered away', () => {
		const s = src()
		expect(runQuery(s, view({ page: 'project:c' }))).toMatchObject({ rows: [], inScope: 0 })
		// With the reader's other rules emptying it, it's those that did.
		expect(runQuery(s, view({ page: 'project:b', filters: [RULE, { id: 's', field: 'status', op: 'is', value: 'done' }] }))).toMatchObject({ rows: [], inScope: 1 })
		expect('inScope' in runQuery(s, view({ filters: [] }))).toBe(false)
	})

	it('is the page in what a server is asked for', () => {
		const q = pageQueryOf(view({ page: 'project:a' }), FIELDS)
		expect(q.filters).toEqual([{ id: 'r0', field: 'project', op: 'is', value: 'project:a' }])
		// No page: sent as it is, which no row holds.
		expect(pageQueryOf(view(), FIELDS).filters).toEqual([{ id: 'r0', field: 'project', op: 'is', value: THIS_PAGE }])
	})

	it('a new row takes the page, as it takes the values the filter fixes', () => {
		expect(newRowValues(view({ page: 'project:a' }), FIELDS)).toEqual([{ field: 'project', value: 'project:a' }])
		const many = FIELDS.map((f) => (f.id === 'project' ? { ...f, many: true } : f))
		expect(newRowValues(view({ page: 'project:a' }), many)).toEqual([{ field: 'project', value: ['project:a'] }])
		// No page to stand for: nothing (never the symbol itself).
		expect(newRowValues(view(), FIELDS)).toEqual([])
		// An "any" filter of several rules names no one value.
		expect(filterValues(view({ page: 'project:a', match: 'any', filters: [RULE, { id: 's', field: 'status', op: 'is', value: 'x' }] }), FIELDS)).toEqual([])
		// A field that can't be written isn't given one.
		expect(newRowValues(view({ page: 'project:a' }), FIELDS.map((f) => (f.id === 'project' ? { ...f, readOnly: true } : f)))).toEqual([])
	})

	it('is offered first in the value picker only on a page, and reads as This Page', () => {
		const f = FIELDS[1]
		expect(refRows(f, [], 'project:a')?.[0]).toEqual({ id: THIS_PAGE, label: 'This Page' })
		// No resolver lists things here: without a page there's nothing to pick from.
		expect(refRows(f, [])).toBeUndefined()
		// Held where there's no page, it still shows, so it can be unpicked.
		expect(refRows(f, [THIS_PAGE], undefined)).toEqual([{ id: THIS_PAGE, label: 'This Page', note: 'No page here' }])
		expect(pickedLabel(f, THIS_PAGE)).toBe('This Page')
		const ops = typeOf(f).ops
		expect(ruleSummary(f, ops, ops[0], THIS_PAGE)).toBe('Project: This Page')
	})
})
