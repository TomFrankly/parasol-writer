/**
 * A RootFS in memory: for tests, and a private window's notes (gone when the window closes). It has
 * the optional batch calls (`snapshot`, `readMany`); `{ batch: false }` leaves them out, to test
 * the walk a disk backend takes.
 */
import { baseName, parentOf, type Entry, type FileInfo, type RootFS, type SnapshotEntry } from './types'

export class MemoryFS implements RootFS {
	files = new Map<string, { text: string; modified: number }>()
	dirs = new Set<string>([''])
	private clock = 1
	private now: (() => number) | undefined

	/** `now`: the clock files are stamped with (a counter by default, for tests; Date.now for real notes). */
	constructor(files: Record<string, string> = {}, { now, batch = true }: { now?: () => number; batch?: boolean } = {}) {
		this.now = now
		if (!batch) {
			this.snapshot = undefined
			this.readMany = undefined
		}
		for (const [p, t] of Object.entries(files)) this.put(p, t)
	}

	private put(path: string, text: string) {
		for (let p = parentOf(path); p; p = parentOf(p)) this.dirs.add(p)
		this.clock = this.now ? Math.max(this.clock + 1, this.now()) : this.clock + 1
		this.files.set(path, { text, modified: this.clock })
	}

	async list(path: string): Promise<Entry[]> {
		if (!this.dirs.has(path)) throw new Error(`no folder ${path}`)
		const out: Entry[] = []
		const under = (p: string) => parentOf(p) === path
		for (const d of this.dirs) if (d && under(d)) out.push({ name: baseName(d), kind: 'directory' })
		for (const [f, { modified }] of this.files) if (under(f)) out.push({ name: baseName(f), kind: 'file', modified })
		return out
	}
	snapshot?: (path: string) => Promise<SnapshotEntry[]> = async (path) => {
		if (!this.dirs.has(path)) throw new Error(`no folder ${path}`)
		const under = (p: string) => p !== path && (!path || p.startsWith(`${path}/`))
		const out: SnapshotEntry[] = []
		for (const d of this.dirs) if (under(d)) out.push({ path: d, kind: 'directory', modified: 0, size: 0 })
		for (const [f, { text, modified }] of this.files) if (under(f)) out.push({ path: f, kind: 'file', modified, size: text.length })
		return out
	}
	readMany?: (paths: string[]) => Promise<Map<string, { text: string; modified: number }>> = async (paths) => {
		const out = new Map<string, { text: string; modified: number }>()
		for (const p of paths) {
			const f = this.files.get(p)
			if (f) out.set(p, { ...f })
		}
		return out
	}
	async read(path: string) {
		const f = this.files.get(path)
		if (!f) throw new Error(`no file ${path}`)
		return { ...f }
	}
	async write(path: string, text: string) {
		this.bytes.delete(path)
		this.put(path, text)
		return { modified: this.files.get(path)!.modified }
	}
	/** Bytes kept beside the text map (pictures), by path. */
	bytes = new Map<string, Blob>()
	async writeBytes(path: string, data: Blob) {
		this.put(path, '')
		this.bytes.set(path, data)
		return { modified: this.files.get(path)!.modified }
	}
	async readBytes(path: string): Promise<Blob> {
		const b = this.bytes.get(path)
		if (b) return b
		const f = this.files.get(path)
		if (!f) throw new Error(`no file ${path}`)
		return new File([f.text], baseName(path), { lastModified: f.modified })
	}
	async mkdir(path: string) {
		for (let p = path; p; p = parentOf(p)) this.dirs.add(p)
	}
	async stat(path: string): Promise<FileInfo | null> {
		const f = this.files.get(path)
		if (f) return { kind: 'file', modified: f.modified, size: f.text.length }
		return this.dirs.has(path) ? { kind: 'directory', modified: 0, size: 0 } : null
	}
	async rename(from: string, to: string) {
		if (await this.stat(to)) throw new Error(`“${to}” already exists`)
		const move = (p: string) => (p === from ? to : p.startsWith(`${from}/`) ? to + p.slice(from.length) : p)
		this.files = new Map([...this.files].map(([p, f]) => [move(p), f]))
		this.dirs = new Set([...this.dirs].map(move))
		await this.mkdir(parentOf(to))
	}
	async remove(path: string, { recursive = false } = {}) {
		if (!path) throw new Error('The root folder can’t be removed')
		const gone = (p: string) => p === path || p.startsWith(`${path}/`)
		if (!recursive && [...this.files.keys(), ...this.dirs].some((p) => p.startsWith(`${path}/`))) throw new Error(`“${path}” isn’t empty`)
		for (const p of [...this.files.keys()]) if (gone(p)) this.files.delete(p)
		for (const p of [...this.dirs]) if (p && gone(p)) this.dirs.delete(p)
	}
}
