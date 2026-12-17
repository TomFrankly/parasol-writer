/**
 * RootFS over a directory handle: a folder the person picked (showDirectoryPicker) or the browser's
 * private storage (navigator.storage.getDirectory(), OPFS). Both speak the same handle API.
 */
import { baseName, parentOf, type Entry, type FileInfo, type RootFS } from './types'

type Dir = FileSystemDirectoryHandle
type File_ = FileSystemFileHandle

const parts = (path: string) => path.split('/').filter(Boolean)

export class HandleFS implements RootFS {
	constructor(readonly root: Dir) {}

	private async dir(path: string, create = false): Promise<Dir> {
		let d = this.root
		for (const p of parts(path)) d = await d.getDirectoryHandle(p, { create })
		return d
	}

	private async file(path: string, create = false): Promise<File_> {
		const d = await this.dir(parentOf(path), create)
		return d.getFileHandle(baseName(path), { create })
	}

	async list(path: string, opts?: { times?: boolean }): Promise<Entry[]> {
		const out: Entry[] = []
		for await (const [name, h] of (await this.dir(path)).entries()) {
			if (!opts?.times || h.kind !== 'file') out.push({ name, kind: h.kind })
			else out.push({ name, kind: 'file', modified: await (h as File_).getFile().then((f) => f.lastModified, (): undefined => undefined) })
		}
		return out
	}

	async read(path: string): Promise<{ text: string; modified: number }> {
		// A file being written (here or by another app) can't be read for a moment: try again then.
		for (let tries = 0; ; tries++) {
			try {
				const f = await (await this.file(path)).getFile()
				return { text: await f.text(), modified: f.lastModified }
			} catch (e) {
				if ((e as DOMException).name !== 'NotReadableError' || tries >= 3) throw e
				await new Promise((r) => setTimeout(r, 50 * (tries + 1)))
			}
		}
	}

	async write(path: string, text: string) {
		const h = await this.file(path, true)
		const w = await h.createWritable()
		await w.write(text)
		await w.close()
		return { modified: (await h.getFile()).lastModified }
	}

	async writeBytes(path: string, data: Blob) {
		const h = await this.file(path, true)
		const w = await h.createWritable()
		await w.write(data)
		await w.close()
		return { modified: (await h.getFile()).lastModified }
	}

	async readBytes(path: string): Promise<Blob> {
		return (await this.file(path)).getFile()
	}

	async mkdir(path: string) {
		await this.dir(path, true)
	}

	async stat(path: string): Promise<FileInfo | null> {
		if (!path) return { kind: 'directory', modified: 0, size: 0 }
		let parent: Dir
		try {
			parent = await this.dir(parentOf(path))
		} catch {
			return null
		}
		const name = baseName(path)
		try {
			const f = await (await parent.getFileHandle(name)).getFile()
			return { kind: 'file', modified: f.lastModified, size: f.size }
		} catch {
			/* not a file */
		}
		try {
			await parent.getDirectoryHandle(name)
			return { kind: 'directory', modified: 0, size: 0 }
		} catch {
			return null
		}
	}

	async rename(from: string, to: string) {
		if (from === to) return
		if (!from || !to) throw new Error('The root folder can’t be moved')
		if (await this.stat(to)) throw new Error(`“${to}” already exists`)
		const info = await this.stat(from)
		if (!info) throw new Error(`“${from}” is gone`)
		const fromParent = await this.dir(parentOf(from))
		const toParent = await this.dir(parentOf(to), true)
		// Chromium moves files (and, in newer versions, folders) in place; else copy, then remove.
		const h = info.kind === 'file' ? await fromParent.getFileHandle(baseName(from)) : await fromParent.getDirectoryHandle(baseName(from))
		// A browser that can move but failed to (a file held open, a case-only rename on a disk that
		// ignores case) reports it: copying, then removing, could lose what it couldn't move.
		if (h.move) return h.move(toParent, baseName(to))
		await this.copy(from, to, info.kind)
		// The copy is checked against the original before the original goes.
		if ((await this.count(from)) !== (await this.count(to))) throw new Error(`“${baseName(from)}” couldn’t be copied whole, so it was left where it was`)
		await fromParent.removeEntry(baseName(from), { recursive: info.kind === 'directory' })
	}

	/** How many files and folders are at a path, counting itself. */
	private async count(path: string): Promise<number> {
		const info = await this.stat(path)
		if (!info) return 0
		if (info.kind === 'file') return 1
		let n = 1
		for (const e of await this.list(path)) n += await this.count(`${path}/${e.name}`)
		return n
	}

	private async copy(from: string, to: string, kind: 'file' | 'directory') {
		if (kind === 'file') {
			const src = await (await this.file(from)).getFile()
			const h = await this.file(to, true)
			const w = await h.createWritable()
			await w.write(await src.arrayBuffer())
			await w.close()
			return
		}
		await this.mkdir(to)
		for (const e of await this.list(from)) await this.copy(`${from}/${e.name}`, `${to}/${e.name}`, e.kind)
	}

	async resolve(file: FileSystemFileHandle) {
		const parts = await this.root.resolve(file).catch((): null => null)
		return parts ? parts.join('/') : null
	}

	async remove(path: string, { recursive = false } = {}) {
		if (!path) throw new Error('The root folder can’t be removed')
		await (await this.dir(parentOf(path))).removeEntry(baseName(path), { recursive })
	}
}

/** The browser's private storage for this site, under a folder of its own. */
export async function privateRoot(name = 'Notes'): Promise<Dir> {
	const opfs = await navigator.storage.getDirectory()
	return opfs.getDirectoryHandle(name, { create: true })
}

export const canPickFolders = () => typeof window !== 'undefined' && typeof window.showDirectoryPicker === 'function'

/** Whether a picked folder may still be written, asking the person when `ask` and it's needed (needs a click). */
export async function permitted(h: FileSystemHandle, ask = false): Promise<boolean> {
	if (!h.queryPermission) return true
	if ((await h.queryPermission({ mode: 'readwrite' })) === 'granted') return true
	if (!ask || !h.requestPermission) return false
	return (await h.requestPermission({ mode: 'readwrite' })) === 'granted'
}
