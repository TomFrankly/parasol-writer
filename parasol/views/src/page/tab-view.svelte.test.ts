// A relation tab's view on a page (tab-view.svelte.ts): built from the layout's settings on the
// page (its This Page filter), the relation back to the page hidden at first, changes saved for every page, echoes
// of its own saves ignored, and nothing saved before the related database's properties are in.
import { describe, expect, it, vi } from 'vitest'
import { flushSync } from 'svelte'
import type { Field } from '../core/model'
import { TabView } from './tab-view.svelte'
import { THIS_PAGE } from '../core/view'
import type { PageTab } from './layout'

const rel: Field = { id: 'tasks', name: 'Tasks', type: 'ref', many: true, reverse: { db: 'tasks', id: 'project' } } as Field
const TASKS: Field[] = [
	{ id: 'title', name: 'Title', type: 'text', primary: true } as Field,
	{ id: 'project', name: 'Project', type: 'ref', reverse: { db: 'projects', id: 'tasks' } } as Field,
	{ id: 'status', name: 'Status', type: 'text' } as Field,
]

function make(o: { view?: Record<string, unknown>; fields?: Field[] } = {}) {
	let tab = $state<PageTab>({ id: 'tasks', kind: 'relation', field: 'tasks', view: o.view })
	let fields = $state(o.fields ?? TASKS)
	let self = $state('project:p1')
	const save = vi.fn((view: Record<string, unknown>) => (tab = { ...tab, view }))
	let tv!: TabView
	const stop = $effect.root(() => {
		tv = new TabView({ tab: () => tab, field: () => rel, self: () => self, fields: () => fields, save, saveAfter: 0 })
	})
	flushSync()
	return {
		tv,
		save,
		setFields: (f: Field[]) => ((fields = f), flushSync()),
		setSelf: (s: string) => ((self = s), flushSync()),
		setTab: (t: PageTab) => ((tab = t), flushSync()),
		stop: () => (tv.destroy(), stop()),
	}
}
const wait = () => new Promise((r) => setTimeout(r, 10))

describe('TabView', () => {
	it('starts as a table of the related rows, the relation back hidden, filtered to This Page', () => {
		const t = make()
		expect(t.tv.view.kind).toBe('table')
		expect(t.tv.view.fields.find((f) => f.id === 'project')?.hidden).toBe(true)
		expect(t.tv.view.filters).toEqual([{ id: 'this-page', field: 'project', op: 'is', value: THIS_PAGE }])
		expect(t.tv.view.scope).toBeUndefined()
		expect(t.tv.view.page).toBe('project:p1')
		t.setSelf('project:p2')
		expect(t.tv.view.page).toBe('project:p2')
		t.stop()
	})

	it('reads a tab kept before This Page with its rule, and keeps it with the next save', async () => {
		const t = make({ view: { kind: 'list', filters: [], match: 'all' } })
		expect(t.tv.view.kind).toBe('list')
		expect(t.tv.view.filters).toEqual([{ id: 'this-page', field: 'project', op: 'is', value: THIS_PAGE }])
		// Nothing is sent for reading it so.
		await wait()
		expect(t.save).not.toHaveBeenCalled()
		t.tv.view.kind = 'board'
		flushSync()
		await wait()
		const sent = t.save.mock.calls[0][0]
		expect(sent.pageFilter).toBe(true)
		expect(sent.filters).toEqual([{ id: 'this-page', field: 'project', op: 'is', value: THIS_PAGE }])
		// The reader takes the rule away: it stays away.
		t.tv.view.filters = []
		flushSync()
		await wait()
		expect(t.save.mock.calls.at(-1)![0].filters).toEqual([])
		t.setTab({ id: 'tasks', kind: 'relation', field: 'tasks', view: t.save.mock.calls.at(-1)![0] })
		expect(t.tv.view.filters).toEqual([])
		t.stop()
	})

	it('saves a change for every page, without the page or the search', async () => {
		const t = make()
		t.tv.view.kind = 'board'
		t.tv.view.search = 'x'
		flushSync()
		await wait()
		expect(t.save).toHaveBeenCalledTimes(1)
		const sent = t.save.mock.calls[0][0]
		expect(sent.kind).toBe('board')
		expect(sent).not.toHaveProperty('scope')
		expect(sent).not.toHaveProperty('page')
		expect(sent).not.toHaveProperty('search')
		// Its own save coming back changes nothing here: the search stays.
		flushSync()
		expect(t.tv.view.search).toBe('x')
		t.stop()
	})

	it('takes a change made elsewhere', () => {
		const t = make()
		t.setTab({ id: 'tasks', kind: 'relation', field: 'tasks', view: { ...t.tv.view, kind: 'list', scope: undefined } })
		expect(t.tv.view.kind).toBe('list')
		t.stop()
	})

	it('saves nothing before the related properties are in, and hides the relation back once they are', async () => {
		const t = make({ fields: [] })
		t.tv.view.fields = [{ id: 'project' }]
		flushSync()
		await wait()
		expect(t.save).not.toHaveBeenCalled()
		t.setFields(TASKS)
		expect(t.tv.view.fields.find((f) => f.id === 'project')?.hidden).toBe(true)
		t.stop()
	})
})
