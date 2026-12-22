// Ways `persistSource` and `syncWrites` could lose what a person wrote. Each test says what must survive;
// one that fails is a real loss.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SyncTracker } from '@parasolui/ui/sync'
import { MemorySource, type MemoryRow } from './memory.svelte'
import { persistSource, type PersistOptions, type SourceStore } from './persist.svelte'
import { syncWrites } from './sync.svelte'
import type { Field } from '../core/model'

const FIELDS: Field[] = [
	{ id: 'name', name: 'Name', type: 'text', primary: true },
	{ id: 'note', name: 'Note', type: 'text' },
]
const seed = (): MemoryRow[] => ['a', 'b', 'c'].map((id) => ({ id, values: { name: id.toUpperCase() } }))
const source = (rows = seed()) => new MemorySource(structuredClone(FIELDS), rows)
const doc = (text: string) => ({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] })

/** A store whose saves the test answers: at once, late, never or not at all. */
class Store implements SourceStore {
	json: string | null = null
	dead = false
	failing = false
	delays: number[] = []
	saves = 0
	load = async (): Promise<unknown> => (this.json === null ? null : JSON.parse(this.json))
	save: SourceStore['save'] = async (_, saved) => {
		this.saves++
		if (this.dead) return new Promise(() => {})
		if (this.failing) throw new Error('disk full')
		const json = JSON.stringify(saved)
		const ms = this.delays.shift()
		if (ms) await new Promise((r) => setTimeout(r, ms))
		this.json = json
	}
	remove = async (): Promise<void> => void (this.json = null)
	text = () => this.json ?? ''
}
const open: { stop(): void; clear(): void }[] = []
const persist = (store: SourceStore, more: Partial<PersistOptions> = {}, src = source()) => {
	const p = persistSource(src, { key: 'app', store, ...more })
	open.push(p)
	return p
}
const local = (more: Partial<PersistOptions> = {}, src = source()) => {
	const p = persistSource(src, { key: 'app', ...more })
	open.push(p)
	return p
}
const settle = () => vi.advanceTimersByTimeAsync(0)
const close = async (...tabs: { stop(): void }[]) => {
	window.dispatchEvent(new Event('pagehide'))
	for (const p of tabs) p.stop()
	await settle()
}

beforeEach(() => {
	localStorage.clear()
	vi.useFakeTimers()
	vi.setSystemTime(new Date('2030-01-01T12:00:00Z'))
	vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
	vi.restoreAllMocks()
	for (const p of open.splice(0)) p.stop()
	vi.useRealTimers()
})

describe('persistSource in localStorage', () => {
	it('two tabs: an edit in one survives an edit to another row in the other', () => {
		const a = local()
		const b = local()
		a.source.setBody('a', doc('an hour of work in tab A'))
		b.source.write([{ row: 'b', field: 'name', value: 'renamed in tab B' }])
		const next = local()
		expect(next.source.cell('b', 'name').value).toBe('renamed in tab B')
		expect(JSON.stringify(next.source.body('a'))).toContain('an hour of work')
	})
	it('two tabs: a row added in one survives an edit in the other', () => {
		const a = local()
		const b = local()
		const id = a.source.addRow()
		a.source.write([{ row: id, field: 'name', value: 'new in tab A' }])
		b.source.write([{ row: 'b', field: 'name', value: 'x' }])
		expect(local().source.rows).toContain(id)
	})
	it('saved data that can’t be read is kept somewhere before it’s written over', () => {
		local().source.setBody('a', doc('a year of notes'))
		localStorage.setItem('app', localStorage.getItem('app')!.slice(0, -1)) // Cut short.
		const p = local()
		expect(p.error).toBeTruthy()
		p.source.write([{ row: 'b', field: 'name', value: 'x' }])
		expect(JSON.stringify(localStorage)).toContain('a year of notes')
	})
	it('data saved by a newer version of the app isn’t written over by an older one (a tab still on it, a rollback)', () => {
		local({ version: 2 }).source.setBody('a', doc('a year of notes'))
		const old = local({ version: 1 })
		old.source.write([{ row: 'b', field: 'name', value: 'x' }])
		expect(JSON.stringify(localStorage)).toContain('a year of notes')
	})
	it('a migrate that throws leaves the saved data as it was', () => {
		local({ version: 1 }).source.setBody('a', doc('a year of notes'))
		const p = local({
			version: 2,
			migrate: () => {
				throw new Error('a bug in the migration')
			},
		})
		p.source.write([{ row: 'b', field: 'name', value: 'x' }])
		expect(JSON.stringify(localStorage)).toContain('a year of notes')
	})
	it('a full storage is said somewhere without onError, or closing asks', () => {
		const p = local()
		vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
			throw new DOMException('full', 'QuotaExceededError')
		})
		p.source.setBody('a', doc('an hour of work'))
		const e = new Event('beforeunload', { cancelable: true })
		window.dispatchEvent(e)
		expect(p.error).toBeTruthy()
		expect(e.defaultPrevented || vi.mocked(console.error).mock.calls.length > 0).toBe(true)
	})
	it('rows in the Trash are still there after a reload', () => {
		const a = local()
		a.source.setBody('a', doc('text of the deleted row'))
		a.source.removeRows(['a'])
		expect(a.source.trashed().map((t) => t.id)).toEqual(['a'])
		expect(local().source.trashed().map((t) => t.id)).toEqual(['a'])
	})
	it('values JSON changes come back as they were typed, or are refused', () => {
		const p = local()
		p.source.write([
			{ row: 'a', field: 'note', value: '\ud83d lone' },
			{ row: 'b', field: 'note', value: 'a\u2028b\u0000c' },
		])
		const next = local()
		expect(next.source.cell('a', 'note').value).toBe('\ud83d lone')
		expect(next.source.cell('b', 'note').value).toBe('a\u2028b\u0000c')
	})
	it('a number typed too big to keep is refused, not shown and then gone', () => {
		const p = local({}, new MemorySource([...structuredClone(FIELDS), { id: 'n', name: 'N', type: 'number' }], seed()))
		p.source.writeText([{ row: 'a', field: 'n', text: '1e999' }])
		const shown = p.source.cell('a', 'n').value
		const next = local({}, new MemorySource([...structuredClone(FIELDS), { id: 'n', name: 'N', type: 'number' }], seed()))
		expect(next.source.cell('a', 'n').value).toBe(shown)
	})
	it('a row or a page with an odd id comes back', () => {
		const ids = ['__proto__', 'constructor', 'toString', '', '0', 'row:x', 'fields']
		const p = local({}, source(ids.map((id) => ({ id, values: { name: `n ${id}` } }))))
		for (const id of ids) p.source.setBody(id, doc(`page ${id}`))
		const next = local({}, source([]))
		for (const id of ids) {
			expect.soft(next.source.cell(id, 'name').value, id).toBe(`n ${id}`)
			expect.soft(`${JSON.stringify(next.source.body(id))}`, id).toContain(`page ${id}`)
		}
	})
	it('undo and redo are saved as any change is', () => {
		const p = local()
		p.source.write([{ row: 'a', field: 'name', value: 'one' }])
		p.source.undo()
		expect(local().source.cell('a', 'name').value).toBe('A')
		p.source.redo()
		expect(local().source.cell('a', 'name').value).toBe('one')
	})
	it('a deleted row put back by undo still has its page', () => {
		const p = local()
		p.source.setBody('a', doc('kept'))
		p.source.removeRows(['a'])
		p.source.undo()
		expect(JSON.stringify(local().source.body('a'))).toContain('kept')
	})
})

describe('persistSource with a store: loading', () => {
	const kept = async (store: Store) => {
		const p = persist(store)
		await p.ready
		p.source.setBody('a', doc('a year of notes'))
		await p.flush()
		p.stop()
	}
	it('an edit made before the store answered doesn’t replace everything the store has', async () => {
		const store = new Store()
		await kept(store)
		const p = persist(store)
		p.source.write([{ row: 'b', field: 'name', value: 'quick' }])
		await p.ready
		await p.flush()
		expect(store.text()).toContain('quick')
		expect(store.text()).toContain('a year of notes')
	})
	it('nor do rows the app puts in while it loads', async () => {
		const store = new Store()
		await kept(store)
		const p = persist(store, {}, source([]))
		p.source.put({ id: 'welcome', values: { name: 'Welcome' } })
		await p.ready
		await p.flush()
		expect(store.text()).toContain('a year of notes')
	})
	it('an edit made before the store answered survives the tab closing then', async () => {
		const store = new Store()
		await kept(store)
		const p = persist({ load: () => new Promise(() => {}), save: store.save })
		await settle()
		p.source.write([{ row: 'b', field: 'name', value: 'typed while it loaded' }])
		await close(p)
		const next = persist(store)
		await next.ready
		expect(next.source.cell('b', 'name').value).toBe('typed while it loaded')
	})
	it('a migrate that throws says so, and nothing typed after is lost quietly', async () => {
		const store = new Store()
		await kept(store)
		const onError = vi.fn()
		const p = persist(store, {
			version: 2,
			onError,
			migrate: () => {
				throw new Error('a bug in the migration')
			},
		})
		await Promise.race([p.ready.catch(() => {}), settle()])
		expect.soft(p.error ?? onError.mock.calls[0]).toBeTruthy()
		expect(store.text()).toContain('a year of notes')
	})
	it('data the app can’t read (another version, no migrate) isn’t written over without a word', async () => {
		const store = new Store()
		await kept(store)
		const p = persist(store, { version: 2 })
		await p.ready
		const said = p.error
		p.source.write([{ row: 'b', field: 'name', value: 'x' }])
		await p.flush().catch(() => {})
		expect(store.text().includes('a year of notes') || !!said).toBe(true)
	})
	for (const [what, damaged] of [
		['text that isn’t JSON', '{"v":1,"rows":[{"id":"a"'],
		['an object without rows', { v: 1, bodies: { a: doc('a year of notes') } }],
	] as const)
		it(`damaged data (${what}) isn’t written over without a word`, async () => {
			const store = new Store()
			store.json = JSON.stringify(damaged)
			const was = store.json
			const p = persist(store)
			await p.ready
			const said = p.error
			p.source.write([{ row: 'b', field: 'name', value: 'x' }])
			await p.flush().catch(() => {})
			expect(store.json === was || !!said).toBe(true)
		})
	it('a store that couldn’t be read is not written, and what’s typed that visit is kept or refused at closing', async () => {
		const store = new Store()
		await kept(store)
		const p = persist({
			load: async () => {
				throw new Error('locked')
			},
			save: store.save,
		})
		await p.ready
		expect(p.error).toBeTruthy()
		p.source.setBody('b', doc('typed anyway'))
		await vi.advanceTimersByTimeAsync(5000)
		expect(store.text()).toContain('a year of notes')
		const e = new Event('beforeunload', { cancelable: true })
		window.dispatchEvent(e)
		expect(e.defaultPrevented || JSON.stringify(localStorage).includes('typed anyway')).toBe(true)
	})
})

describe('persistSource with a store: saving', () => {
	it('an older save that lands late doesn’t replace a newer one', async () => {
		const store = new Store()
		const p = persist(store)
		await p.ready
		store.delays = [2000, 10]
		p.source.setBody('a', doc('first'))
		await vi.advanceTimersByTimeAsync(400)
		p.source.setBody('a', doc('first and second'))
		await vi.advanceTimersByTimeAsync(5000)
		expect(p.error).toBe(null)
		await close(p)
		const next = persist(store)
		await next.ready
		expect(JSON.stringify(next.source.body('a'))).toContain('first and second')
	})
	it('a save that failed is tried again without another change', async () => {
		const store = new Store()
		const p = persist(store)
		await p.ready
		store.failing = true
		p.source.setBody('a', doc('the last thing typed'))
		await vi.advanceTimersByTimeAsync(400)
		store.failing = false
		await vi.advanceTimersByTimeAsync(10 * 60_000)
		// The machine loses power here.
		expect(store.text()).toContain('the last thing typed')
	})
	it('typing without a pause is saved now and then', async () => {
		const store = new Store()
		const p = persist(store)
		await p.ready
		for (let i = 0; i < 600; i++) {
			p.source.write([{ row: 'a', field: 'name', value: `${i} keys` }], 'Edit', 'k')
			await vi.advanceTimersByTimeAsync(200)
		}
		expect(store.saves).toBeGreaterThan(0)
	})
	it('stop() in the quiet moment after typing doesn’t drop it', async () => {
		const store = new Store()
		const p = persist(store)
		await p.ready
		p.source.setBody('a', doc('typed, then the page was left'))
		p.stop()
		await vi.advanceTimersByTimeAsync(5000)
		const next = persist(store)
		await next.ready
		expect(JSON.stringify(next.source.body('a'))).toContain('typed, then')
	})
	it('two tabs: edits to different rows both survive', async () => {
		const store = new Store()
		const a = persist(store)
		const b = persist(store)
		await Promise.all([a.ready, b.ready])
		a.source.setBody('a', doc('an hour of work in tab A'))
		await a.flush()
		b.source.write([{ row: 'b', field: 'name', value: 'x' }])
		await b.flush()
		expect(store.text()).toContain('an hour of work in tab A')
	})
	it('clear() isn’t undone by a save on its way', async () => {
		const store = new Store()
		const p = persist(store)
		await p.ready
		store.delays = [1000]
		p.source.setBody('a', doc('private'))
		await vi.advanceTimersByTimeAsync(400)
		p.clear()
		await vi.advanceTimersByTimeAsync(5000)
		expect(store.text()).not.toContain('private')
	})
})

describe('persistSource with a store: what a closed tab left', () => {
	const typedAndClosed = async (store: Store, more: Partial<PersistOptions> = {}) => {
		const p = persist(store, more)
		await p.ready
		store.dead = true
		p.source.setBody('a', doc('last words'))
		await close(p)
		store.dead = false
	}
	it('survives a save of another row by another tab', async () => {
		const store = new Store()
		const other = persist(store)
		await other.ready
		await typedAndClosed(store)
		await vi.advanceTimersByTimeAsync(10)
		other.source.write([{ row: 'b', field: 'name', value: 'x' }])
		await other.flush()
		other.stop()
		const next = persist(store)
		await next.ready
		expect(JSON.stringify(next.source.body('a'))).toContain('last words')
	})
	it('or stays findable when it isn’t used', async () => {
		const store = new Store()
		const other = persist(store)
		await other.ready
		await typedAndClosed(store)
		await vi.advanceTimersByTimeAsync(10)
		other.source.setBody('a', doc('other words'))
		await other.flush()
		other.stop()
		const next = persist(store)
		await next.ready
		expect(JSON.stringify(localStorage) + JSON.stringify(next.source.body('a'))).toContain('last words')
	})
	it('goes in when the app’s next version changes the shape', async () => {
		const store = new Store()
		const first = persist(store)
		await first.ready
		first.source.write([{ row: 'b', field: 'name', value: 'x' }])
		await first.flush()
		first.stop()
		await typedAndClosed(store)
		const next = persist(store, { version: 2, migrate: (s) => s as never })
		await next.ready
		expect(JSON.stringify(next.source.body('a'))).toContain('last words')
	})
	it('goes in when nothing had been saved before and the version changed', async () => {
		const store = new Store()
		await typedAndClosed(store)
		const next = persist(store, { version: 2, migrate: (s) => s as never })
		await next.ready
		expect(JSON.stringify(next.source.body('a'))).toContain('last words')
	})
	it('goes in after the page’s first save of a store that keeps text pages', async () => {
		// An app whose pages are Markdown text, emptied and closed.
		const store = new Store()
		const p = persist(store)
		await p.ready
		p.source.setBody('a', 'old text')
		await p.flush()
		store.dead = true
		p.source.setBody('a', '')
		await close(p)
		store.dead = false
		const next = persist(store)
		await next.ready
		expect(next.source.body('a') || '').toBe('')
	})
	it('goes in after the clock was set back', async () => {
		const store = new Store()
		const p = persist(store)
		await p.ready
		p.source.setBody('a', doc('saved'))
		await p.flush()
		p.stop()
		vi.setSystemTime(new Date('2029-12-31T12:00:00Z'))
		await typedAndClosed(store)
		const next = persist(store)
		await next.ready
		expect(JSON.stringify(next.source.body('a'))).toContain('last words')
	})
	it('two tabs that closed with edits to different rows: both go in', async () => {
		const store = new Store()
		const a = persist(store)
		const b = persist(store)
		await Promise.all([a.ready, b.ready])
		store.dead = true
		a.source.setBody('a', doc('from tab A'))
		b.source.setBody('b', doc('from tab B'))
		await close(a, b)
		store.dead = false
		const next = persist(store)
		await next.ready
		expect(JSON.stringify(next.source.bodies)).toContain('from tab A')
		expect(JSON.stringify(next.source.bodies)).toContain('from tab B')
	})
	it('a store that failed to take it keeps it for another visit', async () => {
		const store = new Store()
		await typedAndClosed(store)
		store.failing = true
		const second = persist(store)
		await second.ready
		await vi.advanceTimersByTimeAsync(1000)
		second.stop() // A crash: no pagehide.
		store.failing = false
		const third = persist(store)
		await third.ready
		expect(JSON.stringify(third.source.body('a'))).toContain('last words')
	})
	it('a row deleted elsewhere stays deleted, and one added here comes', async () => {
		const store = new Store()
		const p = persist(store)
		const other = persist(store)
		await Promise.all([p.ready, other.ready])
		other.source.removeRows(['a'])
		await other.flush()
		other.stop()
		store.dead = true
		await vi.advanceTimersByTimeAsync(5)
		p.source.write([{ row: 'a', field: 'name', value: 'edited' }])
		const id = p.source.addRow()
		p.source.write([{ row: id, field: 'name', value: 'new' }])
		await close(p)
		store.dead = false
		const next = persist(store)
		await next.ready
		expect(next.source.cell(id, 'name').value).toBe('new')
		expect(next.source.rows).not.toContain('a')
	})
})

describe('syncWrites', () => {
	const make = (save: (edits: { value?: unknown }[]) => unknown, on: () => boolean = () => true) => {
		const sync = new SyncTracker({ online: on })
		const src = source()
		const s = syncWrites(src, { sync, save: save as never })
		open.push({ stop: () => (s.stop(), sync.destroy()), clear() {} })
		return { sync, src }
	}
	it('the last value typed in a cell is the one kept, however long each save takes', async () => {
		let kept: unknown = 'A'
		const ms = [500, 50]
		const { src } = make(async (edits) => {
			await new Promise((r) => setTimeout(r, ms.shift()))
			kept = edits[0].value
		})
		src.write([{ row: 'a', field: 'name', value: 'older' }])
		src.write([{ row: 'a', field: 'name', value: 'newer' }])
		await vi.advanceTimersByTimeAsync(2000)
		expect(src.cell('a', 'name').value).toBe('newer')
		expect(kept).toBe('newer')
	})
	it('Retry after a later edit to the cell saved keeps the later one', async () => {
		let kept: unknown = 'A'
		let fail = true
		const { src, sync } = make(async (edits) => {
			if (fail) throw new Error('busy')
			kept = edits[0].value
		})
		src.write([{ row: 'a', field: 'name', value: 'older' }])
		await settle()
		fail = false
		src.write([{ row: 'a', field: 'name', value: 'newer' }])
		await settle()
		sync.retry()
		await settle()
		expect(kept).toBe('newer')
	})
	it('Revert of an old failure leaves a later edit that saved', async () => {
		let fail = true
		const { src, sync } = make(async () => {
			if (fail) throw new Error('busy')
		})
		src.write([{ row: 'a', field: 'name', value: 'older' }])
		await settle()
		fail = false
		src.write([{ row: 'a', field: 'name', value: 'newer' }])
		await settle()
		sync.revert()
		expect(src.cell('a', 'name').value).toBe('newer')
	})
})

describe('persistSource: a copy this browser has no room for', () => {
	const full = () =>
		vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
			throw new DOMException('full', 'QuotaExceededError')
		})
	const asks = () => {
		const e = new Event('beforeunload', { cancelable: true })
		window.dispatchEvent(e)
		return e.defaultPrevented
	}
	const left = () => Object.keys(localStorage).filter((k) => k.includes(':unsaved:')).length
	const held = (p: { copies: { list: readonly { value: unknown }[] } }) => p.copies.list.map((c) => JSON.stringify(c.value))
	/** Another tab saves `text` as a's page over what the store has. */
	const theirs = async (store: Store, text: string) => {
		const other = persist(store)
		await other.ready
		other.source.setBody('a', doc(text))
		await other.flush()
		other.stop()
	}
	afterEach(() => {
		vi.restoreAllMocks()
		for (const p of open) p.clear()
	})

	it('the other version of a page changed in two tabs', async () => {
		const store = new Store()
		const p = persist(store)
		await p.ready
		p.source.setBody('a', doc('first'))
		await p.flush()
		p.source.setBody('a', doc('mine'))
		await theirs(store, 'theirs')
		const room = full()
		await p.flush()
		expect(store.text()).toContain('mine')
		expect([held(p).length, held(p)[0], asks(), p.unsaved]).toEqual([1, expect.stringContaining('theirs'), true, false])
		room.mockRestore()
		await vi.advanceTimersByTimeAsync(5000)
		expect([asks(), held(p).length]).toEqual([false, 1])
	})
	it('and closed all the same, before the save got there: the next visit makes the copy', async () => {
		const store = new Store()
		const p = persist(store)
		await p.ready
		p.source.setBody('a', doc('first'))
		await p.flush()
		p.source.setBody('a', doc('mine'))
		await theirs(store, 'theirs')
		const set = Storage.prototype.setItem
		const room = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, k: string, v: string) {
			if (k.includes(':copy:')) throw new DOMException('full', 'QuotaExceededError')
			set.call(this, k, v)
		})
		const save = vi.spyOn(store, 'save').mockRejectedValue(new Error('no'))
		await p.flush().catch(() => {})
		expect(held(p)).toEqual([expect.stringContaining('theirs')])
		window.dispatchEvent(new Event('pagehide'))
		const entries = Object.entries(localStorage)
		p.copies.discard()
		p.stop()
		localStorage.clear()
		room.mockRestore()
		save.mockRestore()
		for (const [k, v] of entries) localStorage.setItem(k, v)
		const next = persist(store)
		await next.flush()
		expect(store.text()).toContain('mine')
		expect(held(next)).toEqual([expect.stringContaining('theirs')])
	})
	it('the store’s page, where one was typed before it answered', async () => {
		const store = new Store()
		await theirs(store, 'theirs')
		full()
		const src = source()
		src.setBody('a', doc('the seed’s'))
		const p = persist(store, {}, src)
		p.source.setBody('a', doc('early'))
		await p.ready
		expect([held(p).length, held(p)[0], asks()]).toEqual([1, expect.stringContaining('theirs'), true])
	})
	it('what a closed tab left stays where it is until the copy is stored, or discarded', async () => {
		for (const how of ['room', 'discard']) {
			const store = new Store()
			await theirs(store, 'first')
			const p = persist(store)
			await p.ready
			store.dead = true
			p.source.setBody('a', doc('last words'))
			await close(p)
			store.dead = false
			await vi.advanceTimersByTimeAsync(10)
			// Another device saved the page later.
			const json = JSON.parse(store.json!) as { bodies: Record<string, unknown>; at: number; by: string }
			store.json = JSON.stringify({ ...json, bodies: { a: doc('theirs') }, at: Date.now() + 3_600_000, by: 'other' })
			const room = full()
			const next = persist(store)
			await next.ready
			expect([how, held(next).length, held(next)[0], asks(), left()]).toEqual([how, 1, expect.stringContaining('last words'), true, 1])
			// A save of something else leaves it there too.
			next.source.write([{ row: 'b', field: 'name', value: 'x' }])
			await next.flush()
			expect([held(next).length, left()]).toEqual([1, 1])
			if (how === 'room') {
				room.mockRestore()
				await vi.advanceTimersByTimeAsync(5000)
			} else {
				next.copies.discard(next.copies.list[0].name)
				room.mockRestore()
			}
			expect([how, held(next).length, asks(), left()]).toEqual([how, how === 'room' ? 1 : 0, false, 0])
			await close(next)
			await next.clear()
		}
	})
	it('starting again doesn’t, and data that can’t be opened stays as it is', () => {
		localStorage.setItem('app', '{bad')
		const p = local()
		full()
		expect([p.startAgain(), p.unreadable, p.copies.list.length, localStorage.getItem('app')]).toEqual([false, 'damaged', 0, '{bad'])
	})
})
