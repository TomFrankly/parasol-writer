// A view's scope (ViewConfig.scope): rules the app sets that say what the view is about. Every row
// has to match them before the reader's filter is asked; they are never the reader's rules, so
// Clear, the Filter count, copying filters and the address leave them alone. A scope that lets no
// row in says "Nothing here yet", a new row takes its values, and its groups stay inside it.
import '@testing-library/jest-dom/vitest'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/svelte'
import { flushSync } from 'svelte'
import ViewHost from './ViewHost.svelte'
import { ViewModel } from './view-model.svelte'
import { MemorySource } from './sources/memory.svelte'
import { copyFilters, filterRules, makeView, runQuery, scopeFixes, scopeRules, scopeValues, syncFields, type Field, type FilterItem, type ViewConfig, type ViewKind } from './core'
import { applyViewQuery, viewQuery } from './core/view-query'
import { loadAll } from './load-all'

beforeAll(loadAll)
afterEach(cleanup)
vi.setConfig({ testTimeout: 20_000 })

const opt = (id: string, label: string) => ({ id, label, hue: 'gray' as const })
const FIELDS: Field[] = [
	{ id: 'task', name: 'Task', type: 'text', primary: true },
	{ id: 'project', name: 'Project', type: 'choice', options: [opt('web', 'Website'), opt('app', 'App'), opt('ops', 'Ops')] },
	{ id: 'status', name: 'Status', type: 'choice', options: [opt('todo', 'To do'), opt('done', 'Done')] },
	{ id: 'tags', name: 'Tags', type: 'multi', options: [opt('bug', 'Bug'), opt('idea', 'Idea')] },
	{ id: 'urgent', name: 'Urgent', type: 'checkbox' },
	{ id: 'hours', name: 'Hours', type: 'number' },
]
const ROWS = [
	{ id: 'a', values: { task: 'Home page', project: 'web', status: 'todo', hours: 3 } },
	{ id: 'b', values: { task: 'Pricing page', project: 'web', status: 'done', hours: 1 } },
	{ id: 'c', values: { task: 'Sign in', project: 'app', status: 'todo', hours: 5 } },
	{ id: 'd', values: { task: 'Backups', project: 'ops', status: 'done', hours: 2 } },
]
const src = () => new MemorySource(structuredClone(FIELDS), structuredClone(ROWS))
const WEB: FilterItem[] = [{ id: 's1', field: 'project', op: 'is', value: 'web' }]
/** Website or App. */
const EITHER: FilterItem[] = [{ id: 'sg', match: 'any', rules: [{ id: 's1', field: 'project', op: 'is', value: 'web' }, { id: 's2', field: 'project', op: 'is', value: 'app' }] }]
const view = (more: Partial<ViewConfig> = {}): ViewConfig => ({ ...makeView(FIELDS, { kind: 'table' }), ...more })
const stated = (more: Partial<ViewConfig> = {}) => {
	const v = $state(view(more))
	return v
}

describe('a view scope, in the query', () => {
	it('lets in only its rows, and says how many (inScope) only when there is one', () => {
		const s = src()
		expect(runQuery(s, view({ scope: WEB }))).toMatchObject({ rows: ['a', 'b'], inScope: 2, filteredOut: 0 })
		expect('inScope' in runQuery(s, view())).toBe(false)
		expect('inScope' in runQuery(s, view({ scope: [] }))).toBe(false)
		// A scope rule with no value, or on a field that's gone, isn't a scope.
		expect('inScope' in runQuery(s, view({ scope: [{ id: 's', field: 'project', op: 'is', value: null }] }))).toBe(false)
		expect(runQuery(s, view({ scope: [{ id: 's', field: 'gone', op: 'is', value: 'x' }] })).rows).toHaveLength(4)
	})

	it('always holds, whatever the reader\'s match: "any" is between the reader\'s rules only', () => {
		const s = src()
		const filters = [
			{ id: 'f1', field: 'status', op: 'is', value: 'done' },
			{ id: 'f2', field: 'task', op: 'contains', value: 'Sign' },
		]
		// Without the scope, "any" lets b, c and d through; the scope keeps it to the Website's.
		expect(runQuery(s, view({ filters, match: 'any' })).rows).toEqual(['b', 'c', 'd'])
		expect(runQuery(s, view({ filters, match: 'any', scope: WEB }))).toMatchObject({ rows: ['b'], inScope: 2, filteredOut: 1 })
	})

	it('can be an "any" group: this project or that one', () => {
		const s = src()
		expect(runQuery(s, view({ scope: EITHER }))).toMatchObject({ rows: ['a', 'b', 'c'], inScope: 3 })
		// Two items are both asked of every row.
		const both: FilterItem[] = [...EITHER, { id: 's3', field: 'status', op: 'is', value: 'todo' }]
		expect(runQuery(s, view({ scope: both })).rows).toEqual(['a', 'c'])
		expect(scopeRules(view({ scope: both })).map((r) => r.id)).toEqual(['s1', 's2', 's3'])
	})

	it('counts hidden rows inside it, not outside', () => {
		const s = src()
		expect(runQuery(s, view({ scope: WEB, hiddenRows: ['a', 'd'] }))).toMatchObject({ rows: ['b'], inScope: 2, hidden: 1 })
	})

	it('keeps a grouped view to the group it fixes, and a board to that column', () => {
		const s = src()
		const labels = (v: ViewConfig) => runQuery(s, v).groups!.map((g) => `${g.label} ${g.rows.length}`)
		const group = { field: 'project', collapsed: [] as string[] }
		expect(labels(view({ group }))).toEqual(['Website 2', 'App 1', 'Ops 1'])
		expect(labels(view({ group, scope: WEB }))).toEqual(['Website 2'])
		expect(labels(view({ group, scope: WEB, kind: 'board' as ViewKind }))).toEqual(['Website 2'])
		// A scope that doesn't fix the grouped property leaves its empty groups: Ops has none of the Website's rows.
		expect(labels(view({ group: { field: 'status', collapsed: [] }, scope: [{ id: 's', field: 'task', op: 'contains', value: 'Home' }] }))).toEqual(['To do 1', 'Done 0'])
		// "This or that" fixes nothing, so every group is offered.
		expect(labels(view({ group, scope: EITHER }))).toEqual(['Website 2', 'App 1', 'Ops 0'])
	})
})

describe('a view scope is not the reader\'s filter', () => {
	it('isn\'t among the view\'s rules, and copying filters leaves each view its own', () => {
		const from = view({ scope: WEB, filters: [{ id: 'f1', field: 'status', op: 'is', value: 'done' }] })
		expect(filterRules(from).map((r) => r.id)).toEqual(['f1'])
		const to = view({ scope: EITHER })
		copyFilters(to, from)
		expect(to.scope).toBe(EITHER)
		expect(filterRules(to)).toHaveLength(1)
	})

	it('stays out of the address, and an address never changes it', () => {
		const v = view({ scope: WEB })
		expect(viewQuery(v)).toBe('')
		v.filters = [{ id: 'f1', field: 'status', op: 'is', value: 'done' }]
		const q = viewQuery(v)
		expect(q).not.toContain('project')
		// Round trip into a view with another scope: the filter arrives, the scope is the view's own.
		const other = view({ scope: EITHER })
		applyViewQuery(other, q, FIELDS)
		expect(other.scope).toBe(EITHER)
		expect(filterRules(other)).toMatchObject([{ field: 'status', op: 'is', value: 'done' }])
		// An old link with no filter clears the reader's rules and nothing else.
		applyViewQuery(v, 'sort=task', FIELDS)
		expect(v.filters).toEqual([])
		expect(v.scope).toBe(WEB)
		expect(runQuery(src(), v).rows).toEqual(['a', 'b'])
		// A hand-typed filter can't widen the scope.
		applyViewQuery(v, `filter=${encodeURIComponent('[["project","is","ops"]]')}`, FIELDS)
		expect(runQuery(src(), v)).toMatchObject({ rows: [], inScope: 2 })
	})

	it('syncFields leaves it alone: it is the app\'s, and a rule on a missing field just doesn\'t apply', () => {
		const v = view({ scope: WEB })
		syncFields(v, FIELDS.filter((f) => f.id !== 'project'))
		expect(v.scope).toBe(WEB)
	})
})

describe('the values a scope fixes', () => {
	it('come from the rules every row must match on their own', () => {
		const scope: FilterItem[] = [
			{ id: '1', field: 'project', op: 'is', value: 'web' },
			{ id: '2', field: 'tags', op: 'is', value: 'bug' },
			{ id: '3', field: 'urgent', op: 'checked' },
			{ id: '4', match: 'all', rules: [{ id: '5', field: 'hours', op: '=', value: 2 }] },
			{ id: '6', field: 'task', op: 'contains', value: 'Fix' },
		]
		expect(scopeValues(view({ scope }), FIELDS)).toEqual([
			{ field: 'project', value: 'web' },
			{ field: 'tags', value: ['bug'] },
			{ field: 'urgent', value: true },
			{ field: 'hours', value: 2 },
			{ field: 'task', value: 'Fix' },
		])
	})

	it('not from an "any" group, a test that only bounds the value, an unset rule or a field that can\'t be written', () => {
		const scope: FilterItem[] = [
			...EITHER,
			{ id: '1', field: 'hours', op: '>', value: 2 },
			{ id: '2', field: 'status', op: 'is-not', value: 'done' },
			{ id: '3', field: 'urgent', op: 'unchecked' },
			{ id: '4', field: 'tags', op: 'is', value: null },
			{ id: '5', field: 'task', op: 'filled' },
		]
		expect(scopeValues(view({ scope }), FIELDS)).toEqual([])
		const locked = FIELDS.map((f) => (f.id === 'project' ? { ...f, readOnly: true } : f))
		expect(scopeValues(view({ scope: WEB }), locked)).toEqual([])
		expect(scopeFixes(view({ scope: WEB }), locked)).toEqual([{ field: 'project', value: 'web' }])
	})
})

describe('a new row in a scoped view', () => {
	it('takes the scope\'s values in one undo step, named as any new row is', () => {
		const s = src()
		const vm = new ViewModel(s, stated({ scope: [...WEB, { id: 's2', field: 'urgent', op: 'checked' }] }))
		const id = vm.addRow()!
		expect(s.cell(id, 'project').value).toBe('web')
		expect(s.cell(id, 'urgent').value).toBe(true)
		expect(vm.result.rows).toContain(id)
		expect(s.past.at(-1)?.label).toBe('New row')
		s.undo()
		expect(s.rows).toEqual(['a', 'b', 'c', 'd'])
	})

	it('also beside a row and in a group, with the group\'s value', () => {
		const s = src()
		const vm = new ViewModel(s, stated({ scope: WEB, group: { field: 'status', collapsed: [] } }))
		const beside = vm.insertBeside('a', 'below')!
		expect(s.cell(beside, 'project').value).toBe('web')
		expect(s.cell(beside, 'status').value).toBe('todo')
		const inGroup = vm.addRowIn('done')!
		expect(s.cell(inGroup, 'project').value).toBe('web')
		expect(s.cell(inGroup, 'status').value).toBe('done')
		s.undo()
		expect(s.rows).not.toContain(inGroup)
		expect(s.rows).toContain(beside)
	})

	it('a view with no scope adds a row as it always did', () => {
		const s = src()
		const vm = new ViewModel(s, stated())
		const id = vm.addRow()!
		expect(s.cell(id, 'project').value ?? null).toBeNull()
		expect(s.past.at(-1)?.label).toBe('Add row')
	})
})

describe('a scoped view on the page', () => {
	const chip = { label: 'In Website', tooltip: 'This view shows the Website project’s tasks' }

	it('shows the app\'s chip before the reader\'s rules; Clear takes the rules and leaves it', async () => {
		const v = stated({ scope: WEB, filters: [{ id: 'f1', field: 'status', op: 'is', value: 'done' }] })
		render(ViewHost, { source: src(), view: v, scopeChip: chip })
		await fireEvent.click(screen.getByTestId('panel-filter'))
		const bar = screen.getByTestId('filter-chips')
		const scope = within(bar).getByTestId('filter-chip-scope')
		// The tooltip's words are in the chip for a screen reader, which has no pointer to rest on it.
		expect(scope).toHaveTextContent(`In Website. ${chip.tooltip}`)
		expect(scope.compareDocumentPosition(within(bar).getByTestId('filter-chip')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
		// The reader's one rule is all the Filter button counts.
		expect(screen.getByTestId('panel-filter')).toHaveTextContent('1')
		await fireEvent.click(within(bar).getByTestId('filter-chips-clear'))
		flushSync()
		expect(v.filters).toEqual([])
		expect(v.scope).toEqual(WEB)
		// With no rules or sorts left the bar shuts; the scope stays.
		expect(screen.queryByTestId('filter-chips')).toBeNull()
	})

	it('draws no chip without a label from the app, or without a scope', () => {
		const { unmount } = render(ViewHost, { source: src(), view: stated({ scope: WEB }) })
		expect(screen.queryByTestId('filter-chips')).toBeNull()
		expect(screen.getAllByRole('row').length).toBeLessThan(7)
		unmount()
		render(ViewHost, { source: src(), view: stated(), scopeChip: chip })
		expect(screen.queryByTestId('filter-chips')).toBeNull()
	})

	it('the Filter panel lists only the reader\'s rules', async () => {
		render(ViewHost, { source: src(), view: stated({ scope: EITHER }), scopeChip: chip, filterBar: false })
		await fireEvent.click(screen.getByTestId('panel-filter'))
		const panel = await screen.findByTestId('filter-panel')
		expect(within(panel).queryByTestId('filter-rule')).toBeNull()
		expect(within(panel).queryByTestId('filter-group')).toBeNull()
		expect(panel).toHaveTextContent('No filters.')
	})

	it('with nothing in scope offers the first row in place, and that row lands in scope', async () => {
		const s = src()
		const v = stated({ scope: [{ id: 's', field: 'project', op: 'is', value: 'ops' }, { id: 't', field: 'status', op: 'is', value: 'todo' }] })
		render(ViewHost, { source: s, view: v })
		expect(screen.queryByTestId('no-matches')).toBeNull()
		await fireEvent.click(screen.getByTestId('new-row'))
		flushSync()
		const id = s.rows.at(-1)!
		expect(s.cell(id, 'project').value).toBe('ops')
		expect(s.cell(id, 'status').value).toBe('todo')
		expect(runQuery(s, v).rows).toEqual([id])
	})

	it('says "Nothing here yet." where rows can\'t be added, with no Clear to offer', () => {
		const s = src()
		s.can.addRow = false
		const v = stated({ scope: [{ id: 's', field: 'task', op: 'is', value: 'no such task' }], filters: [{ id: 'f1', field: 'status', op: 'is', value: 'done' }], search: 'zzz' })
		render(ViewHost, { source: s, view: v })
		const empty = screen.getByTestId('no-matches')
		expect(empty).toHaveTextContent('Nothing here yet.')
		expect(within(empty).queryByRole('button')).toBeNull()
	})

	it('a view its reader emptied inside a scope still names the filter and offers Clear filters', async () => {
		const v = stated({ scope: WEB, filters: [{ id: 'f1', field: 'task', op: 'contains', value: 'zzz' }] })
		render(ViewHost, { source: src(), view: v })
		const empty = screen.getByTestId('no-matches')
		expect(empty).toHaveTextContent('No rows match these filters.')
		await fireEvent.click(within(empty).getByText('Clear filters'))
		flushSync()
		expect(v.scope).toEqual(WEB)
		expect(screen.queryByTestId('no-matches')).toBeNull()
	})
})
