// How QuerySource saves: refused or not reached, pages changed in two places, signing out, and what earlier versions of the kit left.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { KeptCopies, SaveRefused } from '@parasolui/ui/unsaved'
import type { Edit, Field, Value } from '../core/model'
import type { PictureValue } from '../core/picture'
import { QuerySource, type QuerySourceOptions, type QueryTransport } from './query.svelte'

const FIELDS: Field[] = [
	{ id: 'name', name: 'Name', type: 'text', primary: true },
	{ id: 'note', name: 'Note', type: 'text' },
]
const page = (...texts: string[]) => ({ type: 'doc', content: texts.map((text) => ({ type: 'paragraph', content: [{ type: 'text', text }] })) })
const copy = <T>(v: T): T => (v === undefined ? v : JSON.parse(JSON.stringify(v)))
type Row = Record<string, Value>

/** A database; `fail` is what its next saves throw, `ms` how long each takes. */
const database = () => {
	const db = { rows: new Map<string, Row>(['a', 'b'].map((id) => [id, { name: id.toUpperCase() }])), pages: new Map<string, unknown>(), fail: null as unknown, ms: 0, writes: [] as Edit[][], reads: 0 }
	const save = async (apply: () => void) => {
		if (db.ms) await new Promise((r) => setTimeout(r, db.ms))
		if (db.fail) throw db.fail
		apply()
	}
	const rows = (ids: string[]) => ids.filter((id) => db.rows.has(id)).map((id) => ({ id, values: copy(db.rows.get(id)!) }))
	const transport: QueryTransport = {
		query: async () => ({ total: db.rows.size, windows: [{ rows: rows([...db.rows.keys()]) }], labels: {} }) as never,
		records: async ({ ids, body }) => (db.reads++, { rows: rows(ids), labels: {}, ...(body ? { bodies: Object.fromEntries(ids.map((id) => [id, copy(db.pages.get(id) ?? null)])) } : {}) }),
		write: async ({ edits }) => {
			const sent = copy(edits)
			db.writes.push(sent)
			await save(() => sent.forEach((e) => db.rows.has(e.row) && db.rows.set(e.row, { ...db.rows.get(e.row), [e.field]: e.value ?? null })))
			return { rows: rows([...new Set(sent.map((e) => e.row))]), labels: {} }
		},
		saveBody: ({ row, doc }) => {
			const sent = copy(doc)
			return save(() => db.pages.set(row, sent))
		},
	}
	return { db, transport }
}
const open: QuerySource[] = []
const start = async (transport: QueryTransport, options: QuerySourceOptions = {}) => {
	const s = new QuerySource('app', structuredClone(FIELDS), transport, options)
	open.push(s)
	s.want(0, 10)
	await vi.advanceTimersByTimeAsync(0)
	await s.loadBody('a')
	return s
}
const pass = (ms = 0) => vi.advanceTimersByTimeAsync(ms)
const asks = () => {
	const e = new Event('beforeunload', { cancelable: true })
	window.dispatchEvent(e)
	return e.defaultPrevented
}
const name = (row: string, value: string): Edit[] => [{ row, field: 'name', value }]

beforeEach(() => {
	localStorage.clear()
	vi.useFakeTimers()
})
afterEach(() => {
	for (const s of open.splice(0)) (s.stop(), s.copies.discard())
	vi.useRealTimers()
})

describe('a save that is refused, or didn’t get there', () => {
	it('counts every change as unsaved from the moment it’s made, also one that waits behind another', async () => {
		const later = () => new Promise<void>((r) => setTimeout(r, 1000))
		type Way = [string, (s: QuerySource, n: number) => unknown]
		const ways: Way[] = [
			['a value', (s, n) => s.write(name('a', `v${n}`))],
			['a page', (s, n) => s.setBody('a', page(`v${n}`))],
			['a property', (s, n) => s.updateField!('name', { name: `v${n}` })],
			['a picture', (s) => s.putImage!('a', 'note', null)],
		]
		for (const [what, change] of ways) {
			const { db, transport } = database()
			db.ms = 1000
			const s = await start({ ...transport, saveField: later, putImage: async () => (await later(), null) })
			expect([what, s.unsaved, asks()]).toEqual([what, false, false])
			void change(s, 1)
			expect([what, s.unsaved, asks()]).toEqual([what, true, true])
			// The first is on its way, and the second waits for it.
			await pass(700)
			void change(s, 2)
			expect([what, s.unsaved, asks()]).toEqual([what, true, true])
			// The first is answered: the second still counts.
			await pass(700)
			expect([what, s.unsaved, asks()]).toEqual([what, true, true])
			await pass(20_000)
			expect([what, s.unsaved, asks(), s.error]).toEqual([what, false, false, null])
			s.stop()
		}
	})

	it('keeps a value that didn’t get there on screen, and sends it until it does', async () => {
		const { db, transport } = database()
		const s = await start(transport)
		db.fail = new Error('offline')
		s.write(name('a', 'Plan'))
		await pass(100)
		expect([s.cell('a', 'name').value, s.error, s.unsaved, asks()]).toEqual(['Plan', "Couldn't save: offline", true, true])
		db.fail = null
		await pass(1000)
		expect([db.rows.get('a')!.name, s.error, s.unsaved, asks()]).toEqual(['Plan', null, false, false])
		s.undo()
		await pass()
		expect(db.rows.get('a')!.name).toBe('A')
	})
	it.each(['SaveRefused', 'false'])('takes a refused value back (%s), and keeps it as a copy', async (how) => {
		const { db, transport } = database()
		const s = await start(how === 'false' ? { ...transport, write: async (w) => (db.fail ? false : transport.write!(w)) } : transport)
		s.write(name('a', 'Fine'))
		await pass()
		db.fail = new SaveRefused('Not allowed')
		s.write(name('a', 'Refused'))
		await pass()
		expect(s.cell('a', 'name').value).toBe('Fine')
		expect(s.error).toMatch(/Couldn't save/)
		expect(s.copies.list).toMatchObject([{ of: 'a', label: 'Fine', why: 'refused', value: { values: { name: 'Refused' } } }])
		db.fail = null
		// Undo takes back the edit before, not the refused one.
		s.undo()
		await pass(60_000)
		expect([db.rows.get('a')!.name, s.canUndo, s.error]).toEqual(['A', false, null])
	})
	it('a refused page stays on screen, with a copy, and isn’t sent again until it changes', async () => {
		const { db, transport } = database()
		const s = await start(transport)
		db.fail = new SaveRefused('Too long')
		s.setBody('a', page('text'))
		await pass(5000)
		expect(s.body('a')).toEqual(page('text'))
		expect([s.error, s.unsaved, s.copies.list[0].why]).toEqual(["Couldn't save: Too long", false, 'refused'])
		db.fail = null
		s.setBody('a', page('tex'))
		await pass(5000)
		expect([db.pages.get('a'), s.error]).toEqual([page('tex'), null])
	})
	it('what’s typed over a refused page, and left by a tab that closed, goes in', async () => {
		const { db, transport } = database()
		db.pages.set('a', page('first'))
		const s = await start(transport, { keepUnsaved: 'k' })
		db.fail = new SaveRefused('Too long')
		s.setBody('a', page('too long'))
		await pass(1000)
		db.fail = new Error('offline')
		s.setBody('a', page('shorter'))
		window.dispatchEvent(new Event('pagehide'))
		s.stop()
		await pass(100)
		db.fail = null
		const next = await start(transport, { keepUnsaved: 'k' })
		expect(db.pages.get('a')).toEqual(page('shorter'))
		expect(next.copies.list.map((c) => c.why)).toEqual(['refused'])
	})
	it('sends one request at a time, each value as it is by then', async () => {
		const { db, transport } = database()
		const s = await start(transport)
		db.ms = 100
		for (const v of ['1', '12', '123']) s.write(name('a', v))
		s.write(name('b', 'x'))
		expect(db.writes).toHaveLength(1)
		await pass(500)
		expect(db.writes.map((w) => w.map((e) => e.value))).toEqual([['1'], ['123', 'x']])
		expect([db.rows.get('a')!.name, db.rows.get('b')!.name]).toEqual(['123', 'x'])
	})
	it('one request never answered doesn’t hold up other values', async () => {
		const { db, transport } = database()
		let first = true
		const s = await start({ ...transport, write: (w) => (first ? ((first = false), new Promise(() => {})) : transport.write!(w)) })
		s.write(name('a', 'lost'))
		s.write(name('b', 'fine'))
		await pass(16_000)
		expect(db.rows.get('b')!.name).toBe('fine')
		expect(s.unsaved).toBe(true)
	})
	it('a picture and a property’s setting are sent until they’re there', async () => {
		const { transport } = database()
		let down = true
		const got: unknown[] = []
		const take = async (v: unknown) => {
			if (down) throw new Error('offline')
			got.push(v)
			return null as never
		}
		const s = await start({ ...transport, saveField: (w) => take(w.patch), putImage: async (w) => (await take(w.file), 'stored') })
		s.updateField!('name', { name: 'Title' })
		s.updateField!('name', { description: 'What it’s called' })
		void s.putImage!('a', 'note', { src: 'x' } as unknown as PictureValue)
		await pass(100)
		expect([s.error, asks()]).toEqual(['offline', true])
		down = false
		await pass(5000)
		expect(got).toEqual([{ name: 'Title', description: 'What it’s called' }, { src: 'x' }])
		expect([s.cell('a', 'note').value, s.error, asks()]).toEqual(['stored', null, false])
	})
})

describe('changed here and elsewhere', () => {
	it('puts two people’s changes to one page together, and keeps the other version of a block both changed', async () => {
		const { db, transport } = database()
		db.pages.set('a', page('one', 'two'))
		const s = await start(transport)
		s.setBody('a', page('one, mine', 'two'))
		db.pages.set('a', page('one', 'two, theirs'))
		s.refreshBodies(['a'])
		await pass(5000)
		expect(s.body('a')).toEqual(page('one, mine', 'two, theirs'))
		expect(db.pages.get('a')).toEqual(page('one, mine', 'two, theirs'))
		expect(s.copies.list).toEqual([])
		s.setBody('a', page('one, mine again', 'two, theirs'))
		db.pages.set('a', page('one, theirs', 'two, theirs'))
		s.refreshBodies(['a'])
		await pass(5000)
		expect(db.pages.get('a')).toEqual(page('one, mine again', 'two, theirs'))
		expect(s.copies.list).toMatchObject([{ of: 'a', why: 'changed', value: { body: page('one, theirs', 'two, theirs') } }])
	})
	it('looks at a page read a while ago before the first save over it', async () => {
		const { db, transport } = database()
		db.pages.set('a', page('one', 'two'))
		const s = await start(transport)
		await pass(60_000)
		db.pages.set('a', page('one', 'two, from the phone'))
		s.setBody('a', page('one, mine', 'two'))
		await pass(5000)
		expect(db.pages.get('a')).toEqual(page('one, mine', 'two, from the phone'))
		expect(s.body('a')).toEqual(db.pages.get('a'))
		const reads = db.reads
		s.setBody('a', page('one, mine!', 'two, from the phone'))
		await pass(5000)
		expect(db.reads).toBe(reads)
	})
	it('this tab’s own save coming back changes nothing', async () => {
		const { db, transport } = database()
		const s = await start(transport)
		s.setBody('a', page('one'))
		await pass(700)
		s.setBody('a', page('one two'))
		s.refreshBodies(['a'])
		await pass(50)
		expect([s.bodyLoaded('a'), s.body('a')]).toEqual([true, page('one two')])
		await pass(5000)
		expect([db.pages.get('a'), s.copies.list]).toEqual([page('one two'), []])
	})
	it('a row deleted elsewhere while its page is typed in: the words are in a copy', async () => {
		const { transport } = database()
		const s = await start(transport)
		s.setBody('a', page('an hour of work'))
		s.applyChanges([{ row: 'a', op: 'del' }])
		await pass(5000)
		expect(s.copies.list).toMatchObject([{ of: 'a', label: 'A', why: 'gone', value: { body: page('an hour of work') } }])
		expect([s.unsaved, asks()]).toEqual([false, true])
		s.copies.discard()
		expect(asks()).toBe(false)
	})
})

describe('keepUnsaved', () => {
	it('sends what an earlier version of the kit left', async () => {
		const { db, transport } = database()
		db.rows.set('a', { name: 'one' })
		localStorage.setItem('k:unsaved:old', JSON.stringify([
			{ id: 'write:1', at: 1, value: { edits: name('a', 'one'), back: name('a', 'A') } },
			{ id: 'write:2', at: 2, value: { edits: name('a', 'two'), back: name('a', 'one') } },
			{ id: 'body:b', at: 3, value: { body: { row: 'b', doc: page('typed'), had: [null] } } },
		]))
		const s = await start(transport, { keepUnsaved: 'k' })
		expect([db.rows.get('a')!.name, db.pages.get('b')]).toEqual(['two', page('typed')])
		expect([Object.keys(localStorage), s.error]).toEqual([[], null])
	})
	it('a page sent as the tab closed that never got there is kept when the page is another by then', async () => {
		const { db, transport } = database()
		db.pages.set('a', page('theirs'))
		localStorage.setItem('k:unsaved:x', JSON.stringify([{ id: 'body:a', at: 1, value: { body: { row: 'a', doc: page('mine'), had: [page('first'), page('mine')] } } }]))
		const s = await start(transport, { keepUnsaved: 'k' })
		expect(db.pages.get('a')).toEqual(page('theirs'))
		expect(s.copies.list).toMatchObject([{ of: 'a', why: 'changed', value: { body: page('mine') } }])
	})
	it('two closed tabs’ versions of a page go in together, the later one’s words where both have them', async () => {
		const left = (at: number, doc: unknown) => ({ id: 'body:a', at, value: { body: { row: 'a', doc, had: [page('one', 'two'), doc] } } })
		// However far an earlier try got: `there` is what the database has by now.
		for (const there of [page('one', 'two'), page('one, first', 'two, first'), page('one, last', 'two, first')]) {
			localStorage.clear()
			const { db, transport } = database()
			db.pages.set('a', there)
			localStorage.setItem('k:unsaved:x', JSON.stringify([left(1, page('one, first', 'two, first'))]))
			localStorage.setItem('k:unsaved:y', JSON.stringify([left(2, page('one, last', 'two'))]))
			const s = await start(transport, { keepUnsaved: 'k' })
			expect(db.pages.get('a')).toEqual(page('one, last', 'two, first'))
			expect(s.copies.list).toMatchObject([{ of: 'a', why: 'changed', value: { body: page('one, first', 'two, first') } }])
		}
	})
	it('also when the earlier one got there, with its answer lost', async () => {
		const { db, transport } = database()
		db.pages.set('a', page('first'))
		const left = (at: number, text: string, sent: string) => ({ id: 'body:a', at, value: { body: { row: 'a', doc: page(text), had: [null, page(sent)] } } })
		localStorage.setItem('k:unsaved:x', JSON.stringify([left(1, 'first', 'fir')]))
		localStorage.setItem('k:unsaved:y', JSON.stringify([left(2, 'last', 'last')]))
		const s = await start(transport, { keepUnsaved: 'k' })
		expect([JSON.stringify(db.pages.get('a')), s.copies.list]).toEqual([expect.stringContaining('last'), []])
	})
	it('what’s typed over it while it’s on its way goes after it: a page has both, a value has a copy', async () => {
		const { db, transport } = database()
		localStorage.setItem('k:unsaved:x', JSON.stringify([
			{ id: 'body:a', at: 1, value: { body: { row: 'a', doc: page('left'), had: [null, page('left')] } } },
			{ id: 'cell:1', at: 2, value: { edits: name('b', 'left'), back: name('b', 'B'), had: ['B'] } },
		]))
		db.fail = new Error('offline')
		const saves: unknown[] = []
		const saveBody: QueryTransport['saveBody'] = (w) => (saves.push(w), transport.saveBody!(w))
		const s = await start({ ...transport, saveBody }, { keepUnsaved: 'k' })
		;[db.fail, db.ms] = [null, 2000]
		const saving = vi.spyOn(db.pages, 'set')
		const until = async (done: () => boolean) => {
			for (let n = 0; !done() && n < 1000; n++) await pass(100)
		}
		// Each is typed over while the older is on its way, in a request that takes longer than the next one.
		const sent = db.writes.length
		await until(() => !!s.error && saves.length > 1)
		s.setBody('a', page('typed'))
		db.ms = 0
		await pass(1000)
		db.ms = 2000
		await until(() => saving.mock.calls.length > 0)
		await until(() => db.writes.length > sent)
		s.write(name('b', 'typed'))
		db.ms = 0
		await pass(30_000)
		expect([JSON.stringify(db.pages.get('a')), db.rows.get('b')!.name]).toEqual([expect.stringMatching(/left.*typed|typed.*left/), 'typed'])
		expect(s.copies.list).toMatchObject([{ of: 'b', why: 'older', value: { values: { name: 'left' } } }])
	})
	it('and where one of them is refused, the other goes in', async () => {
		for (const [first, last] of [['bad', 'fine'], ['fine', 'bad']]) {
			localStorage.clear()
			const { db, transport } = database()
			const saveBody: QueryTransport['saveBody'] = async (w) => {
				if (JSON.stringify(w.doc).includes('bad')) throw new SaveRefused('Not that one')
				return transport.saveBody!(w)
			}
			for (const [i, text] of [first, last].entries()) localStorage.setItem(`k:unsaved:${i}`, JSON.stringify([{ id: 'body:a', at: i + 1, value: { body: { row: 'a', doc: page(text), had: [null, page(text)] } } }]))
			const s = await start({ ...transport, saveBody }, { keepUnsaved: 'k' })
			expect(db.pages.get('a')).toEqual(page('fine'))
			expect(s.copies.list).toMatchObject([{ of: 'a', why: 'refused', value: { body: page('bad') } }])
		}
	})
	it('what can’t go in is kept: a row deleted since, a value changed since', async () => {
		const { db, transport } = database()
		db.rows.set('a', { name: 'theirs' })
		localStorage.setItem('k:unsaved:x', JSON.stringify([
			{ id: 'cell:1', at: 1, value: { edits: name('a', 'mine'), back: name('a', 'A'), had: ['A'] } },
			{ id: 'body:z', at: 2, value: { body: { row: 'z', doc: page('typed'), had: [null] } } },
		]))
		const s = await start(transport, { keepUnsaved: 'k' })
		expect(db.rows.get('a')!.name).toBe('theirs')
		expect(s.copies.list.map((c) => [c.of, c.why])).toEqual([['z', 'gone'], ['a', 'changed']])
		expect(localStorage.getItem('k:unsaved:x')).toBe(null)
	})
	it('clear() leaves nothing in this browser, and settles once a save on its way is answered', async () => {
		const { db, transport } = database()
		const s = await start(transport, { keepUnsaved: 'k' })
		db.ms = 500
		s.write(name('a', 'private'))
		s.setBody('b', page('private'))
		window.dispatchEvent(new Event('pagehide'))
		localStorage.setItem('k:unsaved:other', JSON.stringify([{ id: 'body:b', at: 1, value: { body: { row: 'b', doc: page('private'), had: [null] } } }]))
		let done = false
		void s.clear().then(() => (done = true))
		await pass(100)
		expect(done).toBe(false)
		await pass(1000)
		expect(done).toBe(true)
		expect([Object.keys(localStorage), s.unsaved, s.error]).toEqual([[], false, null])
	})
})

const full = () =>
	vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
		throw new DOMException('full', 'QuotaExceededError')
	})
/** Refuses any write with a "bad" value in it, whole. */
const picky = (t: QueryTransport): QueryTransport => ({
	...t,
	write: async (w) => {
		const answer = JSON.stringify(w.edits).includes('bad') ? new SaveRefused('Not that one') : null
		if (!answer) return t.write!(w)
		await null
		throw answer
	},
})
const kept = (s: QuerySource) => s.copies.list.map((c) => [c.of, c.why, c.value])
const unsent = () => Object.keys(localStorage).filter((k) => k.includes(':unsaved:')).length

describe('one refused value doesn’t take others with it', () => {
	const edits = (...cells: [string, string, string][]): Edit[] => cells.map(([row, field, value]) => ({ row, field, value }))

	it('in one edit of several rows and values', async () => {
		const { db, transport } = database()
		const s = await start(picky(transport))
		s.write(edits(['a', 'name', 'Plan'], ['a', 'note', 'bad'], ['b', 'name', 'Trip'], ['b', 'note', 'fine']))
		await pass(100)
		expect([db.rows.get('a'), db.rows.get('b')]).toEqual([{ name: 'Plan' }, { name: 'Trip', note: 'fine' }])
		expect([s.cell('a', 'name').value, s.cell('a', 'note').value, s.cell('b', 'note').value]).toEqual(['Plan', null, 'fine'])
		expect(kept(s)).toEqual([['a', 'refused', { values: { note: 'bad' } }]])
		expect([s.error, s.unsaved]).toEqual(["Couldn't save: Not that one", false])
		// Undo takes back what was saved of it, in one step, and redo doesn’t try the refused one again.
		s.undo()
		await pass(100)
		expect([db.rows.get('a'), db.rows.get('b'), s.canUndo, s.error]).toEqual([{ name: 'A' }, { name: 'B', note: null }, false, null])
		s.redo()
		await pass(100)
		expect([db.rows.get('a'), db.rows.get('b'), s.error]).toEqual([{ name: 'Plan' }, { name: 'Trip', note: 'fine' }, null])
	})
	it('in changes that waited for the same save', async () => {
		const { db, transport } = database()
		const s = await start(picky(transport))
		db.ms = 100
		s.write(name('a', 'one'))
		s.write(name('b', 'bad'))
		s.write(edits(['a', 'note', 'two']))
		await pass(100)
		// Refused, and the rest is sent again: a value typed now goes after its older one.
		await pass(1)
		s.write(edits(['a', 'note', 'three']))
		await pass(2000)
		expect([db.rows.get('a'), db.rows.get('b')]).toEqual([{ name: 'one', note: 'three' }, { name: 'B' }])
		expect(db.writes.flat().filter((e) => e.field === 'note').map((e) => e.value)).toEqual(['two', 'three'])
		expect(kept(s)).toEqual([['b', 'refused', { values: { name: 'bad' } }]])
		for (const want of ['two', null]) {
			s.undo()
			await pass(1000)
			expect(db.rows.get('a')!.note).toBe(want)
		}
	})
	it('and the rest is sent again when it doesn’t get there', async () => {
		const { db, transport } = database()
		const s = await start(picky(transport))
		db.fail = new Error('offline')
		s.write(edits(['a', 'name', 'Plan'], ['b', 'name', 'bad'], ['b', 'note', 'fine']))
		await pass(100)
		expect([s.unsaved, asks()]).toEqual([true, true])
		db.fail = null
		await pass(20_000)
		expect([db.rows.get('a'), db.rows.get('b'), s.unsaved]).toEqual([{ name: 'Plan' }, { name: 'B', note: 'fine' }, false])
		expect(kept(s)).toEqual([['b', 'refused', { values: { name: 'bad' } }]])
	})
	it('finds one bad row in a large paste in a few saves', async () => {
		const { db, transport } = database()
		const ids = Array.from({ length: 500 }, (_, i) => `r${i}`)
		for (const id of ids) db.rows.set(id, { name: id })
		const write = vi.fn(picky(transport).write!)
		const s = await start({ ...transport, write })
		s.write(ids.map((row, i) => ({ row, field: 'note', value: i === 333 ? 'bad' : 'ok' })))
		await pass(1000)
		expect(ids.filter((id) => db.rows.get(id)!.note !== 'ok')).toEqual(['r333'])
		expect(write.mock.calls.length).toBeLessThan(25)
	})
	it('in what a closed tab left', async () => {
		const { db, transport } = database()
		const left = (row: string, field: string, value: string, was: Value) => ({ id: `cell:${row}${field}`, at: 1, value: { edits: edits([row, field, value]), back: [{ row, field, value: was }], had: [was] } })
		localStorage.setItem('k:unsaved:x', JSON.stringify([left('a', 'name', 'Plan', 'A'), left('a', 'note', 'bad', null), left('b', 'name', 'Trip', 'B')]))
		const s = await start(picky(transport), { keepUnsaved: 'k' })
		await pass(100)
		expect([db.rows.get('a'), db.rows.get('b')]).toEqual([{ name: 'Plan' }, { name: 'Trip' }])
		expect([kept(s), unsent()]).toEqual([[['a', 'refused', { values: { note: 'bad' } }]], 0])
	})
	it('with an overlay', async () => {
		const { db, transport } = database()
		const s = await start(picky(transport), { overlay: (_, synced) => synced })
		s.write(edits(['a', 'name', 'Plan'], ['a', 'note', 'bad'], ['b', 'name', 'Trip']))
		await pass(100)
		expect([db.rows.get('a'), db.rows.get('b')]).toEqual([{ name: 'Plan' }, { name: 'Trip' }])
		expect([kept(s), s.error]).toEqual([[['a', 'refused', { values: { note: 'bad' } }]], "Couldn't save: Not that one"])
	})
})

describe('a copy there’s no room for', () => {
	afterEach(() => void vi.restoreAllMocks())
	const isHeld = async (s: QuerySource, copies: unknown[]) => {
		expect(kept(s)).toEqual(copies)
		expect([s.atRisk, asks(), s.error]).toEqual([true, true, expect.stringContaining('no room')])
		vi.restoreAllMocks()
		await pass(5000)
		expect([s.atRisk, asks(), /no room/.test(s.error ?? ''), new Set(new KeptCopies('k').list.map((c) => c.of))]).toEqual([false, false, false, new Set(copies.map((c) => (c as string[])[0]))])
	}
	it('is shown, and closing asks: a refused value, a refused page, a deleted row, a page changed elsewhere', async () => {
		const { db, transport } = database()
		db.pages.set('b', page('first'))
		const s = await start(picky(transport), { keepUnsaved: 'k' })
		await s.loadBody('b')
		full()
		s.write(name('a', 'bad'))
		db.fail = new SaveRefused('Too long')
		s.setBody('a', page('long'))
		await pass(1000)
		db.fail = null
		s.setBody('b', page('mine'))
		db.pages.set('b', page('theirs'))
		s.refreshBodies(['b'])
		await pass()
		s.setBody('a', page('more'))
		s.applyChanges([{ row: 'a', op: 'del' }])
		await pass(1000)
		await isHeld(s, [
			['a', 'refused', { values: { name: 'bad' } }],
			['a', 'refused', { body: page('long') }],
			['b', 'changed', { body: page('theirs') }],
			['a', 'gone', { body: page('more') }],
		])
	})
	it('of what a closed tab left: it stays where it was until the copy is stored', async () => {
		const { db, transport } = database()
		db.rows.set('b', { name: 'theirs' })
		db.pages.set('b', page('theirs'))
		localStorage.setItem('k:unsaved:x', JSON.stringify([
			{ id: 'cell:1', at: 1, value: { edits: name('a', 'bad'), back: name('a', 'A'), had: ['A'] } },
			{ id: 'cell:2', at: 2, value: { edits: name('b', 'mine'), back: name('b', 'B'), had: ['B'] } },
			{ id: 'cell:3', at: 3, value: { edits: name('y', 'mine'), back: name('y', 'Y'), had: ['Y'] } },
			{ id: 'body:z', at: 4, value: { body: { row: 'z', doc: page('typed'), had: [null] } } },
			{ id: 'body:b', at: 5, value: { body: { row: 'b', doc: page('typed'), had: [page('first')] } } },
			{ id: 'body:a', at: 6, value: { body: { row: 'a', doc: page('fine'), had: [null] } } },
		]))
		full()
		const s = await start(picky(transport), { keepUnsaved: 'k' })
		await pass(100)
		expect(unsent()).toBe(1)
		expect(db.pages.get('a')).toEqual(page('fine'))
		await isHeld(s, [
			['z', 'gone', { body: page('typed') }],
			['b', 'changed', { body: page('typed') }],
			['b', 'changed', { values: { name: 'mine' } }],
			['y', 'gone', { values: { name: 'mine' } }],
			['a', 'refused', { values: { name: 'bad' } }],
		])
		expect(unsent()).toBe(0)
	})
	it('of what was typed here: kept as the tab was hidden, it stays until the copy is stored', async () => {
		const { db, transport } = database()
		const s = await start(picky(transport), { keepUnsaved: 'k' })
		db.ms = 100
		s.write(name('a', 'bad'))
		s.setBody('b', page('typed'))
		window.dispatchEvent(new Event('pagehide'))
		expect(unsent()).toBe(1)
		full()
		s.applyChanges([{ row: 'b', op: 'del' }])
		await pass(1000)
		expect([s.copies.unkept, JSON.stringify(localStorage)]).toEqual([true, expect.stringMatching(/bad.*typed/)])
		vi.restoreAllMocks()
		await pass(5000)
		expect([s.copies.unkept, unsent(), new KeptCopies('k').list.length]).toEqual([false, 0, 2])
	})
	it('and what was typed over it since stays with it', async () => {
		const { db, transport } = database()
		const s = await start({ ...picky(transport), write: async (w) => (await new Promise((r) => setTimeout(r, 100)), picky(transport).write!(w)) }, { keepUnsaved: 'k' })
		s.write([...name('a', 'bad'), ...name('b', 'first')])
		s.write([...name('a', 'newer'), ...name('b', 'newer')])
		window.dispatchEvent(new Event('pagehide'))
		full()
		await pass(250)
		expect([s.copies.unkept, JSON.stringify(localStorage)]).toEqual([true, expect.stringMatching(/newer.*newer/)])
		vi.restoreAllMocks()
		s.copies.discard()
	})
	it('and discarding it forgets what the closed tab left', async () => {
		const { transport } = database()
		localStorage.setItem('k:unsaved:x', JSON.stringify([{ id: 'body:z', at: 4, value: { body: { row: 'z', doc: page('typed'), had: [null] } } }]))
		full()
		const s = await start(transport, { keepUnsaved: 'k' })
		await pass(100)
		s.copies.discard(s.copies.list[0].name)
		expect([unsent(), asks(), s.error]).toEqual([0, false, null])
	})
})
