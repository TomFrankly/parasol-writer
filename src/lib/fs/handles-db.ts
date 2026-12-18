/**
 * The workspace's roots, kept in IndexedDB: a picked folder's handle can be stored there (not in
 * localStorage), so the folder comes back after a reload, with the browser asking again for leave
 * to write when it needs to.
 */
export type SavedRoot = {
	id: string
	name: string
	kind: 'folder' | 'private'
	/** Only for a picked folder. */
	handle?: FileSystemDirectoryHandle
	/** The workspace it belongs to (workspaces.svelte.ts); none: the first, from before workspaces. */
	workspace?: string
	/** This browser's storage only: its folder there (none: `Notes`, the first workspace's). */
	dir?: string
}

const DB = 'parasol-writer'
const STORE = 'roots'

function open(): Promise<IDBDatabase> {
	return new Promise((resolve, reject) => {
		const req = indexedDB.open(DB, 1)
		req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'id' })
		req.onsuccess = () => resolve(req.result)
		req.onerror = () => reject(req.error)
	})
}

async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
	const db = await open()
	return new Promise((resolve, reject) => {
		const req = fn(db.transaction(STORE, mode).objectStore(STORE))
		req.onsuccess = () => resolve(req.result)
		req.onerror = () => reject(req.error)
	}).finally(() => db.close()) as Promise<T>
}

export const savedRoots = () => tx<SavedRoot[]>('readonly', (s) => s.getAll() as IDBRequest<SavedRoot[]>)
export const saveRoot = (r: SavedRoot) => tx('readwrite', (s) => s.put(r))
export const forgetRoot = (id: string) => tx('readwrite', (s) => s.delete(id))
