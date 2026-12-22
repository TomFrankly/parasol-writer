/**
 * What the block last had from Notion, kept in this browser so the next visit draws at once and asks
 * Notion afterward. A browser that keeps nothing for a frame just waits for Notion.
 */
/** A note's text as Notion last gave it, and what lists and search show of it. */
export type KeptText = { id: string; markdown: string; at: number; edited: string | null; opening: unknown; words: string }
type Store = 'texts' | 'state'

export class Cache {
	#db: Promise<IDBDatabase | null>
	constructor(name: string) {
		this.#db = new Promise((done) => {
			try {
				const open = indexedDB.open(name, 1)
				open.onupgradeneeded = () => (open.result.createObjectStore('texts', { keyPath: 'id' }), open.result.createObjectStore('state'))
				open.onsuccess = () => done(open.result)
				open.onerror = open.onblocked = () => done(null)
			} catch {
				done(null)
			}
		})
	}
	async #ask<T>(store: Store, mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T | null> {
		const db = await this.#db
		if (!db) return null
		return new Promise((done) => {
			try {
				const req = run(db.transaction(store, mode).objectStore(store))
				req.onsuccess = () => done(req.result)
				req.onerror = () => done(null)
			} catch {
				done(null)
			}
		})
	}
	texts = async (): Promise<KeptText[]> => (await this.#ask<KeptText[]>('texts', 'readonly', (s) => s.getAll())) ?? []
	keepText = (t: KeptText): void => void this.#ask('texts', 'readwrite', (s) => s.put(t))
	dropText = (id: string): void => void this.#ask('texts', 'readwrite', (s) => s.delete(id))
	state = <T,>(key: string): Promise<T | null> => this.#ask<T>('state', 'readonly', (s) => s.get(key)).then((v) => v ?? null)
	keepState = (key: string, value: unknown): void => void this.#ask('state', 'readwrite', (s) => s.put(value, key))
}
