// persistSource open in several tabs at once, what it does with data it can't use, and stores that
// save changes one by one. The random run at the end has two people in two tabs, each with their own rows.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Field } from '../core/model'
import { MemorySource, type MemoryRow } from './memory.svelte'
import { persistSource, type PersistOptions, type SavedChange, type SourceStore } from './persist.svelte'
import type { Stored } from './saved-source'

const FIELDS: Field[] = [
	{ id: 'name', name: 'Name', type: 'text', primary: true },
	{ id: 'note', name: 'Note', type: 'text' },
]
const seed = (): MemoryRow[] => ['a', 'b', 'c'].map((id) => ({ id, values: { name: id.toUpperCase() } }))
const page = (...texts: string[]) => ({ type: 'doc', content: texts.map((text) => ({ type: 'paragraph', content: [{ type: 'text', text }] })) })
const open: { stop(): void }[] = []
const tab = (more: Partial<PersistOptions> = {}, fields = FIELDS, rows = seed()) => {
	const p = persistSource(new MemorySource(structuredClone(fields), rows), { key: 'app', ...more })
	open.push(p)
	return p
}
/** Saves `edit` as another tab would, and tells this window of it as a browser does. */
const elsewhere = (edit: (s: MemorySource) => void, more: Partial<PersistOptions> = {}) => {
	const oldValue = localStorage.getItem('app')
	const other = tab(more)
	edit(other.source)
	other.stop()
	window.dispatchEvent(new StorageEvent('storage', { key: 'app', oldValue, newValue: localStorage.getItem('app') }))
}
const stored = () => JSON.parse(localStorage.getItem('app')!) as Stored
const database = (json: string | null = null) => {
	const db = {
		json,
		load: vi.fn(async (): Promise<unknown> => (db.json === null ? null : JSON.parse(db.json))),
		save: vi.fn(async (_: string, saved: unknown) => void (db.json = JSON.stringify(saved))),
		remove: vi.fn(async () => void (db.json = null)),
	}
	return db
}

beforeEach(() => {
	localStorage.clear()
	vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
	for (const p of open.splice(0)) p.stop()
	vi.restoreAllMocks()
	vi.useRealTimers()
})

describe('two tabs, in localStorage', () => {
	it('shows what another tab saved, with this one’s own changes', () => {
		const a = tab()
		a.source.write([{ row: 'a', field: 'note', value: 'mine' }])
		elsewhere((s) => {
			s.write([
				{ row: 'a', field: 'name', value: 'theirs' },
				{ row: 'b', field: 'note', value: 'theirs' },
			])
			s.setBody('c', page('theirs'))
			s.addField('number', 'Count')
			s.write([{ row: s.addRow(1), field: 'name', value: 'new' }])
		})
		expect(a.source.data.map((r) => r.values.name)).toEqual(['theirs', 'new', 'B', 'C'])
		expect(a.source.cell('a', 'note').value).toBe('mine')
		expect(a.source.cell('b', 'note').value).toBe('theirs')
		expect(a.source.body('c')).toEqual(page('theirs'))
		expect(a.source.fields.map((f) => f.name)).toEqual(['Name', 'Note', 'Count'])
		expect(a.unsaved).toBe(false)
	})
	it('puts back what a tab that saved at the same moment wrote over', () => {
		const a = tab()
		a.source.write([{ row: 'a', field: 'note', value: 'first' }])
		const both = localStorage.getItem('app')!
		a.source.setBody('a', page('an hour of work'))
		a.source.removeRows(['c'])
		const mine = localStorage.getItem('app')!
		// The other tab read it before those two saves, and wrote after.
		const theirs = JSON.parse(both) as Stored
		theirs.rows[1].values.note = 'theirs'
		theirs.seen = { ...theirs.seen, other: Date.now() + 5 }
		theirs.by = 'other'
		theirs.at = Date.now() + 5
		localStorage.setItem('app', JSON.stringify(theirs))
		window.dispatchEvent(new StorageEvent('storage', { key: 'app', oldValue: mine }))
		expect(a.source.body('a')).toEqual(page('an hour of work'))
		expect(a.source.cell('b', 'note').value).toBe('theirs')
		return vi.waitFor(() => {
			expect(stored().bodies!.a).toEqual(page('an hour of work'))
			expect(stored().rows.map((r) => r.id)).toEqual(['a', 'b'])
			expect(stored().rows[1].values.note).toBe('theirs')
		})
	})
	it('a page both changed keeps both blocks, and the other version when it was the same one', () => {
		const a = tab()
		a.source.setBody('a', page('one', 'two', 'three'))
		// This tab doesn't hear of the other's save until it saves.
		const other = tab()
		other.source.setBody('a', page('one', 'two', 'three, theirs'))
		a.source.setBody('a', page('one, mine', 'two', 'three'))
		expect(a.source.body('a')).toEqual(page('one, mine', 'two', 'three, theirs'))
		expect(a.copies.list).toEqual([])
		other.source.setBody('a', page('one, theirs', 'two', 'three, theirs'))
		// (It took in `one, mine` first, then put its own over it.)
		expect(JSON.stringify([other.source.body('a'), other.copies.list])).toContain('one, mine')
		expect(JSON.stringify(other.source.body('a'))).toContain('one, theirs')
	})
	it('a row one tab deleted and the other changed stays', () => {
		const a = tab()
		a.source.write([{ row: 'b', field: 'note', value: 'x' }])
		const other = tab()
		other.source.removeRows(['a', 'c'])
		a.source.write([{ row: 'a', field: 'note', value: 'still writing' }])
		expect(a.source.rows).toEqual(['a', 'b'])
		expect(a.source.trashed().map((t) => t.id)).toEqual(['c'])
	})
	it('works with only some fields, and with only the settings', () => {
		const some = { only: ['note'] }
		const a = tab(some)
		const b = tab(some, FIELDS, [])
		a.source.write([{ row: 'a', field: 'note', value: 'from a' }])
		b.source.load(seed())
		b.source.write([{ row: 'b', field: 'note', value: 'from b' }])
		const next = tab(some)
		expect(['a', 'b'].map((r) => next.source.cell(r, 'note').value)).toEqual(['from a', 'from b'])
		localStorage.clear()
		const [c, d] = [tab({ only: 'settings' }), tab({ only: 'settings' })]
		c.source.updateField('name', { name: 'Title' })
		d.source.updateField('note', { name: 'Remark' })
		expect(tab({ only: 'settings' }).source.fields.map((f) => f.name)).toEqual(['Title', 'Remark'])
	})
	it('a newer version saved by another tab stops this one from saving', () => {
		const onError = vi.fn()
		const a = tab({ onError })
		a.source.write([{ row: 'a', field: 'note', value: 'x' }])
		const newer = { ...stored(), v: 2, by: 'new', at: Date.now() + 1000 }
		localStorage.setItem('app', JSON.stringify(newer))
		a.source.write([{ row: 'a', field: 'note', value: 'typed in the old version' }])
		expect(a.unreadable).toBe('newer')
		expect(onError).toHaveBeenCalledTimes(1)
		expect(stored()).toEqual(newer)
		const e = new Event('beforeunload', { cancelable: true })
		window.dispatchEvent(e)
		expect(e.defaultPrevented).toBe(true)
	})
	it('reads what an earlier version of the kit saved, and rows deleted from the trash stay gone', () => {
		localStorage.setItem('app', JSON.stringify({ v: 1, rows: [{ id: 'z', values: { name: 'Z' } }], fields: FIELDS, bodies: { z: page('old') } }))
		const a = tab()
		expect(a.error).toBe(null)
		expect(a.source.rows).toEqual(['z'])
		expect(a.source.body('z')).toEqual(page('old'))
		a.source.removeRows(['z'])
		expect(tab().source.trashed()).toHaveLength(1)
		a.source.purgeRows(['z'])
		expect(tab().source.trashed()).toHaveLength(0)
		expect(localStorage.getItem('app')).not.toContain('old')
	})
})

describe('data that can’t be used', () => {
	it('startAgain keeps it as a copy, then saves', () => {
		localStorage.setItem('app', '{"v":1,"rows":[{"id":"a"')
		const a = tab()
		expect(a.unreadable).toBe('damaged')
		expect(a.raw).toBe('{"v":1,"rows":[{"id":"a"')
		a.source.write([{ row: 'a', field: 'note', value: 'x' }])
		expect(a.startAgain()).toBe(true)
		expect([a.unreadable, a.error, a.unsaved]).toEqual([null, null, false])
		expect(stored().rows[0].values.note).toBe('x')
		expect(tab().copies.list.map((c) => [c.why, c.value])).toEqual([['unreadable', '{"v":1,"rows":[{"id":"a"']])
	})
	it('stays where it is when there’s no room for the copy', () => {
		localStorage.setItem('app', '{')
		const a = tab()
		vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
			throw new Error('full')
		})
		expect(a.startAgain()).toBe(false)
		expect(a.unreadable).toBe('damaged')
		expect(localStorage.getItem('app')).toBe('{')
	})
	it('a migrate that gives null drops it on purpose', () => {
		localStorage.setItem('app', JSON.stringify({ v: 1, rows: [] }))
		const a = tab({ version: 2, migrate: () => null })
		expect([a.error, a.source.rows.length]).toEqual([null, 3])
		a.source.write([{ row: 'a', field: 'note', value: 'x' }])
		expect(stored().v).toBe(2)
	})
})

describe('with a store', () => {
	it('two tabs take in each other’s saves', async () => {
		const db = database()
		const [a, b] = [tab({ store: db, saveAfter: 0 }), tab({ store: db, saveAfter: 0 })]
		await Promise.all([a.ready, b.ready])
		a.source.write([{ row: 'a', field: 'note', value: 'from a' }])
		await vi.waitFor(() => expect(b.source.cell('a', 'note').value).toBe('from a'))
		b.source.setBody('b', page('from b'))
		await vi.waitFor(() => expect(a.source.body('b')).toEqual(page('from b')))
	})
	it('saveChanges gets only what changed, after a first whole save', async () => {
		const db = database()
		const sent: SavedChange[][] = []
		const store: SourceStore = {
			...db,
			saveChanges: async (_, changes) => {
				sent.push(structuredClone(changes))
				const s = JSON.parse(db.json!) as Stored
				for (const c of changes) {
					if (c.type === 'row') {
						const r = s.rows.find((r) => r.id === c.id) ?? s.rows[s.rows.push({ id: c.id, values: {} }) - 1]
						Object.assign(r.values, c.values)
						for (const f of c.unset) delete r.values[f]
						if ('body' in c) (s.bodies ??= {})[c.id] = c.body
					} else if (c.type === 'remove') s.rows = s.rows.filter((r) => r.id !== c.id)
					else if (c.type === 'trash') s.trash = c.trash
				}
				db.json = JSON.stringify(s)
			},
		}
		const a = tab({ store })
		await a.ready
		a.source.write([{ row: 'a', field: 'note', value: '1' }])
		await a.flush()
		expect(db.save).toHaveBeenCalledTimes(1)
		const b = tab({ store })
		await b.ready
		a.source.write([{ row: 'a', field: 'note', value: '2' }])
		a.source.setBody('b', page('x'))
		await a.flush()
		b.source.write([{ row: 'b', field: 'note', value: '3' }])
		b.source.removeRows(['c'])
		await b.flush()
		expect(db.save).toHaveBeenCalledTimes(1)
		expect(sent[0]).toEqual([
			{ type: 'row', id: 'a', values: { note: '2' }, unset: [] },
			{ type: 'row', id: 'b', values: {}, unset: [], body: page('x') },
		])
		expect(sent[1].map((c) => c.type)).toEqual(['row', 'remove', 'order', 'trash'])
		const next = tab({ store })
		await next.ready
		expect(next.source.data.map((r) => r.values.note)).toEqual(['2', '3'])
		expect(next.source.body('b')).toEqual(page('x'))
	})
	it('clear() leaves nothing anywhere, also from a tab closed earlier', async () => {
		const db = database()
		const a = tab({ store: db })
		await a.ready
		localStorage.setItem('app:unsaved:other', JSON.stringify([{ id: 'row:a', at: 1, value: { v: 1, row: { values: { name: 'private' } } } }]))
		a.source.setBody('a', page('private'))
		window.dispatchEvent(new Event('pagehide'))
		await a.clear()
		expect(db.json).toBe(null)
		expect(Object.keys(localStorage)).toEqual([])
	})
	it('what an earlier version of the kit left goes in', async () => {
		const db = database(JSON.stringify({ v: 1, at: 100, rows: seed(), fields: FIELDS }))
		localStorage.setItem('app:unsaved:x', JSON.stringify([{ id: 'row:a', at: 200, value: { v: 1, row: { values: { name: 'A', note: 'last words' }, body: page('page') } } }]))
		const a = tab({ store: db })
		await a.ready
		expect(a.source.cell('a', 'note').value).toBe('last words')
		expect(a.source.body('a')).toEqual(page('page'))
		await a.flush()
		expect(Object.keys(localStorage)).toEqual([])
	})
	it('words left for a row deleted since are kept as a copy', async () => {
		const db = database(JSON.stringify({ v: 1, at: 300, rows: seed().slice(1), fields: FIELDS }))
		localStorage.setItem('app:unsaved:x', JSON.stringify([{ id: 'row:a', at: 200, value: { v: 1, row: { values: { name: 'Plan', note: 'last words' }, body: page('page') } } }]))
		const a = tab({ store: db })
		await a.ready
		expect(a.source.rows).toEqual(['b', 'c'])
		expect(a.copies.list).toMatchObject([{ of: 'a', why: 'gone', value: { values: { note: 'last words' }, body: page('page') } }])
		expect(localStorage.getItem('app:unsaved:x')).toBe(null)
	})
})

describe('two people in two tabs', () => {
	const env = (name: string, or: number) => Number((globalThis as unknown as { process: { env: Record<string, string | undefined> } }).process.env[name] ?? or)
	it.each(['localStorage', 'a store', 'a slow store that fails'])('never lose what either wrote (%s)', { timeout: 120_000 }, async (where) => {
		vi.useFakeTimers()
		vi.stubGlobal('BroadcastChannel', undefined)
		for (let run = env('SEED', 1), last = run + env('RUNS', 60); run < last; run++) {
			localStorage.clear()
			let n = run * 2654435761
			const pick = (of: number) => ((n = (Math.imul(n ^ (n >>> 15), 0x2c1b3c6d) + 0x9e3779b9) | 0), (n >>> 8) % of)
			const db = database()
			let turn: Promise<unknown> = Promise.resolve()
			const slow = where.startsWith('a slow')
			// (The browser's lock is what makes them take turns.)
			vi.stubGlobal('navigator', { locks: { request: (_: string, work: () => Promise<unknown>) => (turn = turn.then(work, work)) } })
			if (slow) {
				const save = db.save.getMockImplementation()!
				db.save.mockImplementation(async (k, saved) => {
					const ms = pick(900)
					await new Promise((r) => setTimeout(r, ms))
					if (!pick(4)) throw new Error('no')
					await save(k, saved)
				})
			}
			const tabs = [0, 1].map(() => tab(where === 'localStorage' ? {} : { store: db }))
			await Promise.all(tabs.map((t) => t.ready))
			const wrote = new Map<string, string>()
			const steps: string[] = []
			for (let i = 0; i < 25; i++) {
				const who = pick(2)
				const { source } = tabs[who]
				const own = who ? 'b' : 'a'
				const text = `t${i}`
				const what = pick(5)
				steps.push(`${who}:${what}`)
				if (what === 0) (source.write([{ row: own, field: 'note', value: text }]), wrote.set(`${own} note`, text))
				else if (what === 1) (source.setBody(own, page(text)), wrote.set(`${own} page`, text))
				else if (what === 2) {
					const id = source.addRow()
					source.write([{ row: id, field: 'note', value: text }])
					wrote.set(`${id} note`, text)
				} else await vi.advanceTimersByTimeAsync(pick(700))
			}
			await vi.advanceTimersByTimeAsync(200_000)
			for (const t of tabs) t.stop()
			await vi.advanceTimersByTimeAsync(200_000)
			db.save.mockImplementation(async () => {})
			const end = tab(where === 'localStorage' ? {} : { store: db })
			await end.ready
			for (const [k, v] of wrote) {
				const [row, kind] = k.split(' ')
				const now = kind === 'note' ? end.source.cell(row, 'note').value : JSON.stringify(end.source.body(row))
				expect(String(now), `run ${run}, ${k}: ${steps.join(' ')}`).toContain(v)
			}
			end.stop()
			open.length = 0
		}
		vi.unstubAllGlobals()
	})
})
