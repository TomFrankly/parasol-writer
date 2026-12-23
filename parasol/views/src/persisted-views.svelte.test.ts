// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { flushSync } from 'svelte'
import { persistedViews } from './persisted-views.svelte'
import { switchLayout } from './toolbar/board-group'
import { makeView, type ViewConfig } from './core/view'
import type { Field } from './core/model'

const fields: Field[] = [
	{ id: 'name', name: 'Name', type: 'text', primary: true },
	{ id: 'type', name: 'Type', type: 'choice', options: [{ id: 'fire', label: 'Fire', hue: 'red' }] },
	{ id: 'caught', name: 'Caught', type: 'checkbox' },
]
const starters = () => [makeView(fields, { name: 'All' }), makeView(fields, { name: 'Caught', filters: [{ id: 'f1', field: 'caught', op: 'checked' }] })]

describe('persistedViews', () => {
	it('starts from the starters, then keeps added, edited and removed views across visits', () => {
		localStorage.clear()
		const a = persistedViews('t:views', () => fields, starters)
		expect(a.all.map((v) => v.name)).toEqual(['All', 'Caught'])
		expect(a.view.name).toBe('All')
		a.add!('board')
		expect(a.view.name).toBe('Board')
		expect(a.view.group).toBeTruthy()
		a.view.name = 'By type'
		a.duplicate!(a.all[1])
		a.remove!(a.all[0])
		flushSync()
		const b = persistedViews('t:views', () => fields, starters)
		expect(b.all.map((v) => v.name)).toEqual(['Caught', 'By type', 'Caught copy'])
		expect(b.view.name).toBe('Caught copy')
		expect(b.all[0].filters).toEqual([{ id: 'f1', field: 'caught', op: 'checked' }])
		b.reset()
		expect(b.all.map((v) => v.name)).toEqual(['All', 'Caught'])
		expect(b.current).toBe(b.all[0].id)
	})

	// A typed search is what one person looks for now, never part of the view (Notion, Sheets).
	it('never keeps a typed search, and a view kept with one opens without it', () => {
		localStorage.clear()
		const a = persistedViews('t:search', () => fields, starters)
		a.view.search = 'zz-test'
		a.view.name = 'Everything'
		flushSync()
		expect(a.view.search).toBe('zz-test')
		expect(a.saved[0].search).toBe('')
		const b = persistedViews('t:search', () => fields, starters)
		expect(b.view.name).toBe('Everything')
		expect(b.view.search).toBe('')
	})

	it('without drafts, offers no Save or Reset', () => {
		localStorage.clear()
		const a = persistedViews('t:plain', () => fields, starters)
		expect(a.changed).toBeUndefined()
		expect(a.save).toBeUndefined()
	})
})

describe('persistedViews with drafts', () => {
	const open = (key = 't:drafts') => persistedViews(key, () => fields, starters, { drafts: true })

	it('keeps filter and sort changes unsaved until Save, and Reset takes them back', () => {
		localStorage.clear()
		const a = open()
		const v = a.view
		expect(a.changed!(v)).toBe(false)
		v.sorts = [{ field: 'name', dir: 'desc' }]
		v.filters = [{ id: 'f2', field: 'type', op: 'is', value: 'fire' }]
		expect(a.changed!(v)).toBe(true)
		expect(a.saved[0].sorts).toEqual([])
		a.revert!(v)
		expect(v.sorts).toEqual([])
		expect(v.filters).toEqual([])
		expect(a.changed!(v)).toBe(false)
		v.sorts = [{ field: 'name', dir: 'desc' }]
		a.save!(v)
		expect(a.changed!(v)).toBe(false)
		expect(a.saved[0].sorts).toEqual([{ field: 'name', dir: 'desc' }])
	})

	it('keeps other edits at once, and unsaved changes across visits', () => {
		localStorage.clear()
		const a = open()
		a.view.name = 'Everything'
		a.view.filters = [{ id: 'f2', field: 'type', op: 'is', value: 'fire' }]
		flushSync()
		const b = open()
		expect(b.saved[0].name).toBe('Everything')
		expect(b.saved[0].filters).toEqual([])
		expect(b.changed!(b.view)).toBe(true)
	})

	it('a layout change waits too; the name stays, and Reset brings the layout back with its own properties', () => {
		localStorage.clear()
		const a = open()
		a.add!('gallery')
		const shown = a.view.fields.map((f) => !!f.hidden)
		switchLayout(a.view, fields, 'board')
		a.view.fields[1].hidden = !a.view.fields[1].hidden
		expect(a.changed!(a.view)).toBe(true)
		expect(a.view.name).toBe('Gallery')
		expect(a.saved.at(-1)!.kind).toBe('gallery')
		expect(a.saved.at(-1)!.fields.map((f) => !!f.hidden)).toEqual(shown)
		a.revert!(a.view)
		expect(a.view.kind).toBe('gallery')
		expect(a.view.name).toBe('Gallery')
		expect(a.view.fields.map((f) => !!f.hidden)).toEqual(shown)
		expect(a.changed!(a.view)).toBe(false)
	})

	it('Duplicate as puts a copy in another layout after the view, named after it, with the same filters', () => {
		localStorage.clear()
		const a = open()
		const all = a.view
		all.filters = [{ id: 'f2', field: 'type', op: 'is', value: 'fire' }]
		a.save!(all)
		a.duplicateAs!(all, 'gallery')
		expect(a.all.map((v) => v.name)).toEqual(['All', 'Gallery', 'Caught'])
		expect(a.view.kind).toBe('gallery')
		expect(a.view.filters).toEqual(all.filters)
		expect(a.changed!(a.view)).toBe(false)
		a.duplicateAs!(all, 'gallery')
		expect(a.view.name).toBe('Gallery 2')
	})

	it('Save as new view puts the changes in a copy after the view and resets the view', () => {
		localStorage.clear()
		const a = open()
		const all = a.view
		all.filters = [{ id: 'f2', field: 'type', op: 'is', value: 'fire' }]
		a.saveAsNew!(all)
		expect(a.all.map((v) => v.name)).toEqual(['All', 'All copy', 'Caught'])
		expect(a.view.name).toBe('All copy')
		expect(a.view.filters).toHaveLength(1)
		expect(a.changed!(a.view)).toBe(false)
		expect(all.filters).toEqual([])
	})

	it('a one-rule filter is the same whichever way match says', () => {
		localStorage.clear()
		const a = open()
		const v = a.all[1]
		v.match = 'any'
		expect(a.changed!(v)).toBe(false)
	})
})

describe('persistedViews with a store', () => {
	/** A fixed wait, only for what must not happen in it; `vi.waitFor` is for what must. */
	const wait = (ms = 0) => new Promise((r) => setTimeout(r, ms))

	it('gives an empty store the views here, then sends saved changes, never unsaved ones', async () => {
		localStorage.clear()
		const sent: ViewConfig[][] = []
		const a = persistedViews('t:store', () => fields, starters, { drafts: true, saveAfter: 0, store: { load: async () => null, save: (all) => void sent.push(all) } })
		expect(a.ready).toBe(false)
		await vi.waitFor(() => expect(sent).toHaveLength(1))
		expect(a.ready).toBe(true)
		expect(sent[0].map((v) => v.name)).toEqual(['All', 'Caught'])
		a.view.filters = [{ id: 'f2', field: 'type', op: 'is', value: 'fire' }]
		flushSync()
		await wait(5)
		expect(sent).toHaveLength(1)
		a.save!(a.view)
		flushSync()
		await vi.waitFor(() => expect(sent).toHaveLength(2))
		expect(sent[1][0].filters).toHaveLength(1)
	})

	it('never sends the starters to a store it couldn’t read', async () => {
		localStorage.clear()
		const server = [makeView(fields, { name: 'Mine' })]
		const save = vi.fn()
		const load = vi.fn().mockRejectedValue(new Error('locked'))
		const open = () => persistedViews('t:unread', () => fields, starters, { saveAfter: 0, store: { load, save } })
		const a = open()
		await vi.waitFor(() => expect(a.ready).toBe(true))
		a.view.density = 'roomy'
		flushSync()
		await wait(5)
		expect(save).not.toHaveBeenCalled()
		// The next visit reads it, and has the store's views, with the one changed here among them.
		load.mockImplementation(async () => server)
		const b = open()
		await vi.waitFor(() => expect(save).toHaveBeenCalled())
		expect(b.all.map((v) => v.name)).toEqual(['Mine', 'All'])
		expect(save.mock.calls.at(-1)![0].map((v: ViewConfig) => v.name)).toEqual(['Mine', 'All'])
	})

	it('a visit that can’t read the store sends a change made here once it can, and nothing without one', async () => {
		localStorage.clear()
		const server = [makeView(fields, { name: 'Mine' })]
		const save = vi.fn()
		const load = vi.fn(async () => server)
		const open = () => persistedViews('t:offline', () => fields, starters, { saveAfter: 0, store: { load, save } })
		const a = open()
		await vi.waitFor(() => expect(a.ready).toBe(true))
		flushSync()
		load.mockRejectedValueOnce(new Error('offline'))
		const c = open()
		await vi.waitFor(() => expect(c.ready).toBe(true))
		flushSync()
		await wait(5)
		expect(save).not.toHaveBeenCalled()
		c.view.name = 'Mine, renamed'
		flushSync()
		await vi.waitFor(() => expect(save).toHaveBeenCalled())
		expect(save.mock.calls.at(-1)![0].map((v: ViewConfig) => v.name)).toEqual(['Mine, renamed'])
	})

	it("takes the store's views over the ones here, keeping unsaved changes to views it has", async () => {
		localStorage.clear()
		const here = persistedViews('t:store2', () => fields, starters, { drafts: true })
		const [all, caught] = here.all
		all.sorts = [{ field: 'name', dir: 'asc' }]
		flushSync()
		const kept = [{ ...structuredClone($state.snapshot(caught)), name: 'Caught ones' }, { ...structuredClone($state.snapshot(all)), sorts: [] }]
		const b = persistedViews('t:store2', () => fields, starters, { drafts: true, store: { load: async () => kept, save: () => {} } })
		await vi.waitFor(() => expect(b.ready).toBe(true))
		expect(b.all.map((v) => v.name)).toEqual(['Caught ones', 'All'])
		expect(b.all[1].sorts).toEqual([{ field: 'name', dir: 'asc' }])
		expect(b.changed!(b.all[1])).toBe(true)
		expect(b.saved[1].sorts).toEqual([])
	})

	// A store's views kept with a search open without it, and the store gets them back without it.
	it("opens a store's view kept with a search without it, and sends the views without it", async () => {
		localStorage.clear()
		const kept = starters().map((v) => ({ ...v, search: 'zz-test' }))
		const sent: ViewConfig[][] = []
		const a = persistedViews('t:store-search', () => fields, starters, { drafts: true, saveAfter: 0, store: { load: async () => kept, save: (all) => void sent.push(all) } })
		await vi.waitFor(() => expect(a.ready).toBe(true))
		flushSync()
		await vi.waitFor(() => expect(sent).toHaveLength(1))
		expect(a.all.map((v) => v.search)).toEqual(['', ''])
		expect(sent[0].map((v) => v.search)).toEqual(['', ''])
		expect(sent[0].map((v) => v.name)).toEqual(['All', 'Caught'])
		// A search typed now is never sent.
		a.view.search = 'fire'
		flushSync()
		await wait(5)
		expect(sent).toHaveLength(1)
	})

	// One save at a time, the newest last; a failed save is tried again and survives a reload.
	it('never lets an older save land after a newer one', async () => {
		localStorage.clear()
		const landed: string[] = []
		let release: (() => void) | null = null
		const save = (all: ViewConfig[]) =>
			new Promise<void>((done) => {
				const name = all[0].name
				// The first save is slow; the others answer at once.
				if (!landed.length && !release) release = () => (landed.push(name), done())
				else (landed.push(name), done())
			})
		const a = persistedViews('t:order', () => fields, starters, { saveAfter: 0, store: { load: async () => starters().map((v, i) => ({ ...v, id: a?.all[i]?.id ?? v.id })), save } })
		await vi.waitFor(() => expect(a.ready).toBe(true))
		a.all[0].name = 'One'
		flushSync()
		await vi.waitFor(() => expect(release).not.toBeNull())
		a.all[0].name = 'Two'
		flushSync()
		await wait(5)
		a.all[0].name = 'Three'
		flushSync()
		await wait(5)
		expect(landed).toEqual([])
		release!()
		// The slow save lands first, then only the newest: nothing else comes after it.
		await vi.waitFor(() => expect(landed).toContain('Three'))
		await wait(20)
		expect(landed).toEqual(['One', 'Three'])
	})

	it('tries a failed save again, and a reload before it lands keeps the change and sends it', async () => {
		localStorage.clear()
		let fail = true
		let tries = 0
		const sent: string[] = []
		const save = async (all: ViewConfig[]) => {
			tries++
			if (fail) throw new Error('offline')
			sent.push(all[0].name)
		}
		let server: ViewConfig[] | null = null
		const a = persistedViews('t:retry', () => fields, starters, { saveAfter: 0, store: { load: async () => server, save } })
		await vi.waitFor(() => expect(a.ready).toBe(true))
		server = $state.snapshot(a.saved) as ViewConfig[]
		tries = 0
		a.all[0].name = 'Renamed'
		flushSync()
		await vi.waitFor(() => expect(tries).toBeGreaterThan(0))
		expect(sent).toEqual([])
		// A reload now: the store still has the old name, and this browser knows it's behind.
		const b = persistedViews('t:retry', () => fields, starters, { saveAfter: 0, store: { load: async () => server, save } })
		await vi.waitFor(() => expect(b.ready).toBe(true))
		expect(b.all[0].name).toBe('Renamed')
		fail = false
		await vi.waitFor(() => expect(sent).toContain('Renamed'), 4000)
		await vi.waitFor(() => expect(JSON.parse(localStorage.getItem('t:retry')!).unsent).toBeUndefined())
	})

	// An answer that matches the views here changes nothing, so the view isn't drawn again.
	it("keeps the view objects when the store's views are the same", async () => {
		localStorage.clear()
		const here = persistedViews('t:same', () => fields, starters, {})
		flushSync()
		const kept = $state.snapshot(here.saved) as ViewConfig[]
		const b = persistedViews('t:same', () => fields, starters, { store: { load: async () => kept, save: () => {} } })
		const before = b.all.map((v) => v)
		const view = b.view
		await vi.waitFor(() => expect(b.ready).toBe(true))
		expect(b.view).toBe(view)
		b.all.forEach((v, i) => expect(v).toBe(before[i]))
		// One view changed elsewhere: the other keeps its object.
		const changedOne = structuredClone(kept)
		changedOne[1].name = 'Caught ones'
		const c = persistedViews('t:same', () => fields, starters, { store: { load: async () => changedOne, save: () => {} } })
		const first = c.all[0]
		await vi.waitFor(() => expect(c.ready).toBe(true))
		expect(c.all[0]).toBe(first)
		expect(c.all[1].name).toBe('Caught ones')
	})
})

// An app that changes what its views should be (a new row height) moves the views kept before, once.
describe('persistedViews migrate', () => {
	const roomy = (v: ViewConfig) => {
		if (v.kind === 'table') v.density = 'roomy'
	}

	it('migrates views kept in this browser once per version, not the starters', () => {
		localStorage.clear()
		const runs: string[] = []
		const a = persistedViews('t:migrate', () => fields, starters)
		a.all[0].density = 'compact'
		flushSync()
		const b = persistedViews('t:migrate', () => fields, starters, { migrate: (v) => (runs.push(v.name), roomy(v)) })
		expect(runs).toEqual(['All', 'Caught'])
		expect(b.all[0].density).toBe('roomy')
		// Made compact again after the migration, it stays so on the next visit.
		b.all[0].density = 'compact'
		flushSync()
		const c = persistedViews('t:migrate', () => fields, starters, { migrate: (v) => (runs.push(v.name), roomy(v)) })
		expect(runs).toHaveLength(2)
		expect(c.all[0].density).toBe('compact')
		// A new version runs it again.
		const d = persistedViews('t:migrate', () => fields, starters, { migrate: (v) => (runs.push(v.name), roomy(v)), version: 2 })
		expect(runs).toHaveLength(4)
		expect(d.all[0].density).toBe('roomy')
		// Starters are made as they should be: a fresh visit runs nothing.
		localStorage.clear()
		persistedViews('t:migrate', () => fields, starters, { migrate: (v) => void runs.push(v.name) })
		expect(runs).toHaveLength(4)
	})

	it('migrates the saved copy with the view, keeping the view’s unsaved changes', () => {
		localStorage.clear()
		const a = persistedViews('t:migrate-drafts', () => fields, starters, { drafts: true })
		a.all[0].sorts = [{ field: 'name', dir: 'asc' }]
		flushSync()
		const b = persistedViews('t:migrate-drafts', () => fields, starters, { drafts: true, migrate: (v) => ({ ...v, name: `${v.name}!`, id: 'other' }) })
		expect(b.all.map((v) => v.name)).toEqual(['All!', 'Caught!'])
		// The id stays, so the current view and the unsaved change still match.
		expect(b.view.id).toBe(a.all[0].id)
		expect(b.changed!(b.all[0])).toBe(true)
	})

	it("migrates a store's views and sends them back migrated", async () => {
		localStorage.clear()
		const kept = starters().map((v) => ({ ...v, density: 'compact' as const }))
		const sent: ViewConfig[][] = []
		const a = persistedViews('t:migrate-store', () => fields, starters, { saveAfter: 0, migrate: roomy, store: { load: async () => kept, save: (all) => void sent.push(all) } })
		await vi.waitFor(() => expect(a.ready).toBe(true))
		flushSync()
		await vi.waitFor(() => expect(sent).toHaveLength(1))
		expect(a.all.map((v) => v.density)).toEqual(['roomy', 'roomy'])
		expect(sent[0].map((v) => v.density)).toEqual(['roomy', 'roomy'])
		expect(kept[0].density).toBe('compact')
	})
})
