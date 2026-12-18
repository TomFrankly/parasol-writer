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
import { SqliteStore } from './sqlite-store'
import type { StoreCall } from './sqlite-fs'

export type ToWorker = { type: 'open'; file: string } | { type: 'call'; id: number; call: StoreCall } | { type: 'export'; id: number }
export type FromWorker = { type: 'opened'; vault: string } | { type: 'failed'; message: string; busy: boolean } | { type: 'result'; id: number; ok: true; value: unknown } | { type: 'result'; id: number; ok: false; message: string }

let store: SqliteStore | null = null
let exportFile: ((name: string) => Uint8Array) | null = null
let fileName = ''

const post = (m: FromWorker, transfer: Transferable[] = []) => (self as unknown as Worker).postMessage(m, transfer)

self.onmessage = async (e: MessageEvent<ToWorker>) => {
	const m = e.data
	if (m.type === 'open') {
		try {
			const sqlite3 = await sqlite3InitModule()
			const pool = await sqlite3.installOpfsSAHPoolVfs({ name: 'parasol-vaults', directory: '.parasol-vaults', initialCapacity: 6 })
			const db = new pool.OpfsSAHPoolDb(`/${m.file}`)
			db.exec('PRAGMA foreign_keys = ON')
			store = new SqliteStore(db)
			exportFile = pool.exportFile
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
		const value = (store[m.call.op] as (...a: unknown[]) => unknown)(...m.call.args)
		post({ type: 'result', id: m.id, ok: true, value })
	} catch (err) {
		post({ type: 'result', id: m.id, ok: false, message: err instanceof Error ? err.message : String(err) })
	}
}
