/**
 * Paper Backgrounds uploaded from the picker, kept in IndexedDB so they last (a picked file is
 * only a blob URL otherwise, gone after a reload). Each is listed under the picker's Uploads
 * (`uploaded`), so it can be picked again; a note's desk keeps its id.
 */
import { addPaperBackgrounds, setPaperUploader, type PaperBackground } from '@parasolui/ui/paper'

type Upload = { id: string; name: string; blob: Blob; added: number }

const DB = 'parasol-writer-uploads'
const STORE = 'paper'
const GROUP = 'Uploads'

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
	return new Promise<T>((resolve, reject) => {
		const req = fn(db.transaction(STORE, mode).objectStore(STORE))
		req.onsuccess = () => resolve(req.result)
		req.onerror = () => reject(req.error)
	}).finally(() => db.close())
}

function background(u: Upload): PaperBackground {
	const src = URL.createObjectURL(u.blob)
	return { id: u.id, label: u.name.replace(/\.[^.]+$/, ''), src, thumb: src, group: GROUP, uploaded: true }
}

/** Shows the kept uploads in the pickers and keeps new ones. */
export async function startPaperUploads(): Promise<void> {
	setPaperUploader(async (file) => {
		const u: Upload = { id: `upload:${crypto.randomUUID()}`, name: file.name, blob: file, added: Date.now() }
		try {
			await tx('readwrite', (s) => s.put(u))
		} catch {
			return null
		}
		const b = background(u)
		addPaperBackgrounds([b])
		return b
	})
	try {
		const kept = await tx<Upload[]>('readonly', (s) => s.getAll() as IDBRequest<Upload[]>)
		addPaperBackgrounds(kept.sort((a, b) => a.added - b.added).map(background))
	} catch {
		// No IndexedDB (a private window in some browsers): uploads last the session.
	}
}
