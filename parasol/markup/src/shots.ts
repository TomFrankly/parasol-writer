/**
 * Picked notes' screenshots, kept in this browser by the note's id (IndexedDB: they're too big for
 * the marks' localStorage). A screenshot goes once its note is in neither the queue nor the Sent
 * list (`pruneShots`).
 */

const DB = 'parasol-markup-shots';
const STORE = 'shots';

let opening: Promise<IDBDatabase | null> | null = null;

function db(): Promise<IDBDatabase | null> {
	if (opening) return opening;
	opening = new Promise((resolve) => {
		try {
			const req = indexedDB.open(DB, 1);
			req.onupgradeneeded = () => req.result.createObjectStore(STORE);
			req.onsuccess = () => resolve(req.result);
			req.onerror = () => resolve(null);
		} catch {
			resolve(null);
		}
	});
	return opening;
}

async function run<T>(mode: IDBTransactionMode, work: (s: IDBObjectStore) => IDBRequest<T>): Promise<T | null> {
	const d = await db();
	if (!d) return null;
	return new Promise((resolve) => {
		try {
			const req = work(d.transaction(STORE, mode).objectStore(STORE));
			req.onsuccess = () => resolve(req.result);
			req.onerror = () => resolve(null);
		} catch {
			resolve(null);
		}
	});
}

export const putShot = (id: string, blob: Blob) => run('readwrite', (s) => s.put(blob, id)).then((): void => undefined);
export const getShot = (id: string): Promise<Blob | null> => run<Blob | undefined>('readonly', (s) => s.get(id)).then((b) => b ?? null);
export const dropShot = (id: string) => run('readwrite', (s) => s.delete(id)).then((): void => undefined);

/** Drops every screenshot whose note isn't in `keep`. */
export async function pruneShots(keep: Set<string>) {
	const ids = await run<IDBValidKey[]>('readonly', (s) => s.getAllKeys());
	for (const id of ids ?? []) if (!keep.has(String(id))) await dropShot(String(id));
}
