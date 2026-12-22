import { beforeAll, describe, expect, it } from 'vitest'
import sqlite3InitModule, { type Database } from '@sqlite.org/sqlite-wasm'
import { SqliteStore } from '../fs/sqlite-store'
import { PageStore } from '../blocks/page-store'
import { blobRows, fillInline, inlineWanted, mediaDone, mediaWanted, putMedia, readBlob, readText, sha256, stripText, strippedCopy, textRows, type StrippedText } from './snapshot'

let sqlite3: Awaited<ReturnType<typeof sqlite3InitModule>>
beforeAll(async () => {
	sqlite3 = await sqlite3InitModule()
})
const open = () => new sqlite3.oo1.DB(':memory:', 'c')
/** A database file's bytes, open again. */
function load(bytes: Uint8Array): Database {
	const db = open()
	const p = sqlite3.wasm.allocFromTypedArray(bytes)
	const rc = sqlite3.capi.sqlite3_deserialize(db.pointer!, 'main', p, bytes.byteLength, bytes.byteLength, sqlite3.capi.SQLITE_DESERIALIZE_FREEONCLOSE | sqlite3.capi.SQLITE_DESERIALIZE_RESIZEABLE)
	db.checkRc(rc)
	return db
}
async function snapshot(db: Database) {
	const hashes = new Map<string, string>()
	for (const r of blobRows(db)) hashes.set(r.key, await sha256(readBlob(db, r.table, r.id)))
	const texts = new Map<string, StrippedText>()
	const pictures = new Map<string, Uint8Array>()
	for (const r of textRows(db, 'run')) texts.set(r.key, await stripText(readText(db, r.table, r.column, r.rowid), (hash, _head, bytes) => pictures.set(hash, bytes)))
	return { ...strippedCopy(db, (k) => hashes.get(k), (schema) => sqlite3.capi.sqlite3_js_db_export(db.pointer!, schema), { run: 'run', of: (k) => texts.get(k) }), pictures }
}
const dataUrl = (bytes: Uint8Array, type = 'image/png') => `data:${type};base64,${Buffer.from(bytes).toString('base64')}`
const bytesOf = (n: number, seed: number) => Uint8Array.from({ length: n }, (_, i) => (i * 31 + seed) % 251)

describe('a backup snapshot', () => {
	it('takes a Notes vault’s files out, lists them by hash, and leaves the vault as it was', async () => {
		const db = open()
		const s = new SqliteStore(db)
		const picture = bytesOf(40_000, 1)
		s.write('Ideas/Plan.md', '# Plan')
		s.writeBytes('Ideas/photo.png', picture)
		s.writeBytes('copy.png', picture)
		const whole = sqlite3.capi.sqlite3_js_db_export(db.pointer!)
		const snap = await snapshot(db)

		expect(snap.media.map((m) => m.name).sort()).toEqual(['Ideas/photo.png', 'copy.png'])
		expect(new Set(snap.media.map((m) => m.hash)).size).toBe(1)
		expect(snap.media[0].hash).toBe(await sha256(picture))
		expect(snap.bytes.byteLength).toBeLessThan(whole.byteLength - 40_000)
		// The vault itself is untouched, and nothing stays attached.
		expect(s.readBytes('Ideas/photo.png').data).toEqual(picture)
		expect(db.selectValues('PRAGMA database_list').length).toBeGreaterThan(0)
		expect((db.selectObjects('PRAGMA database_list') as { name: string }[]).map((d) => d.name)).toEqual(['main'])

		const copy = load(snap.bytes)
		expect(copy.selectValue("SELECT text FROM entries WHERE path = 'Ideas/Plan.md'")).toBe('# Plan')
		expect(copy.selectValue("SELECT data FROM entries WHERE path = 'Ideas/photo.png'")).toBeNull()
		expect(copy.selectValue("SELECT size FROM entries WHERE path = 'Ideas/photo.png'")).toBe(40_000)
		expect(copy.selectValue('SELECT value FROM meta WHERE key = ?', ['vault'])).toBe(s.meta('vault'))
		expect(copy.selectValues("SELECT name FROM sqlite_master WHERE type = 'index' AND name = 'entries_parent'")).toEqual(['entries_parent'])
	})

	it('restores to the same vault once its media is put back', async () => {
		const db = open()
		const s = new SqliteStore(db)
		const a = bytesOf(9_000, 3)
		const b = bytesOf(12_000, 7)
		s.writeBytes('a.png', a)
		s.writeBytes('Audio/b.m4a', b)
		s.write('Note.md', 'text')
		const snap = await snapshot(db)
		const folder = new Map([[await sha256(a), a], [await sha256(b), b]])

		const copy = load(snap.bytes)
		const wanted = mediaWanted(copy)
		expect(wanted).toHaveLength(2)
		for (const w of wanted) putMedia(copy, w.table, w.id, folder.get(w.hash)!)
		mediaDone(copy)
		const restored = new SqliteStore(copy)
		expect(restored.readBytes('a.png').data).toEqual(a)
		expect(restored.readBytes('Audio/b.m4a').data).toEqual(b)
		expect(restored.read('Note.md').text).toBe('text')
		expect(mediaWanted(copy)).toEqual([])
	})

	it('does the same for a Block Tree vault’s files', async () => {
		const db = open()
		const s = new PageStore(db)
		const audio = bytesOf(20_000, 5)
		s.putFile('f1', 'Recording.m4a', 'audio/mp4', audio)
		const snap = await snapshot(db)
		expect(snap.media).toEqual([{ table: 'files', id: 'f1', name: 'Recording.m4a', hash: await sha256(audio) }])
		const copy = load(snap.bytes)
		expect((copy.selectValue("SELECT data FROM files WHERE id = 'f1'") as Uint8Array).byteLength).toBe(0)
		putMedia(copy, 'files', 'f1', audio)
		mediaDone(copy)
		expect(copy.selectValue("SELECT data FROM files WHERE id = 'f1'")).toEqual(audio)
		expect(copy.selectValues('SELECT name FROM sqlite_master WHERE name = ?', ['backup_media'])).toEqual([])
	})

	it('is the same bytes when nothing changed, and a whole backup wants no media', async () => {
		const db = open()
		const s = new SqliteStore(db)
		s.write('Note.md', 'text')
		s.writeBytes('a.png', bytesOf(5_000, 2))
		const one = await snapshot(db)
		const two = await snapshot(db)
		expect(await sha256(one.bytes)).toBe(await sha256(two.bytes))
		s.write('Note.md', 'more text')
		expect(await sha256((await snapshot(db)).bytes)).not.toBe(await sha256(one.bytes))
		expect(mediaWanted(db)).toEqual([])
	})

	it('takes the pictures out of a page’s text, once each, and puts them back the same', async () => {
		const db = open()
		const s = new PageStore(db)
		const big = bytesOf(30_000, 9)
		const small = bytesOf(40, 4)
		const doc = JSON.stringify({ type: 'doc', content: [{ type: 'image', attrs: { src: dataUrl(big) } }, { type: 'image', attrs: { src: dataUrl(big) } }, { type: 'image', attrs: { src: dataUrl(small, 'image/gif') } }, { type: 'paragraph', text: 'a base64, joke' }] })
		db.exec({ sql: "INSERT INTO pages (id, parent, ord, kind, title, extra, doc, created, modified) VALUES ('p1', NULL, 'a', 'page', 'Trip', ?, ?, 1, 2)", bind: [JSON.stringify({ cover: dataUrl(big, 'image/jpeg') }), doc] })
		db.exec({ sql: "INSERT INTO versions (page, at, title, doc) VALUES ('p1', 5, 'Trip', ?)", bind: [doc] })
		db.exec("INSERT INTO pages (id, parent, ord, kind, title, extra, doc, created, modified) VALUES ('p2', NULL, 'b', 'page', 'Plain', '{}', '{\"type\":\"doc\"}', 1, 2)")
		const whole = sqlite3.capi.sqlite3_js_db_export(db.pointer!)
		const snap = await snapshot(db)

		const hash = await sha256(big)
		expect(snap.inline.map((m) => m.hash)).toEqual([hash])
		expect(snap.inline[0].head).toMatch(/^data:image\/(png|jpeg);base64,$/)
		expect([...snap.pictures.keys()]).toEqual([hash])
		expect(snap.bytes.byteLength).toBeLessThan(whole.byteLength - 150_000)
		// The vault's own text is untouched.
		expect(db.selectValue("SELECT doc FROM pages WHERE id = 'p1'")).toBe(doc)

		const copy = load(snap.bytes)
		const kept = copy.selectValue("SELECT doc FROM pages WHERE id = 'p1'") as string
		expect(kept).not.toContain(Buffer.from(big).toString('base64').slice(0, 200))
		expect(kept.match(/parasol-media:[0-9a-f]{64}/g)).toHaveLength(2)
		// A small picture stays where it is, and so does text that only looks like one.
		expect(kept).toContain(dataUrl(small, 'image/gif'))
		expect(kept).toContain('a base64, joke')
		expect(copy.selectValue("SELECT doc FROM pages WHERE id = 'p2'")).toBe('{"type":"doc"}')

		expect(inlineWanted(copy)).toEqual([hash])
		expect(fillInline(copy, new Map([[hash, big]]))).toBe(0)
		mediaDone(copy)
		expect(copy.selectValue("SELECT doc FROM pages WHERE id = 'p1'")).toBe(doc)
		expect(copy.selectValue("SELECT doc FROM versions WHERE page = 'p1'")).toBe(doc)
		expect(copy.selectValue("SELECT extra FROM pages WHERE id = 'p1'")).toBe(JSON.stringify({ cover: dataUrl(big, 'image/jpeg') }))
		expect(copy.selectValues("SELECT name FROM sqlite_master WHERE name LIKE 'backup_%'")).toEqual([])
	})

	it('leaves the search index out, and a restored vault makes its own', async () => {
		const db = open()
		const s = new PageStore(db)
		const picture = dataUrl(bytesOf(30_000, 6))
		s.put([{ id: 'p1', parent: null, order: 'a0', kind: 'page', title: 'Trip' }])
		s.setDoc('p1', { type: 'doc', content: [{ type: 'image', attrs: { src: picture } }] }, [{ id: 'b1', type: 'paragraph', text: 'The ferry leaves at nine' }])
		expect(s.search('ferry').hits.map((h) => h.id)).toEqual(['p1'])
		const copy = load((await snapshot(db)).bytes)
		expect(copy.selectValues("SELECT name FROM sqlite_master WHERE name LIKE 'search_%'")).toEqual([])
		expect(copy.selectValue('PRAGMA integrity_check')).toBe('ok')
		mediaDone(copy)
		expect(new PageStore(copy).search('ferry').hits.map((h) => h.id)).toEqual(['p1'])
		// The vault it was taken from still has its own.
		expect(s.search('ferry').total).toBe(1)
	})

	it('says how many pictures the folder no longer had, and leaves their places marked', async () => {
		const db = open()
		new PageStore(db)
		const a = bytesOf(5_000, 1)
		const b = bytesOf(6_000, 2)
		db.exec({ sql: "INSERT INTO pages (id, parent, ord, kind, title, extra, doc, created, modified) VALUES ('p1', NULL, 'a', 'page', 'T', '{}', ?, 1, 2)", bind: [`${dataUrl(a)} and ${dataUrl(b)}`] })
		const snap = await snapshot(db)
		const copy = load(snap.bytes)
		expect(fillInline(copy, new Map<string, Uint8Array | null>([[await sha256(a), a], [await sha256(b), null]]))).toBe(1)
		const text = copy.selectValue("SELECT doc FROM pages WHERE id = 'p1'") as string
		expect(text).toContain(dataUrl(a))
		expect(text).toContain(`parasol-media:${await sha256(b)}`)
	})
})
