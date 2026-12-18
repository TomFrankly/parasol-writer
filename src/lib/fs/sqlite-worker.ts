/**
 * The worker a database vault runs in: SQLite (sqlite-wasm) on this browser's private storage,
 * through its "opfs-sahpool" file system, which needs no special server headers. One worker holds
 * one vault's database open; its tab talks to it by message (sqlite-vault.ts).
 *
 * The pool holds its files open, so only one tab can have a vault's database open at a time: the
 * main tab, whose worker this is; the other tabs go through it (sqlite-vault.ts). An open that finds
 * the files still held (the last main tab letting go) says `busy`, and is tried again.
 */
import sqlite3InitModule from '@sqlite.org/sqlite-wasm'
import { SCHEMA, SqliteStore } from './sqlite-store'
import { PAGES_SCHEMA, PageStore } from '../blocks/page-store'

/** One call to the vault's store: a method's name and its arguments (SqliteStore's or PageStore's). */
export type VaultCall = { op: string; args: unknown[] }
/** What's in a vault: notes and folders (SqliteStore), or a tree of pages (PageStore). */
export type VaultKind = 'notes' | 'blocks'

export type ToWorker =
	| { type: 'open'; file: string; kind: VaultKind }
	| { type: 'import'; file: string; bytes: Uint8Array }
	| { type: 'call'; id: number; call: VaultCall }
	| { type: 'export'; id: number }
export type FromWorker = { type: 'opened'; vault: string; kind?: VaultKind } | { type: 'failed'; message: string; busy: boolean } | { type: 'result'; id: number; ok: true; value: unknown } | { type: 'result'; id: number; ok: false; message: string }

/** What a restore says when the file isn't a vault's backup. */
export const NOT_A_BACKUP = 'This file isn’t a Parasol Writer backup.'

let store: SqliteStore | PageStore | null = null
let exportFile: ((name: string) => Uint8Array) | null = null
let fileName = ''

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
async function restore(file: string, bytes: Uint8Array): Promise<VaultKind> {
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
		db.close()
		// A Notes workspace's backup holds pages too: its shape says which it is.
		return pages && shape !== 'notes' ? 'blocks' : 'notes'
	} catch (e) {
		db.close()
		pool.unlink(name)
		throw e
	}
}

self.onmessage = async (e: MessageEvent<ToWorker>) => {
	const m = e.data
	if (m.type === 'open' || m.type === 'import') {
		try {
			if (m.type === 'import') {
				post({ type: 'opened', vault: '', kind: await restore(m.file, m.bytes) })
				return
			}
			const { pool } = await poolFor(m.file)
			const db = new pool.OpfsSAHPoolDb(`/${m.file}`)
			db.exec('PRAGMA foreign_keys = ON')
			store = m.kind === 'blocks' ? new PageStore(db) : new SqliteStore(db)
			exportFile = (name) => pool.exportFile(name)
			fileName = `/${m.file}`
			post({ type: 'opened', vault: store.meta('vault') ?? '' })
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
		// The open store's method of that name (SqliteStore's for Notes, PageStore's for a Block Tree).
		const fn = (store as unknown as Record<string, unknown>)[m.call.op]
		if (typeof fn !== 'function' || m.call.op.startsWith('#')) throw new Error(`The vault has no ${m.call.op}`)
		const value = (fn as (...a: unknown[]) => unknown).apply(store, m.call.args)
		post({ type: 'result', id: m.id, ok: true, value })
	} catch (err) {
		post({ type: 'result', id: m.id, ok: false, message: err instanceof Error ? err.message : String(err) })
	}
}
