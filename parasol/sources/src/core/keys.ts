/**
 * API keys for sources. A plugin never sees where keys are kept: the core reads a source's key
 * from the app's KeyStore and adds it to that source's requests only (plugin.ts). Keys never go
 * into results, raw data or error messages.
 *
 * `vaultKeyStore` is the default store: keys
 * kept on this device only, in IndexedDB, encrypted with AES-GCM under a key the browser holds and
 * won't hand out (a non-extractable CryptoKey), so the saved data can't be read outside this app in
 * this browser. Without IndexedDB (some private windows) keys work until the page closes.
 */

export type KeyStore = {
	/** A source's key, or '' when it has none. */
	read(sourceId: string): Promise<string>
	/** Saves a source's key; '' removes it. */
	write(sourceId: string, key: string): Promise<void>
}

/** A store that keeps keys in memory only: tests, and apps that don't save keys. */
export function memoryKeyStore(start: Record<string, string> = {}): KeyStore {
	const keys = new Map(Object.entries(start))
	return {
		read: async (id) => keys.get(id) ?? '',
		write: async (id, key) => void (key ? keys.set(id, key) : keys.delete(id)),
	}
}

type Sealed = { iv: Uint8Array<ArrayBuffer>; data: ArrayBuffer }
type Vault = { key: CryptoKey; sealed?: Sealed }

const newVaultKey = () => crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])

async function seal(key: CryptoKey, keys: Record<string, string>): Promise<Sealed> {
	const iv = crypto.getRandomValues(new Uint8Array(12))
	const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(keys)))
	return { iv, data }
}

async function unseal(key: CryptoKey, s: Sealed): Promise<Record<string, string>> {
	const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: s.iv }, key, s.data)
	return JSON.parse(new TextDecoder().decode(plain)) as Record<string, string>
}

/** The encrypted on-device store, in its own IndexedDB database (one per app: pass the app's name). */
export function vaultKeyStore(dbName = 'parasol-source-keys'): KeyStore {
	const STORE = 'vault'
	const RECORD = 'keys'
	let opened: Promise<IDBDatabase> | null = null
	const db = () =>
		(opened ??= new Promise((resolve, reject) => {
			const req = indexedDB.open(dbName, 1)
			req.onupgradeneeded = () => req.result.createObjectStore(STORE)
			req.onsuccess = () => resolve(req.result)
			req.onerror = () => reject(req.error)
		}))
	async function run<T>(mode: IDBTransactionMode, ask: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
		const d = await db()
		return new Promise((resolve, reject) => {
			const req = ask(d.transaction(STORE, mode).objectStore(STORE))
			req.onsuccess = () => resolve(req.result)
			req.onerror = () => reject(req.error)
		})
	}
	let keys: Record<string, string> = {}
	const ready = run<Vault | undefined>('readonly', (s) => s.get(RECORD))
		.then((v): Promise<Record<string, string>> | Record<string, string> => (v?.sealed ? unseal(v.key, v.sealed) : {}))
		.catch((): Record<string, string> => ({}))
		.then((got): void => void (keys = { ...got, ...keys }))
	let saving: Promise<void> = Promise.resolve()
	return {
		async read(id) {
			await ready
			return keys[id] ?? ''
		},
		async write(id, key) {
			await ready
			const { [id]: _, ...rest } = keys
			keys = key ? { ...rest, [id]: key } : rest
			const snap = keys
			saving = saving
				.then(async () => {
					const v = await run<Vault | undefined>('readonly', (s) => s.get(RECORD))
					const k = v?.key ?? (await newVaultKey())
					const sealed = await seal(k, snap)
					await run('readwrite', (s) => s.put({ key: k, sealed } satisfies Vault, RECORD))
				})
				.catch(() => {})
			return saving
		},
	}
}
