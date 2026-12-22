import { beforeAll, describe, expect, it, vi } from 'vitest'
import sqlite3InitModule from '@sqlite.org/sqlite-wasm'
import { Databases } from './databases.svelte'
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
