/**
 * Opening a database vault in the browser, from any number of tabs. Loaded only for a database
 * workspace, so the SQLite engine (about 900 KB) is never fetched for a Markdown one.
 *
 * The vault's database can be open in only one place: SQLite's storage here ("opfs-sahpool") holds
 * its files open, and the browser lets one handle have a file at a time. So one tab, the main tab,
 * runs the database in a worker (sqlite-worker.ts), and every other tab sends it its reads and
 * writes by message:
 *
 * - The main tab is the one holding the vault's Web Lock. Every tab asks for the lock as it opens
 *   the vault; the first gets it, the rest wait in line, and when the main tab closes the lock
 *   passes to the next, which opens the database itself and says so.
 * - Tabs talk on a BroadcastChannel named for the vault: a call goes out with the tab's id and a
 *   number, and the main tab's answer comes back with them.
 * - A call that was waiting when the main tab closed is sent again to the next one. (One the old
 *   main tab had done but not answered is done twice: a write writes the same text again.)
 * - After anything changes the vault, every other tab is told, and reads it again (`onchange`), as
 *   it does when the window comes back after a change in another app.
 */
import { SqliteFS, type StoreCall } from './sqlite-fs'
import type { FromWorker, Snapshot, ToWorker, VaultCall, VaultKind } from './sqlite-worker'

export type Vault = {
	/** A Notes vault's files. */
	fs: SqliteFS
	/** Any call to the vault's store, by name (a Block Tree vault's PageStore). */
	call: <T>(op: string, ...args: unknown[]) => Promise<T>
	id: string
	exportDb: () => Promise<Uint8Array>
	/** A backup snapshot (backup/snapshot.ts). `have` is the hashes of the files the backup folder already holds. Ask the main tab only: the answer can be large. */
	snapshot: (have: string[]) => Promise<Snapshot>
	readonly main: boolean
	/** How many changes this tab has made to the vault as its main tab, its own and the other tabs': a backup is due when it has moved. */
	readonly writes: number
	/** The main tab's sync (sync/engine.svelte.ts): `onwrite` runs in it after any tab changes the vault. */
	onwrite: (() => void) | null
	/** Runs when this tab becomes the main one, after another closed. */
	onmain: (() => void) | null
	/** Tells the other tabs which items another device changed. */
	tell: (keys: string[]) => void
}

/** A call to the database: one of the store's, a copy of the whole file, or a backup snapshot. */
type Job = { kind: 'call'; call: VaultCall } | { kind: 'export' } | { kind: 'snapshot'; have: string[] }

type Message =
	| { t: 'hello'; tab: string }
	| { t: 'main'; tab: string; vault: string }
	| { t: 'job'; tab: string; id: number; job: Job }
	| { t: 'done'; to: string; id: number; ok: true; value: unknown }
	| { t: 'done'; to: string; id: number; ok: false; message: string }
	| { t: 'changed'; by: string }
	| { t: 'synced'; by: string; keys: string[] }

/** The store's calls that change the vault: after one, the other tabs read it again. */
const CHANGES = new Set<string>(['write', 'writeBytes', 'mkdir', 'rename', 'remove', 'put', 'drop', 'setDoc', 'keep', 'change', 'copyDb', 'shape', 'saveVersion', 'nameVersion', 'dropVersion', 'moveVersions', 'trashRecords', 'restoreRecords', 'purgeRecords', 'setSetting', 'putFile', 'dropFile'])
/** How long a tab waits to hear from a main tab before giving up. */
const WAIT = 15_000

/** The database, open in this tab's worker: what the main tab runs every tab's jobs on. */
async function startDatabase(file: string, kind: VaultKind): Promise<{ vault: string; run: (job: Job) => Promise<unknown> }> {
	// The tab before may still be letting go of the files: a few tries, a moment apart.
	for (let attempt = 0; ; attempt++) {
		const worker = new Worker(new URL('./sqlite-worker.ts', import.meta.url), { type: 'module' })
		const waiting = new Map<number, { ok: (v: unknown) => void; fail: (e: Error) => void }>()
		let next = 1
		const opened = new Promise<string>((ok, fail) => {
			worker.onmessage = (e: MessageEvent<FromWorker>) => {
				const m = e.data
				if (m.type === 'opened') ok(m.vault)
				else if (m.type === 'failed') fail(Object.assign(new Error(m.message), { busy: m.busy }))
				else if (m.type === 'result') {
					const w = waiting.get(m.id)
					waiting.delete(m.id)
					if (m.ok === true) w?.ok(m.value)
					else w?.fail(new Error(m.message))
				}
			}
			worker.onerror = (e) => fail(new Error(e.message || 'The vault’s worker didn’t start'))
		})
		worker.postMessage({ type: 'open', file, kind } satisfies ToWorker)
		try {
			const vault = await opened
			const run = (job: Job) =>
				new Promise<unknown>((ok, fail) => {
					const id = next++
					waiting.set(id, { ok, fail })
					worker.postMessage((job.kind === 'export' ? { type: 'export', id } : job.kind === 'snapshot' ? { type: 'snapshot', id, have: job.have } : { type: 'call', id, call: job.call }) satisfies ToWorker)
				})
			return { vault, run }
		} catch (e) {
			worker.terminate()
			if (!(e as { busy?: boolean }).busy || attempt >= 8) throw e
			await new Promise((r) => setTimeout(r, 150 * (attempt + 1)))
		}
	}
}

/**
 * Opens the vault in `file` from this tab, as its main tab or through the one that is.
 * `onchange` runs when another tab has changed the vault, `onsync` when another device has (the main tab put it in).
 */
export async function openVault(file: string, onchange: () => void, kind: VaultKind = 'notes', onsync: (keys: string[]) => void = onchange): Promise<Vault> {
	const me = crypto.randomUUID()
	const channel = new BroadcastChannel(`parasol-vault:${file}`)
	const post = (m: Message) => channel.postMessage(m)

	/** This tab's database, once it's the main tab. */
	let local: Awaited<ReturnType<typeof startDatabase>> | null = null
	/** The main tab this tab is talking to, and the vault's id it gave. */
	let main: string | null = null
	let vaultId = ''
	let known: () => void = () => {}
	let failed: (e: Error) => void = () => {}
	const ready = new Promise<void>((ok, fail) => {
		known = ok
		failed = fail
	})

	/** This tab's jobs not yet answered, kept to send again if the main tab changes. */
	const pending = new Map<number, { job: Job; ok: (v: unknown) => void; fail: (e: Error) => void }>()
	let next = 1

	const changed = (job: Job) => job.kind === 'call' && CHANGES.has(job.call.op)
	let writes = 0
	let onwrite: (() => void) | null = null
	let onmain: (() => void) | null = null

	/** The main tab runs a job, answers whoever asked, and tells the others if the vault changed. */
	async function serve(tab: string, job: Job): Promise<{ ok: true; value: unknown } | { ok: false; message: string }> {
		try {
			const value = await local!.run(job)
			if (changed(job)) {
				writes++
				post({ t: 'changed', by: tab })
				onwrite?.()
			}
			return { ok: true, value }
		} catch (e) {
			return { ok: false, message: e instanceof Error ? e.message : String(e) }
		}
	}

	function send(id: number) {
		const p = pending.get(id)
		if (!p) return
		if (local) {
			pending.delete(id)
			void serve(me, p.job).then((r) => (r.ok === true ? p.ok(r.value) : p.fail(new Error(r.message))))
		} else if (main) post({ t: 'job', tab: me, id, job: p.job })
		// No main tab known yet: it goes when one says so.
	}

	channel.onmessage = (e: MessageEvent<Message>) => {
		const m = e.data
		switch (m.t) {
			case 'hello':
				if (local) post({ t: 'main', tab: me, vault: vaultId })
				break
			case 'main':
				if (local || m.tab === main) break
				main = m.tab
				vaultId = m.vault
				known()
				// A new main tab: what the last one didn't answer goes to it.
				for (const id of [...pending.keys()].sort((a, b) => a - b)) send(id)
				break
			case 'job':
				if (local) void serve(m.tab, m.job).then((r) => post({ t: 'done', to: m.tab, id: m.id, ...r }))
				break
			case 'done': {
				if (m.to !== me) break
				const p = pending.get(m.id)
				pending.delete(m.id)
				if (m.ok === true) p?.ok(m.value)
				else p?.fail(new Error(m.message))
				break
			}
			case 'changed':
				if (m.by !== me) onchange()
				break
			case 'synced':
				if (m.by !== me) onsync(m.keys)
				break
		}
	}

	// Ask for the lock: now, if no tab has the vault; else when the main tab closes. Holding it is
	// being the main tab, until this tab closes.
	void navigator.locks
		.request(`parasol-vault:${file}`, async () => {
			try {
				local = await startDatabase(file, kind)
			} catch (e) {
				failed(e instanceof Error ? e : new Error(String(e)))
				return
			}
			const wasMain = main
			vaultId = local.vault
			main = me
			post({ t: 'main', tab: me, vault: vaultId })
			known()
			// Taking over: this tab's own waiting jobs run here now, and the other tabs, told by the
			// message above, send theirs. What the vault looked like may have changed meanwhile.
			for (const id of [...pending.keys()].sort((a, b) => a - b)) send(id)
			if (wasMain) onchange()
			onmain?.()
			await new Promise(() => {})
		})
		.catch((e: unknown) => failed(e instanceof Error ? e : new Error(String(e))))
	post({ t: 'hello', tab: me })

	let timer: ReturnType<typeof setTimeout> | undefined
	await Promise.race([
		ready,
		new Promise<never>((_, fail) => {
			timer = setTimeout(() => fail(new Error('The vault didn’t open. Reload to try again.')), WAIT)
		}),
	]).finally(() => clearTimeout(timer))

	const ask = <T,>(job: Job) =>
		new Promise<T>((ok, fail) => {
			const id = next++
			pending.set(id, { job, ok: ok as (v: unknown) => void, fail })
			send(id)
		})
	const fs = new SqliteFS(<T,>(call: StoreCall) => ask<T>({ kind: 'call', call: call as VaultCall }))
	return {
		fs,
		call: <T,>(op: string, ...args: unknown[]) => ask<T>({ kind: 'call', call: { op, args } }),
		get id() {
			return vaultId
		},
		exportDb: () => ask<Uint8Array>({ kind: 'export' }),
		snapshot: (have) => ask<Snapshot>({ kind: 'snapshot', have }),
		get main() {
			return local !== null
		},
		get writes() {
			return writes
		},
		get onwrite() {
			return onwrite
		},
		set onwrite(fn) {
			onwrite = fn
		},
		get onmain() {
			return onmain
		},
		set onmain(fn) {
			onmain = fn
		},
		tell: (keys) => post({ t: 'synced', by: me, keys }),
	}
}

/**
 * Puts a backup (a vault's database file) in as the vault in `file`, which mustn't exist yet, and
 * says which kind of vault it is. Throws, saying why, if it isn't a vault this version can read; nothing is kept then.
 */
export async function restoreVault(file: string, bytes: Uint8Array, media?: (hash: string) => Promise<Uint8Array | null>): Promise<{ kind: VaultKind; missing: number }> {
	const worker = new Worker(new URL('./sqlite-worker.ts', import.meta.url), { type: 'module' })
	try {
		return await new Promise<{ kind: VaultKind; missing: number }>((ok, fail) => {
			worker.onmessage = (e: MessageEvent<FromWorker>) => {
				const m = e.data
				if (m.type === 'opened') ok({ kind: m.kind ?? 'notes', missing: m.missing ?? 0 })
				else if (m.type === 'failed') fail(new Error(m.message))
				// A snapshot's file, from the backup folder's media (none: it stays empty, and is counted).
				else if (m.type === 'want')
					void (media ? media(m.hash).catch((): null => null) : Promise.resolve(null)).then((got) => worker.postMessage({ type: 'media', hash: m.hash, bytes: got } satisfies ToWorker, got ? [got.buffer] : []))
			}
			worker.onerror = (e) => fail(new Error(e.message || 'The vault’s worker didn’t start'))
			worker.postMessage({ type: 'import', file, bytes } satisfies ToWorker, [bytes.buffer])
		})
	} finally {
		worker.terminate()
	}
}

/** Deletes the vault in `file` from this browser: its folder in private storage. */
export async function deleteVault(file: string): Promise<void> {
	const root = await navigator.storage.getDirectory()
	const vaults = await root.getDirectoryHandle('.parasol-vaults').catch((): null => null)
	await vaults?.removeEntry(file.replace(/\.sqlite3$/, ''), { recursive: true }).catch(() => {})
}
