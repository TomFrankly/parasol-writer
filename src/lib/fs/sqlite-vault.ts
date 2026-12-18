/**
 * Opening a database vault in the browser: starts its worker (sqlite-worker.ts), opens the
 * workspace's database, and gives a RootFS on it. Loaded only for a database workspace, so the
 * SQLite engine (about 900 KB) is never fetched for a Markdown one.
 */
import { SqliteFS, type StoreCall } from './sqlite-fs'
import type { FromWorker, ToWorker } from './sqlite-worker'

/** What a second tab says: the pool holds the vault's files open in the first. */
export const VAULT_BUSY = 'This workspace is open in another tab. Close it there to use it here.'

export type Vault = { fs: SqliteFS; id: string; exportDb: () => Promise<Uint8Array> }

export async function openVault(file: string): Promise<Vault> {
	const worker = new Worker(new URL('./sqlite-worker.ts', import.meta.url), { type: 'module' })
	const waiting = new Map<number, { ok: (v: unknown) => void; fail: (e: Error) => void }>()
	let next = 1
	const opened = new Promise<string>((ok, fail) => {
		worker.onmessage = (e: MessageEvent<FromWorker>) => {
			const m = e.data
			if (m.type === 'opened') ok(m.vault)
			else if (m.type === 'failed') {
				worker.terminate()
				fail(new Error(m.busy ? VAULT_BUSY : m.message))
			} else {
				const w = waiting.get(m.id)
				waiting.delete(m.id)
				if (m.ok === true) w?.ok(m.value)
				else w?.fail(new Error(m.message))
			}
		}
		worker.onerror = (e) => fail(new Error(e.message || 'The vault’s worker didn’t start'))
	})
	const send = (m: ToWorker) => worker.postMessage(m)
	send({ type: 'open', file })
	const id = await opened
	const ask = <T,>(make: (id: number) => ToWorker) =>
		new Promise<T>((ok, fail) => {
			const n = next++
			waiting.set(n, { ok: ok as (v: unknown) => void, fail })
			send(make(n))
		})
	const fs = new SqliteFS(<T,>(call: StoreCall) => ask<T>((n) => ({ type: 'call', id: n, call })))
	return { fs, id, exportDb: () => ask<Uint8Array>((n) => ({ type: 'export', id: n })) }
}
