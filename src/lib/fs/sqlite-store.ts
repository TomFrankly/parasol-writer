/**
 * A database vault's storage: one SQLite database, whose `entries` table holds every note, folder
 * and file of the vault, by path. It does what a RootFS does (types.ts), synchronously, on an open
 * database: the browser runs it in a worker (sqlite-worker.ts) on this browser's private storage,
 * and the tests run it in Node.
 *
 * Each entry has an id that stays the same through renames and moves, and the vault has an id of
 * its own (`meta`): what sync will key on, once a vault can sync. Notes are kept as their Markdown
 * text, so a vault exports to plain files as it is.
 */
import type { Database } from '@sqlite.org/sqlite-wasm'
import type { Entry, FileInfo, SnapshotEntry } from './types'

/** The schema's version, kept in `meta`. A newer version adds a step to `migrate`. */
export const SCHEMA = 1

const parentOf = (path: string) => (path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '')
const baseName = (path: string) => path.slice(path.lastIndexOf('/') + 1)
const newId = () => crypto.randomUUID()

type Row = { id: string; path: string; kind: 'file' | 'directory'; text: string | null; data: Uint8Array | null; size: number; modified: number }

export class SqliteStore {
	/** The last time given out: a rewrite always gets a later one, even within the same millisecond. */
	private clock = 0

	constructor(
		private db: Database,
		private now: () => number = Date.now,
	) {
		this.migrate()
	}

	private migrate() {
		this.db.exec(`
			CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
			CREATE TABLE IF NOT EXISTS entries (
				id TEXT PRIMARY KEY,
				path TEXT NOT NULL UNIQUE,
				parent TEXT NOT NULL,
				kind TEXT NOT NULL CHECK (kind IN ('file', 'directory')),
				text TEXT,
				data BLOB,
				size INTEGER NOT NULL DEFAULT 0,
				created INTEGER NOT NULL,
				modified INTEGER NOT NULL DEFAULT 0
			);
			CREATE INDEX IF NOT EXISTS entries_parent ON entries (parent);
		`)
		if (!this.meta('vault')) {
			this.setMeta('vault', newId())
			this.setMeta('created', String(this.now()))
		}
		this.setMeta('schema', String(SCHEMA))
		this.clock = Number(this.db.selectValue('SELECT max(modified) FROM entries') ?? 0)
	}

	meta(key: string): string | undefined {
		return this.db.selectValue('SELECT value FROM meta WHERE key = ?', [key]) as string | undefined
	}
	private setMeta(key: string, value: string) {
		this.db.exec({ sql: 'INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value', bind: [key, value] })
	}

	private tick() {
		this.clock = Math.max(this.clock + 1, this.now())
		return this.clock
	}
	private row(path: string): Row | undefined {
		return this.db.selectObject('SELECT id, path, kind, text, data, size, modified FROM entries WHERE path = ?', [path]) as Row | undefined
	}
	private isDir(path: string) {
		return path === '' || this.row(path)?.kind === 'directory'
	}

	list(path: string): Entry[] {
		if (!this.isDir(path)) throw new Error(`no folder ${path}`)
		const rows = this.db.selectObjects('SELECT path, kind, modified FROM entries WHERE parent = ?', [path]) as Pick<Row, 'path' | 'kind' | 'modified'>[]
		return rows.map((r) => (r.kind === 'file' ? { name: baseName(r.path), kind: 'file', modified: r.modified } : { name: baseName(r.path), kind: 'directory' }))
	}

	snapshot(path: string): SnapshotEntry[] {
		if (!this.isDir(path)) throw new Error(`no folder ${path}`)
		const rows = (path ? this.db.selectObjects('SELECT path, kind, size, modified FROM entries WHERE path > ? AND path < ?', [`${path}/`, `${path}0`]) : this.db.selectObjects('SELECT path, kind, size, modified FROM entries')) as Pick<Row, 'path' | 'kind' | 'size' | 'modified'>[]
		return rows.map((r) => (r.kind === 'file' ? { path: r.path, kind: 'file', size: r.size, modified: r.modified } : { path: r.path, kind: 'directory', size: 0, modified: 0 }))
	}

	read(path: string): { text: string; modified: number } {
		const r = this.row(path)
		if (r?.kind !== 'file') throw new Error(`no file ${path}`)
		return { text: r.text ?? new TextDecoder().decode(r.data ?? new Uint8Array()), modified: r.modified }
	}

	readMany(paths: string[]): Map<string, { text: string; modified: number }> {
		const out = new Map<string, { text: string; modified: number }>()
		for (const p of paths) {
			try {
				out.set(p, this.read(p))
			} catch {
				/* left out, as the contract asks */
			}
		}
		return out
	}

	readBytes(path: string): { data: Uint8Array; modified: number } {
		const r = this.row(path)
		if (r?.kind !== 'file') throw new Error(`no file ${path}`)
		return { data: r.data ?? new TextEncoder().encode(r.text ?? ''), modified: r.modified }
	}

	stat(path: string): FileInfo | null {
		if (path === '') return { kind: 'directory', modified: 0, size: 0 }
		const r = this.db.selectObject('SELECT kind, size, modified FROM entries WHERE path = ?', [path]) as Pick<Row, 'kind' | 'size' | 'modified'> | undefined
		if (!r) return null
		return r.kind === 'file' ? { kind: 'file', size: r.size, modified: r.modified } : { kind: 'directory', size: 0, modified: 0 }
	}

	mkdir(path: string) {
		if (!path) return
		const r = this.row(path)
		if (r?.kind === 'directory') return
		if (r) throw new Error(`“${path}” is a file`)
		this.mkdir(parentOf(path))
		this.db.exec({ sql: 'INSERT INTO entries (id, path, parent, kind, created) VALUES (?, ?, ?, ?, ?)', bind: [newId(), path, parentOf(path), 'directory', this.now()] })
	}

	private put(path: string, text: string | null, data: Uint8Array | null): { modified: number } {
		let modified = 0
		this.db.transaction(() => {
			const r = this.row(path)
			if (r?.kind === 'directory') throw new Error(`“${path}” is a folder`)
			this.mkdir(parentOf(path))
			modified = this.tick()
			const size = data ? data.byteLength : new TextEncoder().encode(text ?? '').byteLength
			if (r) this.db.exec({ sql: 'UPDATE entries SET text = ?, data = ?, size = ?, modified = ? WHERE path = ?', bind: [text, data, size, modified, path] })
			else this.db.exec({ sql: 'INSERT INTO entries (id, path, parent, kind, text, data, size, created, modified) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)', bind: [newId(), path, parentOf(path), 'file', text, data, size, modified, modified] })
		})
		return { modified }
	}
	write(path: string, text: string) {
		return this.put(path, text, null)
	}
	writeBytes(path: string, data: Uint8Array) {
		return this.put(path, null, data)
	}

	/** Moves a file or folder, and everything in a folder, keeping each entry's id. */
	rename(from: string, to: string) {
		if (!from) throw new Error('The root folder can’t be moved')
		this.db.transaction(() => {
			if (!this.row(from)) throw new Error(`no file or folder ${from}`)
			if (this.stat(to)) throw new Error(`“${to}” already exists`)
			if (to.startsWith(`${from}/`)) throw new Error(`“${from}” can’t go inside itself`)
			this.mkdir(parentOf(to))
			this.db.exec({ sql: 'UPDATE entries SET path = ?, parent = ? WHERE path = ?', bind: [to, parentOf(to), from] })
			const n = from.length
			this.db.exec({
				sql: 'UPDATE entries SET path = ?1 || substr(path, ?2), parent = CASE WHEN parent = ?3 THEN ?1 ELSE ?1 || substr(parent, ?2) END WHERE path > ?4 AND path < ?5',
				bind: [to, n + 1, from, `${from}/`, `${from}0`],
			})
		})
	}

	remove(path: string, { recursive = false } = {}) {
		if (!path) throw new Error('The root folder can’t be removed')
		this.db.transaction(() => {
			const inside = Number(this.db.selectValue('SELECT count(*) FROM entries WHERE path > ? AND path < ?', [`${path}/`, `${path}0`]))
			if (inside && !recursive) throw new Error(`“${path}” isn’t empty`)
			this.db.exec({ sql: 'DELETE FROM entries WHERE path = ? OR (path > ? AND path < ?)', bind: [path, `${path}/`, `${path}0`] })
		})
	}
}
