import { beforeAll, describe, expect, it } from 'vitest'
import sqlite3InitModule from '@sqlite.org/sqlite-wasm'
import { PageStore } from './page-store'

let sqlite3: Awaited<ReturnType<typeof sqlite3InitModule>>
beforeAll(async () => {
	sqlite3 = await sqlite3InitModule()
})
const DB = '11111111-1111-4111-8111-111111111111'
const doc = (id: string, text: string) => ({ type: 'doc', content: [{ type: 'paragraph', attrs: { id }, content: [{ type: 'text', text }] }] })
const fields = [{ id: 'name', type: 'text', primary: true }, { id: 'edited', type: 'date', auto: 'edited' }]

describe('a vault that kept Markdown files', () => {
	it('hands its notes over once, and a new record keeps the times it says', () => {
		const raw = new sqlite3.oo1.DB(':memory:', 'c')
		raw.exec("CREATE TABLE entries (id TEXT PRIMARY KEY, path TEXT, parent TEXT, kind TEXT, text TEXT, data BLOB, size INTEGER, created INTEGER, modified INTEGER)")
		raw.exec("INSERT INTO entries VALUES ('1', 'Work/Plan.md', 'Work', 'file', '# Plan', NULL, 6, 100, 200), ('2', 'Work', '', 'directory', NULL, NULL, 0, 100, 0), ('3', 'pic.png', '', 'file', NULL, x'00', 1, 100, 100)")
		const s = new PageStore(raw, () => 5000)
		expect(s.oldNotes()).toEqual([{ path: 'Work/Plan.md', text: '# Plan', created: 100, modified: 200 }])
		expect(s.oldNotes()).toEqual([])
		const f = [{ id: 'name', type: 'text', primary: true }, { id: 'created', type: 'date', auto: 'created' }, { id: 'edited', type: 'date', auto: 'edited' }]
		s.keep(`db:${DB}`, { v: 1, fields: f, rows: [{ id: 'a', values: { name: 'Plan', created: new Date(100).toISOString(), edited: new Date(200).toISOString() } }], bodies: {} })
		expect(raw.selectObjects('SELECT created, modified FROM records')).toEqual([{ created: 100, modified: 200 }])
		const back = s.kept(`db:${DB}`) as { rows: { values: Record<string, unknown> }[] }
		expect(back.rows[0].values.edited).toBe(new Date(200).toISOString())
	})
})

describe('a database’s records', () => {
	it('keeps each row as its own record, with its page, and gives the database back whole', () => {
		const raw = new sqlite3.oo1.DB(':memory:', 'c')
		let now = 1000
		const s = new PageStore(raw, () => now)
		s.keep(`db:${DB}`, { v: 1, fields, rows: [{ id: 'a', values: { name: 'One' } }, { id: 'b', values: { name: 'Two' } }], bodies: { a: doc('b1', 'hello there') } })
		expect(raw.selectValue('SELECT count(*) FROM records WHERE db = ?', [DB])).toBe(2)
		const back = s.kept(`db:${DB}`) as { rows: { id: string; values: Record<string, unknown> }[]; bodies: Record<string, unknown>; fields: unknown[] }
		expect(back.rows.map((r) => r.id)).toEqual(['a', 'b'])
		expect(back.bodies.a).toEqual(doc('b1', 'hello there'))
		expect(back.fields).toEqual(fields)
		expect(back.rows[0].values.edited).toBe(new Date(1000).toISOString())
	})

	it('writes only the records that changed, and a change moves Last edited', () => {
		const raw = new sqlite3.oo1.DB(':memory:', 'c')
		let now = 1000
		const s = new PageStore(raw, () => now)
		const rows = [{ id: 'a', values: { name: 'One' } }, { id: 'b', values: { name: 'Two' } }]
		s.keep(`db:${DB}`, { v: 1, fields, rows })
		now = 5000
		s.keep(`db:${DB}`, { v: 1, fields, rows: [rows[1], rows[0]], bodies: { a: doc('b1', 'typed') } })
		const at = (id: string) => raw.selectValue('SELECT modified FROM records WHERE db = ? AND id = ?', [DB, id])
		expect(at('a')).toBe(5000)
		expect(at('b')).toBe(1000)
		expect((s.kept(`db:${DB}`) as { rows: { id: string }[] }).rows.map((r) => r.id)).toEqual(['b', 'a'])
		s.keep(`db:${DB}`, { v: 1, fields, rows: [rows[1]] })
		expect(raw.selectValue('SELECT count(*) FROM records')).toBe(1)
		expect(raw.selectValue('SELECT count(*) FROM blocks')).toBe(0)
	})

	it('finds a note by its text, under its row key, while its database isn’t in the trash', () => {
		const s = new PageStore(new sqlite3.oo1.DB(':memory:', 'c'))
		s.put([{ id: DB, parent: null, order: 'a0', kind: 'database', title: 'Notes' }])
		s.keep(`db:${DB}`, { v: 1, fields, rows: [{ id: 'a', values: { name: 'One' } }], bodies: { a: doc('b1', 'the quick brown fox') } })
		expect(s.search('brown').map((h) => h.id)).toEqual([`${DB}/a`])
		s.put([{ id: DB, parent: null, order: 'a0', kind: 'database', title: 'Notes', trashed: 1 }])
		expect(s.search('brown')).toEqual([])
	})

	it('turns a database saved whole into records the first time it’s read', () => {
		const raw = new sqlite3.oo1.DB(':memory:', 'c')
		const s = new PageStore(raw)
		raw.exec({ sql: 'INSERT INTO kept (key, value) VALUES (?, ?)', bind: [`db:${DB}`, JSON.stringify({ v: 1, fields, rows: [{ id: 'a', values: { name: 'Old' } }] })] })
		expect((s.kept(`db:${DB}`) as { rows: { id: string }[] }).rows.map((r) => r.id)).toEqual(['a'])
		expect(raw.selectValue('SELECT count(*) FROM records')).toBe(1)
		expect(JSON.parse(raw.selectValue('SELECT value FROM kept WHERE key = ?', [`db:${DB}`]) as string).rows).toBeUndefined()
	})

	it('says which shape of workspace it holds, set once', () => {
		const s = new PageStore(new sqlite3.oo1.DB(':memory:', 'c'))
		expect(s.shape('notes')).toBe('notes')
		expect(s.shape('tree')).toBe('notes')
	})
})
