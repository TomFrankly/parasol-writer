import { afterEach, describe, expect, it, vi } from 'vitest'
import { MemorySource, type MemoryRow } from './memory.svelte'
import { persistSource, type StorageLike } from './persist.svelte'
import type { Field, SourceChange } from '../core/model'

const fields: Field[] = [
	{ id: 'name', name: 'Name', type: 'text', primary: true },
	{ id: 'caught', name: 'Caught', type: 'checkbox' },
]
const seed = (): MemoryRow[] => ['a', 'b', 'c'].map((id) => ({ id, values: { name: id.toUpperCase(), caught: false } }))
const make = () => new MemorySource(structuredClone(fields), seed())

class MapStorage implements StorageLike {
	map = new Map<string, string>()
	getItem(k: string) {
		return this.map.get(k) ?? null
	}
	setItem(k: string, v: string) {
		this.map.set(k, v)
	}
	removeItem(k: string) {
		this.map.delete(k)
	}
}

describe('persistSource', () => {
	it('saves edits and restores them over the seed on the next load', () => {
		const storage = new MapStorage()
		const first = persistSource(make(), { key: 'dex', storage })
		expect(first.restored).toBe(false)
		first.source.write([{ row: 'b', field: 'caught', value: true }])
		const id = first.source.addRow()
		first.source.write([{ row: id, field: 'name', value: 'New' }])
		first.source.setBody('a', { type: 'doc' })
		first.source.addField('text', 'Notes')

		const again = persistSource(make(), { key: 'dex', storage })
		expect(again.restored).toBe(true)
		expect(again.error).toBe(null)
		expect(again.source.cell('b', 'caught').value).toBe(true)
		expect(again.source.rows).toEqual(['a', 'b', 'c', id])
		expect(again.source.cell(id, 'name').value).toBe('New')
		expect(again.source.body('a')).toEqual({ type: 'doc' })
		expect(again.source.fields.map((f) => f.name)).toEqual(['Name', 'Caught', 'Notes'])
		// Restoring isn't an edit: nothing to undo.
		expect(again.source.canUndo).toBe(false)
	})

	it('with `only`, saves just those fields and lays them over a new seed by id', () => {
		const storage = new MapStorage()
		const first = persistSource(make(), { key: 'dex', storage, only: ['caught'] })
		first.source.write([
			{ row: 'c', field: 'caught', value: true },
			{ row: 'c', field: 'name', value: 'Renamed' },
		])
		expect(JSON.parse(storage.getItem('dex')!).rows).toEqual([
			{ id: 'a', values: { caught: false } },
			{ id: 'b', values: { caught: false } },
			{ id: 'c', values: { caught: true } },
		])
		// The next visit's seed has new data (and a new row); the saved field still applies.
		const next = new MemorySource(structuredClone(fields), [...seed(), { id: 'd', values: { name: 'D', caught: false } }])
		next.data[2].values.name = 'Fresh C'
		const again = persistSource(next, { key: 'dex', storage, only: ['caught'] })
		expect(again.source.cell('c', 'caught').value).toBe(true)
		expect(again.source.cell('c', 'name').value).toBe('Fresh C')
		expect(again.source.rows).toEqual(['a', 'b', 'c', 'd'])
	})

	it('with `only`, rows fetched later get their saved values, and a save before they land keeps them', () => {
		const storage = new MapStorage()
		const first = persistSource(make(), { key: 'dex', storage, only: ['caught'] })
		first.source.write([{ row: 'b', field: 'caught', value: true }])
		// The next visit starts empty and the rows arrive later.
		const again = persistSource(new MemorySource(structuredClone(fields), []), { key: 'dex', storage, only: ['caught'] })
		expect(again.source.rows).toEqual([])
		again.save() // a save before the fetch lands
		expect(JSON.parse(storage.getItem('dex')!).rows).toContainEqual({ id: 'b', values: { caught: true } })
		again.source.load(seed())
		expect(again.source.cell('b', 'caught').value).toBe(true)
		expect(again.source.cell('a', 'caught').value).toBe(false)
		expect(again.source.canUndo).toBe(false)
	})

	it('migrates data saved by an older version, and drops it without migrate', () => {
		const storage = new MapStorage()
		// Version 1 kept caught as 'yes' / 'no' text.
		storage.setItem('dex', JSON.stringify({ v: 1, rows: [{ id: 'a', values: { name: 'A', caught: 'yes' } }] }))
		const migrate = vi.fn((saved: unknown, from: number) => {
			const old = saved as { rows: MemoryRow[] }
			expect(from).toBe(1)
			return { rows: old.rows.map((r) => ({ id: r.id, values: { ...r.values, caught: r.values.caught === 'yes' } })) }
		})
		const p = persistSource(make(), { key: 'dex', version: 2, migrate, storage })
		expect(migrate).toHaveBeenCalledOnce()
		expect(p.restored).toBe(true)
		expect(p.source.rows).toEqual(['a'])
		expect(p.source.cell('a', 'caught').value).toBe(true)
		// The next save writes the new version.
		p.source.write([{ row: 'a', field: 'name', value: 'Ay' }])
		expect(JSON.parse(storage.getItem('dex')!).v).toBe(2)

		storage.setItem('old', JSON.stringify({ v: 1, rows: [] }))
		const dropped = persistSource(make(), { key: 'old', version: 2, storage })
		expect(dropped.restored).toBe(false)
		expect(dropped.source.rows).toEqual(['a', 'b', 'c'])
	})

	it('hands unversioned data to migrate as version 0', () => {
		const storage = new MapStorage()
		storage.setItem('caught', JSON.stringify(['b']))
		const p = persistSource(make(), {
			key: 'caught',
			only: ['caught'],
			storage,
			migrate: (saved, from) => (from === 0 && Array.isArray(saved) ? { rows: saved.map((id: string) => ({ id, values: { caught: true } })) } : null),
		})
		expect(p.source.cell('b', 'caught').value).toBe(true)
		expect(p.source.cell('a', 'caught').value).toBe(false)
	})

	it('copes with storage that throws or is blocked', async () => {
		const broken: StorageLike = {
			getItem: () => {
				throw new Error('SecurityError')
			},
			setItem: () => {
				throw new Error('QuotaExceededError')
			},
			removeItem: () => {
				throw new Error('SecurityError')
			},
		}
		const onError = vi.fn()
		const p = persistSource(make(), { key: 'dex', storage: broken, onError })
		expect(p.restored).toBe(false)
		expect(p.source.rows).toEqual(['a', 'b', 'c'])
		expect((p.error as Error).message).toBe('SecurityError')
		// Edits still work in memory; the failure is reported once, not on every change. What's there couldn't be
		// read, so nothing is written over it, and that stays the error (told once the app has `p` to act on).
		await Promise.resolve()
		p.source.write([{ row: 'a', field: 'caught', value: true }])
		p.source.write([{ row: 'b', field: 'caught', value: true }])
		expect(p.source.cell('b', 'caught').value).toBe(true)
		expect(onError).toHaveBeenCalledOnce()
		expect((p.error as Error).message).toBe('SecurityError')
		expect(() => p.clear()).not.toThrow()

		// Bad JSON starts from the seed too.
		const storage = new MapStorage()
		storage.setItem('dex', '{not json')
		const bad = persistSource(make(), { key: 'dex', storage })
		expect(bad.restored).toBe(false)
		expect(bad.error).toBeInstanceOf(SyntaxError)
		expect(bad.source.rows).toEqual(['a', 'b', 'c'])

		// No storage at all (null): nothing is kept, nothing fails.
		const none = persistSource(make(), { key: 'dex', storage: null })
		none.source.write([{ row: 'a', field: 'caught', value: true }])
		expect(none.error).toBe(null)
	})

	it('stops saving after stop, and clear forgets what was saved', () => {
		const storage = new MapStorage()
		const p = persistSource(make(), { key: 'dex', storage })
		p.source.write([{ row: 'a', field: 'caught', value: true }])
		p.clear()
		expect(storage.getItem('dex')).toBe(null)
		p.stop()
		p.source.write([{ row: 'b', field: 'caught', value: true }])
		expect(storage.getItem('dex')).toBe(null)
	})
})

describe('persistSource with a store', () => {
	/** An app's own store (a file, SQLite over IPC) that answers a moment later. */
	const memoryStore = (kept: Record<string, unknown> = {}) => ({
		kept,
		load: vi.fn(async (key: string) => kept[key]),
		save: vi.fn(async (key: string, saved: unknown) => void (kept[key] = structuredClone(saved))),
		remove: vi.fn(async (key: string) => void delete kept[key]),
	})

	it('restores from the store once it answers, and saves there after a quiet moment', async () => {
		vi.useFakeTimers()
		try {
			const store = memoryStore()
			const first = persistSource(make(), { key: 'dex', store })
			await first.ready
			first.source.write([{ row: 'a', field: 'caught', value: true }])
			expect(store.save).not.toHaveBeenCalled()
			await vi.advanceTimersByTimeAsync(300)
			expect(store.save).toHaveBeenCalledTimes(1)
			const second = persistSource(make(), { key: 'dex', store })
			expect(second.restored).toBe(false)
			await second.ready
			expect(second.restored).toBe(true)
			expect(second.source.cell('a', 'caught').value).toBe(true)
			// Restoring isn't a change of its own: nothing is sent back.
			await vi.advanceTimersByTimeAsync(300)
			expect(store.save).toHaveBeenCalledTimes(1)
		} finally {
			vi.useRealTimers()
		}
	})

	it('lays an edit made before the store answered over what the store had', async () => {
		const store = memoryStore({ dex: { v: 1, rows: [{ id: 'a', values: { name: 'Old', caught: false } }], fields } })
		const p = persistSource(make(), { key: 'dex', store })
		p.source.write([{ row: 'b', field: 'caught', value: true }])
		await p.ready
		expect(p.restored).toBe(true)
		expect(p.source.cell('a', 'name').value).toBe('Old')
		expect(p.source.cell('b', 'caught').value).toBe(true)
		await vi.waitFor(() => expect(store.save).toHaveBeenCalled())
		expect((store.kept.dex as { rows: MemoryRow[] }).rows.map((r) => r.id)).toEqual(['a', 'b'])
	})

	it.each([undefined, 'settings', ['caught']] as const)('never saves over a store it couldn’t read (only: %s)', async (only) => {
		const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
		const store = memoryStore({ dex: 'what was there' })
		store.load.mockRejectedValueOnce(new Error('locked'))
		const onError = vi.fn()
		const p = persistSource(make(), { key: 'dex', store, saveAfter: 0, onError, only: only as 'settings' })
		// One edit before the answer, and more after.
		p.source.write([{ row: 'b', field: 'caught', value: true }])
		await p.ready
		expect(p.error).toEqual(new Error('locked'))
		expect(onError).toHaveBeenCalledTimes(1)
		expect(logged).toHaveBeenCalledTimes(1)
		p.source.write([{ row: 'a', field: 'caught', value: true }])
		p.source.updateField('caught', { name: 'Got it' })
		p.save()
		await new Promise((done) => setTimeout(done, 20))
		await expect(p.flush()).rejects.toThrow('locked')
		expect(store.save).not.toHaveBeenCalled()
		expect(store.kept.dex).toBe('what was there')
		// The next visit reads it; forgetting it on purpose lets this one save.
		p.clear()
		p.source.write([{ row: 'c', field: 'caught', value: true }])
		p.source.updateField('caught', { name: 'Caught it' })
		await p.flush()
		expect(store.save).toHaveBeenCalled()
		logged.mockRestore()
	})

	describe('a tab closed before the store confirmed', () => {
		afterEach(() => localStorage.clear())
		const doc = (text: string) => ({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] })
		/** Opens the source, edits it, and closes the tab: nothing sent after `ready` arrives. */
		const visit = async (kept: Record<string, unknown>, edit: (s: MemorySource) => void, more = {}) => {
			const store = memoryStore(kept)
			const p = persistSource(make(), { key: 'dex', store, saveAfter: 60_000, ...more })
			await p.ready
			await p.flush()
			store.save.mockImplementation(() => new Promise(() => {}))
			edit(p.source)
			window.dispatchEvent(new Event('pagehide'))
			p.stop()
		}
		const next = async (kept: Record<string, unknown>, more = {}) => {
			const store = memoryStore(kept)
			const p = persistSource(make(), { key: 'dex', store, saveAfter: 60_000, ...more })
			await p.ready
			await p.flush()
			return { ...p, store }
		}

		it.each(['nothing yet', 'an earlier save'])('keeps what was typed for the next visit, over %s', async (was) => {
			const kept: Record<string, unknown> = {}
			if (was === 'an earlier save') {
				const p = persistSource(make(), { key: 'dex', store: memoryStore(kept) })
				await p.ready
				p.source.setBody('a', doc('Before'))
				p.source.setBody('b', doc('Untouched'))
				await p.flush()
				p.stop()
			}
			let added = ''
			await visit(kept, (s) => {
				s.setBody('a', doc('Last words'))
				s.write([{ row: 'b', field: 'caught', value: true }])
				s.removeRows(['c'])
				added = s.addRow(0)
				s.updateField('caught', { name: 'Got it' })
			})
			const { source, store } = await next(kept)
			expect(source.body('a')).toEqual(doc('Last words'))
			expect(source.cell('b', 'caught').value).toBe(true)
			if (was === 'an earlier save') expect(source.body('b')).toEqual(doc('Untouched'))
			expect(source.rows).toEqual([added, 'a', 'b'])
			expect(source.fields.find((f) => f.id === 'caught')?.name).toBe('Got it')
			// The store has it now, so nothing stays behind.
			expect((store.kept.dex as { rows: MemoryRow[] }).rows).toHaveLength(3)
			expect(Object.keys(localStorage)).toEqual([])
		})

		it('keeps only the rows that changed, not the whole source', async () => {
			await visit({}, (s) => s.setBody('a', doc('Last words')))
			expect(JSON.parse(localStorage.getItem(Object.keys(localStorage)[0])!).map((c: { id: string }) => c.id)).toEqual(['row:a'])
		})

		it('never goes over a later save, and is kept as a copy', async () => {
			const kept: Record<string, unknown> = {}
			await visit(kept, (s) => s.setBody('a', doc('Older')))
			const left = { ...localStorage }
			// Another tab, open all along, saved the same page after this one closed.
			localStorage.clear()
			const other = persistSource(make(), { key: 'dex', store: memoryStore(kept) })
			await other.ready
			await new Promise((done) => setTimeout(done, 5))
			other.source.setBody('a', doc('Newer'))
			await other.flush()
			other.stop()
			for (const [k, v] of Object.entries(left)) localStorage.setItem(k, v)
			const { source, copies } = await next(kept)
			expect(source.body('a')).toEqual(doc('Newer'))
			expect(copies.list.map((c) => [c.of, c.label, c.why, (c.value as { body: unknown }).body])).toEqual([['a', 'A', 'changed', doc('Older')]])
			copies.discard()
			expect(Object.keys(localStorage)).toEqual([])
		})

		it('stays for a later visit when the store can’t be read', async () => {
			const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
			const kept: Record<string, unknown> = {}
			await visit(kept, (s) => s.setBody('a', doc('Last words')))
			const store = memoryStore(kept)
			store.load.mockRejectedValueOnce(new Error('locked'))
			const p = persistSource(make(), { key: 'dex', store })
			await p.ready
			p.source.setBody('a', doc('Typed over the seed'))
			window.dispatchEvent(new Event('pagehide'))
			p.stop()
			expect((await next(kept)).source.body('a')).toEqual(doc('Last words'))
			logged.mockRestore()
		})

		it('works with only some fields, and with only the settings', async () => {
			const some: Record<string, unknown> = {}
			await visit(some, (s) => s.write([{ row: 'b', field: 'caught', value: true }]), { only: ['caught'] })
			const { source } = await next(some, { only: ['caught'] })
			expect(source.cell('b', 'caught').value).toBe(true)
			expect(source.cell('a', 'name').value).toBe(make().cell('a', 'name').value)
			const settings: Record<string, unknown> = {}
			await visit(settings, (s) => s.updateField('caught', { name: 'Got it' }), { only: 'settings' })
			const again = await next(settings, { only: 'settings' })
			expect(again.source.fields.find((f) => f.id === 'caught')?.name).toBe('Got it')
			expect(settings.dex).toMatchObject({ settings: { caught: { name: 'Got it' } } })
		})
	})

	describe('flush', () => {
		/** A store whose saves wait to be let through. */
		const slowStore = () => {
			const waiting: { done: () => void; fail: (e: Error) => void }[] = []
			const save = vi.fn((_key: string, _saved: unknown) => new Promise<void>((done, fail) => void waiting.push({ done, fail })))
			return { load: vi.fn(async () => undefined), save, waiting }
		}
		const settled = (p: Promise<void>) => {
			const state = { now: 'waiting' }
			p.then(
				() => (state.now = 'kept'),
				() => (state.now = 'failed'),
			)
			return state
		}
		const check = (p: { source: MemorySource }, row: string) => p.source.write([{ row, field: 'caught', value: true }])
		const later = () => new Promise((done) => setTimeout(done))

		it('sends the change still waiting for a quiet moment, and settles once the store has it', async () => {
			const store = slowStore()
			const p = persistSource(make(), { key: 'dex', store, saveAfter: 60_000 })
			await p.ready
			check(p, 'a')
			const state = settled(p.flush())
			await vi.waitFor(() => expect(store.save).toHaveBeenCalledTimes(1))
			await later()
			expect(state.now).toBe('waiting')
			// One more made meanwhile goes too: the page is about to leave.
			check(p, 'b')
			store.waiting[0].done()
			await vi.waitFor(() => expect(store.save).toHaveBeenCalledTimes(2))
			expect(state.now).toBe('waiting')
			store.waiting[1].done()
			await vi.waitFor(() => expect(state.now).toBe('kept'))
			expect((store.save.mock.calls[1][1] as { rows: MemoryRow[] }).rows.filter((r) => r.values.caught).map((r) => r.id)).toEqual(['a', 'b'])
		})

		it('waits for a save already on its way, and sends nothing when nothing changed', async () => {
			const store = slowStore()
			const p = persistSource(make(), { key: 'dex', store })
			await p.flush()
			expect(store.save).not.toHaveBeenCalled()
			check(p, 'a')
			p.save()
			const state = settled(p.flush())
			await later()
			expect(state.now).toBe('waiting')
			store.waiting[0].done()
			await vi.waitFor(() => expect(state.now).toBe('kept'))
			expect(store.save).toHaveBeenCalledTimes(1)
		})

		it('waits for the store to answer first', async () => {
			const store = memoryStore()
			const p = persistSource(make(), { key: 'dex', store })
			check(p, 'b')
			await p.flush()
			expect((store.kept.dex as { rows: MemoryRow[] }).rows.find((r) => r.id === 'b')?.values.caught).toBe(true)
		})

		it.each([undefined, 'settings' as const])('rejects when the store fails, reports it as any save does, and sends again on the next call (only: %s)', async (only) => {
			const store = memoryStore()
			const onError = vi.fn()
			const p = persistSource(make(), { key: 'dex', store, onError, saveAfter: 60_000, only })
			await p.ready
			store.save.mockRejectedValueOnce(new Error('offline'))
			p.source.updateField('name', { name: 'Title' })
			await expect(p.flush()).rejects.toThrow('offline')
			expect(p.error).toBeInstanceOf(Error)
			expect(onError).toHaveBeenCalledTimes(1)
			await p.flush()
			expect(store.save).toHaveBeenCalledTimes(2)
			expect(store.kept.dex).toBeTruthy()
			expect(p.error).toBe(null)
		})

		it('without a store, each change is saved already: it only says when that failed', async () => {
			const storage = new MapStorage()
			const p = persistSource(make(), { key: 'dex', storage })
			check(p, 'a')
			await p.flush()
			const full = vi.spyOn(storage, 'setItem').mockImplementation(() => {
				throw new Error('full')
			})
			check(p, 'b')
			await expect(p.flush()).rejects.toThrow('full')
			full.mockRestore()
			await p.flush()
			expect(storage.getItem('dex')).toContain('"id":"b","values":{"name":"B","caught":true}')
		})
	})
})

describe('MemorySource change events name rows and fields', () => {
	const watch = (s: MemorySource) => {
		const seen: SourceChange[] = []
		s.subscribe((c) => seen.push(c))
		return seen
	}

	it('an update names the row and the fields whose values changed', () => {
		const s = make()
		const seen = watch(s)
		s.write([
			{ row: 'b', field: 'caught', value: true },
			{ row: 'c', field: 'caught', value: false }, // already false: no change
		])
		expect(seen.at(-1)!.changes).toEqual([{ row: 'b', kind: 'update', fields: ['caught'] }])
		s.writeText([{ row: 'a', field: 'name', text: 'Ay' }])
		expect(seen.at(-1)!.changes).toEqual([{ row: 'a', kind: 'update', fields: ['name'] }])
		// Existing subscribers keep their shape: no `outside`, no `rows` for an edit.
		expect(seen.at(-1)!.outside).toBeUndefined()
		expect(seen.at(-1)!.rows).toBeUndefined()
	})

	it('an add names the new row and the fields given values in the same step', () => {
		const s = make()
		const seen = watch(s)
		let id = ''
		s.transact('Catch', () => {
			id = s.addRow()
			s.write([{ row: id, field: 'name', value: 'New' }])
		})
		expect(seen).toHaveLength(1)
		expect(seen[0].changes).toEqual([{ row: id, kind: 'add', fields: ['name'] }])
	})

	it('a remove names the rows, and an add removed in the same step is nothing', () => {
		const s = make()
		const seen = watch(s)
		s.removeRows(['a', 'c'])
		expect(seen.at(-1)!.changes).toEqual([
			{ row: 'a', kind: 'remove', fields: [] },
			{ row: 'c', kind: 'remove', fields: [] },
		])
		s.transact('Try', () => {
			const id = s.addRow()
			s.removeRows([id])
		})
		expect(seen.at(-1)!.changes).toEqual([])
	})

	it('a bulk edit names every row; undo and redo name what they put back', () => {
		const s = make()
		const seen = watch(s)
		s.write(['a', 'b', 'c'].map((row) => ({ row, field: 'caught', value: true })), 'Mark all')
		expect(seen.at(-1)!.changes!.map((c) => [c.row, c.kind, c.fields])).toEqual([
			['a', 'update', ['caught']],
			['b', 'update', ['caught']],
			['c', 'update', ['caught']],
		])
		s.undo()
		expect(seen.at(-1)!.changes!.map((c) => c.row)).toEqual(['a', 'b', 'c'])
		s.removeRows(['b'])
		s.undo()
		expect(seen.at(-1)!.changes).toEqual([{ row: 'b', kind: 'add', fields: ['name', 'caught'] }])
		s.redo()
		expect(seen.at(-1)!.changes).toEqual([{ row: 'b', kind: 'remove', fields: [] }])
	})

	it('says when fields or the order changed, and diffs data loaded from outside', () => {
		const s = make()
		const seen = watch(s)
		s.moveRows(['a'], 2)
		expect(seen.at(-1)).toMatchObject({ order: true, changes: [] })
		s.removeField('caught')
		expect(seen.at(-1)!.fields).toBe(true)
		expect(seen.at(-1)!.changes!.map((c) => c.row).sort()).toEqual(['a', 'b', 'c'])
		s.load([
			{ id: 'b', values: { name: 'B2' } },
			{ id: 'z', values: { name: 'Z' } },
		])
		const c = seen.at(-1)!
		expect(c.outside).toBe(true)
		expect(c.changes).toEqual(
			expect.arrayContaining([
				{ row: 'a', kind: 'remove', fields: [] },
				{ row: 'c', kind: 'remove', fields: [] },
				{ row: 'z', kind: 'add', fields: ['name'] },
				{ row: 'b', kind: 'update', fields: ['name'] },
			]),
		)
	})

	it('a page edit names its row with body', () => {
		const s = make()
		const seen = watch(s)
		s.setBody('a', { type: 'doc' })
		expect(seen.at(-1)).toEqual({ rows: ['a'], step: 'none', changes: [{ row: 'a', kind: 'update', fields: [], body: true }] })
	})
})

describe('a source that reads its pages when they open', () => {
	class LatePages extends MemorySource {
		loadBody = async () => {}
	}
	class SaysLoaded extends MemorySource {
		bodyLoaded = () => false
	}
	const late = [new LatePages(fields, seed()), new SaysLoaded(fields, seed())]

	it('is refused before anything is read or saved, as a page not loaded would be saved as deleted', () => {
		const storage = new MapStorage()
		const kept = JSON.stringify({ v: 1, rows: seed(), fields, bodies: { a: { type: 'doc' } } })
		storage.setItem('late', kept)
		for (const source of late) {
			expect(() => persistSource(source, { key: 'late', storage })).toThrow(/key "late".*reads its pages when they open/)
			expect(() => persistSource(source, { key: 'late', storage, only: ['caught'] })).toThrow(/reads its pages/)
			source.write([{ row: 'a', field: 'caught', value: true }])
		}
		expect(storage.getItem('late')).toBe(kept)
	})

	it("is taken with only: 'settings', which keeps no pages", () => {
		for (const source of late) expect(() => persistSource(source, { key: 'late', storage: new MapStorage(), only: 'settings' })).not.toThrow()
	})
})
