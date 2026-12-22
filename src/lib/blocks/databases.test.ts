import { beforeAll, describe, expect, it, vi } from 'vitest'
import sqlite3InitModule from '@sqlite.org/sqlite-wasm'
import { Databases } from './databases.svelte'
import { holdSaves } from './db-store'
import { openingOf } from './opening'
import { PageStore } from './page-store'

let sqlite3: Awaited<ReturnType<typeof sqlite3InitModule>>
beforeAll(async () => {
	sqlite3 = await sqlite3InitModule()
})
const DB = '11111111-1111-4111-8111-111111111111'
const TO = '22222222-2222-4222-8222-222222222222'
const doc = (text: string) => ({ type: 'doc', content: [{ type: 'paragraph', attrs: { id: `b-${text.slice(0, 8)}` }, content: [{ type: 'text', text }] }] })
const fields = [{ id: 'name', name: 'Name', type: 'text' as const, primary: true }]

/** A vault, and windows on it: each a set of databases with its own copy of what it has read. */
function vault() {
	const raw = new sqlite3.oo1.DB(':memory:', 'c')
	let now = 1000
	const store = new PageStore(raw, () => now++)
	const calls: { op: string; args: unknown[] }[] = []
	let failing = ''
	const call = async <T,>(op: string, ...args: unknown[]): Promise<T> => {
		calls.push({ op, args: structuredClone(args) })
		await null
		if (op === failing) throw new Error('no')
		return structuredClone((store as unknown as Record<string, (...a: unknown[]) => unknown>)[op]!(...structuredClone(args))) as T
	}
	const window = () => new Databases(() => call, () => [{ id: DB, name: 'Notes' }, { id: TO, name: 'More' }])
	return { raw, store, calls, window, fail: (op: string) => (failing = op) }
}
const names = (v: ReturnType<typeof vault>, db = DB) => v.store.openDb(db)!.rows.map((r) => r.values.name)
const textIn = (v: ReturnType<typeof vault>, row: string, db = DB) => JSON.stringify(v.store.texts(db, [row])[row]?.doc ?? null)

async function filled(n = 3) {
	const v = vault()
	v.store.put([{ id: DB, parent: null, order: 'a', kind: 'database', title: 'Notes' }])
	const ids = Array.from({ length: n }, (_, i) => `n${i}`)
	const first = v.window().get(DB, { fields, rows: ids.map((id) => ({ id, values: { name: id } })), bodies: Object.fromEntries(ids.map((id) => [id, doc(`text of ${id}`)])) })
	await first.ready
	await first.save()
	const dbs = v.window()
	const db = dbs.get(DB)
	await db.ready
	v.calls.length = 0
	return { v, dbs, db, s: db.source }
}

describe('a folder’s texts', () => {
	it('are read one at a time, when asked for, and a list shows how each starts without them', async () => {
		const { v, s } = await filled()
		expect(s.opening('n1')).toEqual(doc('text of n1'))
		expect(v.calls.filter((c) => c.op === 'texts')).toEqual([])
		expect(s.bodyLoaded('n1')).toBe(false)
		expect(s.body('n1')).toBeNull()
		await s.loadBody('n1')
		expect(s.body('n1')).toEqual(doc('text of n1'))
		expect(v.calls.filter((c) => c.op === 'texts').map((c) => c.args[1])).toEqual([['n1']])
		expect(s.bodyLoaded('n2')).toBe(false)
	})
	it('are let go past twenty, except one that isn’t saved, and come back as they were typed', async () => {
		const { v, db, s } = await filled(40)
		await s.loadBody('n0')
		s.setBody('n0', doc('typed here'))
		for (let i = 1; i < 40; i++) await s.loadBody(`n${i}`)
		expect(s.textIsHere('n0')).toBe(true)
		expect(s.textIsHere('n1')).toBe(false)
		await db.save()
		expect(textIn(v, 'n0')).toContain('typed here')
		await s.loadBody('n1')
		expect(Object.keys(s.bodies).length).toBeLessThanOrEqual(20)
		expect(s.textIsHere('n0')).toBe(false)
		expect(s.opening('n0')).toEqual(doc('typed here'))
		await s.loadBody('n0')
		expect(s.body('n0')).toEqual(doc('typed here'))
	})
	it('that can’t be read stay unread, so nothing is written over them', async () => {
		const { v, db, s } = await filled()
		v.fail('texts')
		await expect(s.loadBody('n0')).rejects.toThrow()
		expect(s.bodyLoaded('n0')).toBe(false)
		s.write([{ row: 'n0', field: 'name', value: 'Renamed' }])
		await db.save()
		expect(names(v)).toContain('Renamed')
		expect(textIn(v, 'n0')).toContain('text of n0')
	})
	it('read ahead are here when opened; one too long for that is read when it is', async () => {
		const { v, db, s } = await filled()
		await s.loadBody('n0')
		s.setBody('n0', doc('x'.repeat(1_100_000)))
		await db.save()
		const again = v.window().get(DB)
		await again.ready
		again.source.readAhead(['n0', 'n1'])
		await again.source.loadBody('n1')
		expect(again.source.textIsHere('n1')).toBe(true)
		expect(again.source.textIsHere('n0')).toBe(false)
		await again.source.loadBody('n0')
		expect(again.source.textIsHere('n0')).toBe(true)
	})
})

describe('saving a folder', () => {
	it('sends only the note that changed', async () => {
		const { v, db, s } = await filled()
		await s.loadBody('n1')
		s.setBody('n1', doc('new words'))
		await db.save()
		const sent = v.calls.filter((c) => c.op === 'change').map((c) => c.args[1] as { rows: { id: string }[]; removed?: string[] })
		expect(sent.length).toBe(1)
		expect(sent[0]!.rows.map((r) => r.id)).toEqual(['n1'])
		expect(sent[0]!.removed).toBeUndefined()
		expect(v.store.search('new words').hits.map((h) => h.id)).toEqual([`${DB}/n1`])
	})
	it('from a window that hasn’t seen a new note leaves it, and an edit made elsewhere, alone', async () => {
		const { v, db: old, s } = await filled()
		const other = v.window().get(DB)
		await other.ready
		const made = other.source.addRow()
		other.source.write([{ row: made, field: 'name', value: 'Made elsewhere' }, { row: 'n2', field: 'name', value: 'Edited elsewhere' }])
		await other.save()
		s.write([{ row: 'n0', field: 'name', value: 'Mine' }])
		await old.save()
		expect(names(v).sort()).toEqual(['Edited elsewhere', 'Made elsewhere', 'Mine', 'n1'])
	})
	it('over a text another window changed keeps that one in its history', async () => {
		const { v, db, s } = await filled()
		await s.loadBody('n0')
		const other = v.window().get(DB)
		await other.ready
		await other.source.loadBody('n0')
		other.source.setBody('n0', doc('from the other window'))
		await other.save()
		s.setBody('n0', doc('from this one'))
		await db.save()
		expect(textIn(v, 'n0')).toContain('from this one')
		const kept = v.store.versions(`${DB}/n0`)
		expect(kept.length).toBe(1)
		expect(JSON.stringify(v.store.version(`${DB}/n0`, kept[0]!.at))).toContain('from the other window')
		// Its own next edit isn't a clash.
		s.setBody('n0', doc('and again'))
		await db.save()
		expect(v.store.versions(`${DB}/n0`).length).toBe(1)
	})
	it('that fails is sent again with the next one', async () => {
		const { v, db, s } = await filled()
		await s.loadBody('n0')
		v.fail('change')
		s.setBody('n0', doc('first try'))
		await expect(db.save()).rejects.toThrow()
		v.fail('')
		s.write([{ row: 'n1', field: 'name', value: 'Other' }])
		await db.save()
		expect(textIn(v, 'n0')).toContain('first try')
		expect(names(v)).toContain('Other')
	})
	it('happens by itself a moment after a change, and again when it failed', async () => {
		const { v, s } = await filled()
		await s.loadBody('n0')
		v.fail('change')
		const said = vi.spyOn(console, 'error').mockImplementation(() => {})
		s.setBody('n0', doc('left alone'))
		await vi.waitFor(() => expect(v.calls.some((c) => c.op === 'change')).toBe(true), 2000)
		expect(textIn(v, 'n0')).toContain('text of n0')
		v.fail('')
		await vi.waitFor(() => expect(textIn(v, 'n0')).toContain('left alone'), 3000)
		said.mockRestore()
		// Nothing was read again to save it, and the texts here stay.
		expect(v.calls.filter((c) => c.op === 'openDb')).toEqual([])
		expect(s.textIsHere('n0')).toBe(true)
	})
	it('of a note made while the folder was still being read keeps it, beside what was there', async () => {
		const { v } = await filled()
		const db = v.window().get(DB)
		db.source.put([{ id: 'early', values: { name: 'Early' } }])
		db.source.setBody('early', doc('typed early'))
		await db.ready
		await db.save()
		expect(names(v).sort()).toEqual(['Early', 'n0', 'n1', 'n2'])
		expect(textIn(v, 'early')).toContain('typed early')
		expect(textIn(v, 'n1')).toContain('text of n1')
	})
	it('never happens to a folder that couldn’t be read', async () => {
		const { v } = await filled()
		v.fail('openDb')
		const said = vi.spyOn(console, 'error').mockImplementation(() => {})
		const db = v.window().get(DB)
		await db.ready
		db.source.addRow()
		await expect(db.save()).rejects.toThrow()
		said.mockRestore()
		expect(v.calls.filter((c) => c.op === 'change')).toEqual([])
		v.fail('')
		expect(names(v)).toEqual(['n0', 'n1', 'n2'])
	})
	it('stops with a folder deleted for good', async () => {
		const { v, dbs, s } = await filled()
		s.write([{ row: 'n0', field: 'name', value: 'Late' }])
		dbs.drop(DB)
		await new Promise((r) => setTimeout(r, 500))
		expect(v.calls.filter((c) => c.op === 'change')).toEqual([])
	})
	it('and working out rollups again leave Undo as it was', async () => {
		const { s } = await filled()
		s.write([{ row: 'n0', field: 'name', value: 'Renamed' }])
		s.recalculate()
		s.undo()
		expect(s.cell('n0', 'name').value).toBe('n0')
	})
	it('of a note trashed before its text was read keeps the text, for Restore', async () => {
		const { v, dbs, db, s } = await filled()
		s.removeRows(['n1'])
		await db.save()
		expect(names(v)).toEqual(['n0', 'n2'])
		await dbs.restore(DB, 'n1')
		await db.save()
		expect(textIn(v, 'n1')).toContain('text of n1')
		expect(names(v).sort()).toEqual(['n0', 'n1', 'n2'])
	})
	it('of a note taken away for good deletes it, and Undo brings it back with its text', async () => {
		const { v, db, s } = await filled()
		s.removeForGood(['n1'])
		await db.save()
		expect(names(v)).toEqual(['n0', 'n2'])
		expect(textIn(v, 'n1')).toBe('null')
		s.undo()
		await db.save()
		expect(names(v)).toEqual(['n0', 'n1', 'n2'])
		expect(textIn(v, 'n1')).toContain('text of n1')
	})
	it('copies a folder with its texts', async () => {
		const { v, dbs } = await filled()
		await dbs.copy(DB, TO)
		expect(names(v, TO)).toEqual(['n0', 'n1', 'n2'])
		expect(textIn(v, 'n2', TO)).toContain('text of n2')
	})
})

/** Two blocks, so an edit to each can be told apart. */
const two = (a: string, b: string) => ({ type: 'doc', content: [['a', a], ['b', b]].map(([id, text]) => ({ type: 'paragraph', attrs: { id }, content: [{ type: 'text', text }] })) })
describe('what another device changed', () => {
	/** The other device's changes land in the vault, then this window hears which rows. */
	async function pair() {
		const f = await filled()
		const there = f.v.window().get(DB)
		await there.ready
		return { ...f, there: there.source, came: async (...rows: string[]) => (await there.save(), f.v.calls.splice(0), f.dbs.take(DB, rows)) }
	}
	it('shows: a name, a text, a new note and the order, and nothing is saved for it', async () => {
		const { v, db, s, there, came } = await pair()
		await s.loadBody('n0')
		await there.loadBody('n0')
		there.write([{ row: 'n1', field: 'name', value: 'Renamed' }], 'Edit')
		there.setBody('n0', doc('changed there'))
		there.setBody('n2', doc('not read here'))
		there.put([{ id: 'n9', values: { name: 'new' } }], { at: 0 })
		there.setBody('n9', doc('its text'))
		await came('n0', 'n1', 'n2', 'n9')
		expect(s.rows).toEqual(['n9', 'n0', 'n1', 'n2'])
		expect(s.cell('n1', 'name').value).toBe('Renamed')
		expect(s.body('n0')).toEqual(doc('changed there'))
		expect(s.opening('n2')).toEqual(doc('not read here'))
		expect(s.textIsHere('n2')).toBe(false)
		await s.loadBody('n9')
		expect(s.body('n9')).toEqual(doc('its text'))
		await db.save()
		expect(v.calls.filter((c) => c.op === 'change')).toEqual([])
	})
	it('and what was typed here since the last save are both kept', async () => {
		const { v, db, s, there, came } = await pair()
		await s.loadBody('n0')
		s.setBody('n0', two('one', 'two'))
		await db.save()
		await came('n0')
		const again = v.window().get(DB)
		await again.ready
		await again.source.loadBody('n0')
		again.source.setBody('n0', two('one, there', 'two'))
		again.source.write([{ row: 'n1', field: 'name', value: 'Renamed' }], 'Edit')
		await again.save()
		s.setBody('n0', two('one', 'two, here'))
		s.write([{ row: 'n2', field: 'name', value: 'Mine' }], 'Edit')
		await came('n0', 'n1')
		expect(s.body('n0')).toEqual(two('one, there', 'two, here'))
		await db.save()
		expect(names(v)).toEqual(['n0', 'Renamed', 'Mine'])
		expect(v.store.texts(DB, ['n0']).n0!.doc).toEqual(two('one, there', 'two, here'))
		// Made from what the vault had, so it isn't a clash.
		expect(v.store.versions(`${DB}/n0`)).toEqual([])
		expect(there.rows).toHaveLength(3)
	})
	it('and a save at the same moment waits, so neither text is lost', async () => {
		const { v, db, s, came } = await pair()
		await s.loadBody('n0')
		s.setBody('n0', two('one', 'two'))
		await db.save()
		const again = v.window().get(DB)
		await again.ready
		await again.source.loadBody('n0')
		again.source.setBody('n0', two('one, there', 'two'))
		await again.save()
		s.setBody('n0', two('one', 'two, here'))
		await Promise.all([holdSaves(() => came('n0')), db.save(), db.save()])
		expect(s.body('n0')).toEqual(two('one, there', 'two, here'))
		expect(v.store.texts(DB, ['n0']).n0!.doc).toEqual(two('one, there', 'two, here'))
		expect(v.store.versions(`${DB}/n0`)).toEqual([])
	})
	it('to the Trash leaves the list, and comes back when it’s restored there', async () => {
		const { v, dbs, db, s } = await pair()
		await s.loadBody('n1')
		v.store.trashRecords(DB, [{ id: 'n1', values: { name: 'n1' } }])
		await dbs.take(DB, ['n1'])
		expect(s.rows).toEqual(['n0', 'n2'])
		s.write([{ row: 'n0', field: 'name', value: 'still saves' }], 'Edit')
		await db.save()
		expect((await dbs.trashed()).map((r) => r.id)).toEqual(['n1'])
		v.store.restoreRecords(DB, ['n1'])
		await dbs.take(DB, ['n1'])
		expect([...s.rows].sort()).toEqual(['n0', 'n1', 'n2'])
		await s.loadBody('n1')
		expect(s.body('n1')).toEqual(doc('text of n1'))
	})
	it('for good is gone here too, and isn’t brought back by a save', async () => {
		const { v, dbs, db, s } = await pair()
		v.store.change(DB, { removed: ['n1'] })
		await dbs.take(DB, ['n1'])
		s.setBody('n0', doc('typed'))
		await db.save()
		expect(names(v)).toEqual(['n0', 'n2'])
		expect(s.rows).toEqual(['n0', 'n2'])
	})
	it('in the properties joins what was added here', async () => {
		const { v, db, s, there, came } = await pair()
		there.addField('text', 'Theirs')
		s.addField('text', 'Mine')
		await came()
		expect(s.fields.map((f) => f.name)).toEqual(expect.arrayContaining(['Name', 'Theirs', 'Mine']))
		await db.save()
		expect((v.store.openDb(DB)!.fields as { name: string }[]).map((f) => f.name)).toEqual(expect.arrayContaining(['Name', 'Theirs', 'Mine']))
	})
	it('in its views shows, though the vault said the same once before', async () => {
		const { v, dbs, db } = await pair()
		await vi.waitFor(() => expect(db.views.ready).toBe(true))
		const id = db.views.all[0]!.id
		const as = (name: string) => [{ ...JSON.parse(JSON.stringify(db.views.saved[0])), id, name }]
		for (const name of ['First', 'Second', 'First']) {
			v.store.keep(`views:${DB}`, as(name))
			await dbs.takeViews(DB)
			expect(db.views.all.map((x) => x.name)).toContain(name)
		}
	})
})

describe('an opening', () => {
	it('is short, and has the first picture without its bytes', () => {
		const picture = { type: 'image', attrs: { src: `data:image/png;base64,${'A'.repeat(9000)}` } }
		const long = { type: 'doc', content: [...Array.from({ length: 50 }, () => doc('many words '.repeat(50)).content[0]!), picture] }
		const o = openingOf(long) as { attrs?: { cut?: boolean }; content: { type: string }[] }
		expect(JSON.stringify(o).length).toBeLessThan(1200)
		expect(o.attrs?.cut).toBe(true)
		expect(o.content.at(-1)!.type).toBe('image')
		expect(JSON.stringify(openingOf(long, true))).toContain('AAAA')
	})
	it('of notes kept before there were openings is made as their folder opens', async () => {
		const { v } = await filled()
		v.raw.exec('DELETE FROM openings')
		expect(Object.keys(v.store.openDb(DB)!.openings).sort()).toEqual(['n0', 'n1', 'n2'])
	})
})
