/**
 * The worker a database vault runs in: SQLite (sqlite-wasm) on this browser's private storage,
 * through its "opfs-sahpool" file system, which needs no special server headers. One worker holds
 * one vault's database open; its tab talks to it by message (sqlite-vault.ts).
 *
 * The pool holds its files open, so only one tab can have a vault's database open at a time: the
 * main tab, whose worker this is; the other tabs go through it (sqlite-vault.ts). An open that finds
 * the files still held (the last main tab letting go) says `busy`, and is tried again.
 */
import sqlite3InitModule, { type Database } from '@sqlite.org/sqlite-wasm'
import { SCHEMA, SqliteStore } from './sqlite-store'
import { PAGES_SCHEMA, PageStore } from '../blocks/page-store'
import { VaultSync } from '../sync/vault-sync'
import { forgetSync } from '../sync/tables'
import { CHANGED, blobRows, fillInline, inlineName, inlineWanted, mediaDone, mediaWanted, putMedia, readBlob, readText, sha256, stripText, strippedCopy, textRows, type StrippedText } from '../backup/snapshot'

/** One call to the vault's store: a method's name and its arguments (SqliteStore's or PageStore's). */
export type VaultCall = { op: string; args: unknown[] }
/** What's in a vault: notes and folders (SqliteStore), or a tree of pages (PageStore). */
export type VaultKind = 'notes' | 'blocks'

export type ToWorker =
	| { type: 'open'; file: string; kind: VaultKind }
	| { type: 'import'; file: string; bytes: Uint8Array }
	| { type: 'call'; id: number; call: VaultCall }
	| { type: 'export'; id: number }
	| { type: 'snapshot'; id: number; have: string[] }
	| { type: 'media'; hash: string; bytes: Uint8Array | null }
export type FromWorker =
	| { type: 'opened'; vault: string; kind?: VaultKind; missing?: number }
	| { type: 'failed'; message: string; busy: boolean }
	| { type: 'want'; hash: string }
	| { type: 'result'; id: number; ok: true; value: unknown }
	| { type: 'result'; id: number; ok: false; message: string }

/** A backup snapshot (backup/snapshot.ts): the database without its files' bytes, every file it refers to, and the bytes of those the backup folder doesn't have. */
export type Snapshot = { db: Uint8Array; media: { hash: string; name: string }[]; fresh: { hash: string; name: string; bytes: Uint8Array }[] }

/** What a restore says when the file isn't a vault's backup. */
export const NOT_A_BACKUP = 'This file isn’t a Parasol Writer backup.'

let store: SqliteStore | PageStore | null = null
/** The vault's side of sync (sync/vault-sync.ts): its calls are named `sync.<method>`. */
let sync: VaultSync | null = null
let exportFile: ((name: string) => Uint8Array) | null = null
let fileName = ''
/** The open database and its engine, for a snapshot. */
let open: { db: Database; exportSchema: (schema: string) => Uint8Array } | null = null
/** Each file's hash, by the key that changes when its bytes do: worked out once, as hashing a long recording takes a moment. */
const hashes = new Map<string, string>()
/** Each text that holds pictures, with them taken out, by the key that changes when the text does. */
const texts = new Map<string, StrippedText>()
let runs = 0
/** A restore waiting for a file's bytes from the tab, by hash. */
const wanted = new Map<string, (bytes: Uint8Array | null) => void>()

/**
 * A snapshot of the open vault. The hashes are worked out first, a file at a time with the vault
 * free in between; the copy itself is then made without a pause, so it is of one moment.
 */
async function snapshot(have: Set<string>): Promise<Snapshot> {
	const { db, exportSchema } = open!
	const run = `run${++runs}`
	/** The pictures taken out of texts that the folder doesn't have yet. */
	const pictures = new Map<string, { head: string; bytes: Uint8Array }>()
	// A text worked out before whose picture the folder doesn't have (another folder, a backup that failed): once more, for its bytes.
	for (const [key, t] of texts) if (t.media.some((m) => !have.has(m.hash))) texts.delete(key)
	let copy: ReturnType<typeof strippedCopy> | null = null
	for (let round = 0; !copy; round++) {
		if (round > 20) throw new Error('The vault kept changing while the backup was being made')
		for (const r of blobRows(db)) {
			if (hashes.has(r.key)) continue
			const bytes = readBlob(db, r.table, r.id)
			if (bytes) hashes.set(r.key, await sha256(bytes))
		}
		for (const r of textRows(db, run)) {
			if (texts.has(r.key)) continue
			const text = readText(db, r.table, r.column, r.rowid)
			if (typeof text === 'string') texts.set(r.key, await stripText(text, (hash, head, bytes) => !have.has(hash) && pictures.set(hash, { head, bytes })))
		}
		// Nothing awaits from here to the copy, so it is of one moment; a row that changed meanwhile sends it round again.
		try {
			copy = strippedCopy(db, (key) => hashes.get(key), exportSchema, { run, of: (key) => texts.get(key) })
		} catch (e) {
			if ((e as Error).message !== CHANGED) throw e
		}
	}
	// This run's keys for tables that say nothing of when they changed: not kept.
	for (const key of texts.keys()) if (key.endsWith(`:${run}`)) texts.delete(key)
	const fresh: Snapshot['fresh'] = []
	const seen = new Set<string>()
	const media: Snapshot['media'] = []
	for (const m of copy.media) {
		if (seen.has(m.hash)) continue
		seen.add(m.hash)
		media.push({ hash: m.hash, name: m.name })
		if (!have.has(m.hash)) fresh.push({ hash: m.hash, name: m.name, bytes: readBlob(db, m.table, m.id) })
	}
	for (const m of copy.inline) {
		if (seen.has(m.hash)) continue
		seen.add(m.hash)
		const name = inlineName(m.head)
		media.push({ hash: m.hash, name })
		const picture = pictures.get(m.hash)
		if (picture) fresh.push({ hash: m.hash, name, bytes: picture.bytes })
		else if (!have.has(m.hash)) throw new Error('An image changed while the backup was being made. It will be tried again.')
	}
	return { db: copy.bytes, media, fresh }
}

const post = (m: FromWorker, transfer: Transferable[] = []) => (self as unknown as Worker).postMessage(m, transfer)

/**
 * The storage pool for one vault: each vault has its own folder, so a tab holding one vault's files
 * never keeps another tab from opening a different vault.
 */
async function poolFor(file: string) {
	const sqlite3 = await sqlite3InitModule()
	const stem = file.replace(/\.sqlite3$/, '')
	const pool = await sqlite3.installOpfsSAHPoolVfs({ name: `pv-${stem}`, directory: `.parasol-vaults/${stem}`, initialCapacity: 4 })
	return { sqlite3, pool }
}

/**
 * Puts a backup in as the vault in `file` (one that doesn't exist yet), after checking it's a vault
 * this version can read, and says which kind it is. It gets a vault id of its own: it's a copy, beside the vault it came from.
 */
async function restore(file: string, bytes: Uint8Array): Promise<{ kind: VaultKind; missing: number }> {
	const { pool } = await poolFor(file)
	const name = `/${file}`
	try {
		await pool.importDb(name, bytes)
	} catch {
		throw new Error(NOT_A_BACKUP)
	}
	const db = new pool.OpfsSAHPoolDb(name)
	try {
		const tables = db.selectValues("SELECT name FROM sqlite_master WHERE type = 'table'") as string[]
		const schema = tables.includes('meta') ? Number(db.selectValue("SELECT value FROM meta WHERE key = 'schema'")) : NaN
		const pages = tables.includes('pages')
		if (!(tables.includes('entries') || pages) || !(schema >= 1)) throw new Error(NOT_A_BACKUP)
		if (schema > (pages ? PAGES_SCHEMA : SCHEMA)) throw new Error('This backup is from a newer version of Parasol Writer. Reload to update, then try again.')
		const shape = db.selectValue("SELECT value FROM meta WHERE key = 'shape'") as string | undefined
		const from = db.selectValue("SELECT value FROM meta WHERE key = 'vault'") as string | undefined
		const set = (key: string, value: string) => db.exec({ sql: 'INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value', bind: [key, value] })
		set('vault', crypto.randomUUID())
		set('restored', String(Date.now()))
		if (from) set('restored-from', from)
		forgetSync(db)
		// A snapshot from a backup folder: its files' bytes come from the folder's media, asked for one at a time.
		let missing = 0
		const filled = new Map<string, Uint8Array | null>()
		const ask = async (hash: string) => {
			if (filled.has(hash)) return
			const got = new Promise<Uint8Array | null>((ok) => wanted.set(hash, ok))
			post({ type: 'want', hash })
			filled.set(hash, await got)
		}
		for (const w of mediaWanted(db)) {
			await ask(w.hash)
			const data = filled.get(w.hash)
			if (data) putMedia(db, w.table, w.id, data)
			else missing++
		}
		for (const hash of inlineWanted(db)) await ask(hash)
		missing += fillInline(db, filled)
		mediaDone(db)
		db.close()
		// A Notes workspace's backup holds pages too: its shape says which it is.
		return { kind: pages && shape !== 'notes' ? 'blocks' : 'notes', missing }
	} catch (e) {
		db.close()
		pool.unlink(name)
		throw e
	}
}

/** Brings the search index up to date a little at a time, so the vault's other calls get in between. */
function indexRest(pages: PageStore) {
	const step = () => {
		try {
			if (pages.catchUp(50)) setTimeout(step)
		} catch (e) {
			console.error('Search: the index couldn’t be brought up to date', e)
		}
	}
	setTimeout(step)
}

self.onmessage = async (e: MessageEvent<ToWorker>) => {
	const m = e.data
	if (m.type === 'media') {
		wanted.get(m.hash)?.(m.bytes)
		wanted.delete(m.hash)
		return
	}
	if (m.type === 'open' || m.type === 'import') {
		try {
			if (m.type === 'import') {
				post({ type: 'opened', vault: '', ...(await restore(m.file, m.bytes)) })
				return
			}
			const { sqlite3, pool } = await poolFor(m.file)
			const db = new pool.OpfsSAHPoolDb(`/${m.file}`)
			open = { db, exportSchema: (schema) => sqlite3.capi.sqlite3_js_db_export(db.pointer!, schema) }
			db.exec('PRAGMA foreign_keys = ON')
			store = m.kind === 'blocks' ? new PageStore(db) : new SqliteStore(db)
			sync = store instanceof PageStore ? new VaultSync(store) : null
			exportFile = (name) => pool.exportFile(name)
			fileName = `/${m.file}`
			post({ type: 'opened', vault: store.meta('vault') ?? '' })
			if (store instanceof PageStore) indexRest(store)
		} catch (err) {
			const message = err instanceof Error ? err.message : String(err)
			// Another tab holds the pool's files (NoModificationAllowedError, or "access handle" in the message).
			post({ type: 'failed', message, busy: /NoModificationAllowed|access handle|locked|InvalidState/i.test(message) })
		}
		return
	}
	try {
		if (!store) throw new Error('The vault isn’t open')
		if (m.type === 'export') {
			const bytes = exportFile!(fileName)
			post({ type: 'result', id: m.id, ok: true, value: bytes }, [bytes.buffer])
			return
		}
		if (m.type === 'snapshot') {
			const snap = await snapshot(new Set(m.have))
			post({ type: 'result', id: m.id, ok: true, value: snap }, [snap.db.buffer, ...snap.fresh.map((f) => f.bytes.buffer)])
			return
		}
		// The open store's method of that name (SqliteStore's for Notes, PageStore's for a Block Tree).
		const of = m.call.op.startsWith('sync.') ? sync : store
		const fn = (of as unknown as Record<string, unknown> | null)?.[m.call.op.replace(/^sync\./, '')]
		if (typeof fn !== 'function') throw new Error(`The vault has no ${m.call.op}`)
		const value = await (fn as (...a: unknown[]) => unknown).apply(of, m.call.args)
		post({ type: 'result', id: m.id, ok: true, value })
	} catch (err) {
		post({ type: 'result', id: m.id, ok: false, message: err instanceof Error ? err.message : String(err) })
	}
}
