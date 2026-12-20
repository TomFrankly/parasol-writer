/**
 * Automatic backups of a Notes or Block Tree workspace to a folder on disk. The workspace's vault
 * is in the browser's storage, which the browser owns and can clear; the backup folder is the copy
 * the person owns.
 *
 * The folder is picked once (Settings › Backups) and its handle kept in IndexedDB. Each workspace
 * has a folder in it, named for the workspace and its vault's id:
 *
 *   Journal (1a2b3c4d)/
 *     snapshots/2026-12-20 11.30.05.parasol   the database, without its files' bytes (snapshot.ts)
 *     snapshots/2026-12-20 11.30.05.json      when, which vault, the snapshot's hash, the media it needs
 *     media/<sha-256>.png                     each image, recording or file, once
 *
 * A snapshot is written when the vault has changed and the last one is 15 minutes old, by the
 * vault's main tab only. Old snapshots thin out (ladder.ts), and media no snapshot needs is removed.
 * Every snapshot is read back and checked against its hash before it counts.
 */
import { canPickFolders } from '../fs/handle-fs'
import { currentVault, restoreBackup } from '../workspace/roots'
import { workspaces } from '../workspace/workspaces.svelte'
import { backupName, prunable, readBackupName } from './ladder'
import { sha256 } from './snapshot'

type Dir = FileSystemDirectoryHandle

/** How old the last backup is before a changed vault gets another. */
export const BACKUP_EVERY = 15 * 60 * 1000
const TICK = 60 * 1000
/** Leaving the window backs up a changed vault if the last look was this long ago. */
const ON_LEAVE = 2 * 60 * 1000

/** A snapshot's note beside it. */
type Note = { v: 1; at: number; vault: string; workspace: string; sha: string; size: number; media: string[] }
/** A snapshot in the backup folder, for Settings' list. */
export type SavedBackup = { dir: string; workspace: string; name: string; at: number; manual: boolean }
export type BackupResult = 'saved' | 'unchanged' | 'skipped'

const DB = 'parasol-writer-backups'
const STORE = 'folder'
function idb<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
	return new Promise((resolve, reject) => {
		const open = indexedDB.open(DB, 1)
		open.onupgradeneeded = () => open.result.createObjectStore(STORE)
		open.onerror = () => reject(open.error)
		open.onsuccess = () => {
			const req = fn(open.result.transaction(STORE, mode).objectStore(STORE))
			req.onsuccess = () => (open.result.close(), resolve(req.result))
			req.onerror = () => (open.result.close(), reject(req.error))
		}
	})
}

const safe = (name: string) => name.replace(/[\\/:*?"<>|]/g, '-').trim() || 'Workspace'
const extOf = (name: string) => /\.[a-z0-9]{1,8}$/i.exec(name)?.[0].toLowerCase() ?? ''
const hashOf = (file: string) => file.replace(/\..*$/, '')

async function names(dir: Dir, kind?: 'file' | 'directory'): Promise<string[]> {
	const out: string[] = []
	for await (const [name, h] of dir.entries()) if (!kind || h.kind === kind) out.push(name)
	return out
}
async function read(dir: Dir, name: string): Promise<Uint8Array> {
	return new Uint8Array(await (await (await dir.getFileHandle(name)).getFile()).arrayBuffer())
}
async function write(dir: Dir, name: string, bytes: Uint8Array | string): Promise<void> {
	const w = await (await dir.getFileHandle(name, { create: true })).createWritable()
	await w.write(bytes as FileSystemWriteChunkType)
	await w.close()
}

class Backups {
	/** Whether this browser can write to a folder the person picks (Chrome, Edge). */
	readonly can = canPickFolders()
	/** The backup folder's name; null when none is chosen. */
	folder = $state<string | null>(null)
	/** `ask`: the browser wants the person's leave again before the folder can be written (a click). */
	access = $state<'none' | 'ask' | 'ok'>('none')
	busy = $state(false)
	/** When the open workspace was last backed up (ms); null when it never was, or isn't known yet. */
	last = $state<number | null>(null)
	error = $state<string | null>(null)
	/** Every snapshot in the folder, newest first. */
	saved = $state<SavedBackup[]>([])

	private root: Dir | null = null
	/** The vault's change count at the last look, and when that was. */
	private seenWrites = -1
	private lookedAt = 0
	/** The vault whose `last` is loaded. */
	private lastFor = ''
	private started = false

	/** Reads the saved folder and starts the clock. Once, on start. */
	async start() {
		if (this.started || typeof indexedDB === 'undefined') return
		this.started = true
		try {
			const dir = await idb<Dir | undefined>('readonly', (s) => s.get('root') as IDBRequest<Dir | undefined>)
			if (dir) await this.take(dir, false)
		} catch {
			/* no IndexedDB here: no saved folder */
		}
		setInterval(() => void this.tick(), TICK)
		document.addEventListener('visibilitychange', () => {
			if (document.visibilityState === 'hidden') void this.tick(true)
		})
	}

	private async take(dir: Dir, ask: boolean) {
		this.root = dir
		this.folder = dir.name
		const state = dir.queryPermission ? await dir.queryPermission({ mode: 'readwrite' }) : 'granted'
		if (state === 'granted') this.access = 'ok'
		else if (ask && dir.requestPermission && (await dir.requestPermission({ mode: 'readwrite' })) === 'granted') this.access = 'ok'
		else this.access = 'ask'
		if (this.access === 'ok') await this.refresh().catch(() => {})
	}

	/** Shows the folder picker and backs up to what's picked (from a click). False when the person cancels. */
	async choose(): Promise<boolean> {
		if (!this.can) return false
		let dir: Dir
		try {
			dir = await window.showDirectoryPicker!({ id: 'parasol-writer-backups', mode: 'readwrite' })
		} catch {
			return false
		}
		await idb('readwrite', (s) => s.put(dir, 'root')).catch(() => {})
		this.error = null
		this.lastFor = ''
		await this.take(dir, true)
		if (this.access === 'ok' && currentVault()) await this.run()
		return true
	}

	/** Asks the browser for leave to write the folder again (from a click). */
	async allow(): Promise<boolean> {
		if (this.root) await this.take(this.root, true)
		if (this.access === 'ok') void this.tick()
		return this.access === 'ok'
	}

	/** Stops backing up. The folder and what's in it stay. */
	async turnOff() {
		await idb('readwrite', (s) => s.delete('root')).catch(() => {})
		this.root = null
		this.folder = null
		this.access = 'none'
		this.last = null
		this.saved = []
		this.error = null
	}

	/** The clock: a backup when the vault changed and the last look is old enough. */
	private async tick(leaving = false) {
		const vault = currentVault()
		if (!this.root || this.access !== 'ok' || this.busy || !vault?.main) return
		if (vault.writes === this.seenWrites) return
		const since = Date.now() - Math.max(this.lookedAt, this.lastFor === vault.id ? (this.last ?? 0) : 0)
		if (since < (leaving ? ON_LEAVE : BACKUP_EVERY)) return
		await this.run().catch(() => {})
	}

	/** This workspace's folder in the backup folder: the one made for its vault before, whatever it's named now, or a new one. */
	private async workspaceDir(root: Dir, vault: string, create: boolean): Promise<Dir | null> {
		const tail = ` (${vault.slice(0, 8)})`
		const had = (await names(root, 'directory')).find((n) => n.endsWith(tail))
		if (had) return root.getDirectoryHandle(had)
		return create ? root.getDirectoryHandle(`${safe(workspaces.info.name)}${tail}`, { create: true }) : null
	}

	/**
	 * Backs the open workspace up now. A manual backup (Back Up Now) is written even when nothing
	 * changed, and is never thinned out. Throws, with `error` set, when the folder can't be written.
	 */
	async run(manual = false): Promise<BackupResult> {
		const vault = currentVault()
		const root = this.root
		if (!root || this.access !== 'ok' || !vault?.main || this.busy) return 'skipped'
		this.busy = true
		const writes = vault.writes
		try {
			const dir = (await this.workspaceDir(root, vault.id, true))!
			const snapshots = await dir.getDirectoryHandle('snapshots', { create: true })
			const media = await dir.getDirectoryHandle('media', { create: true })
			const held = await names(media, 'file')
			const snap = await vault.snapshot(held.map(hashOf))
			const sha = await sha256(snap.db)
			const before = (await names(snapshots, 'file')).filter((n) => n.endsWith('.parasol')).map((n) => readBackupName(n.slice(0, -8))).filter((b) => b !== null)
			const newest = before.sort((a, b) => b.at - a.at)[0]
			if (!manual && newest) {
				const note = await this.note(snapshots, newest.name)
				if (note?.sha === sha) {
					this.looked(vault.id, writes, newest.at)
					return 'unchanged'
				}
			}
			// Media first, so a snapshot never refers to a file that isn't there.
			const fileOf = new Map(held.map((n) => [hashOf(n), n]))
			for (const f of snap.fresh) {
				const name = `${f.hash}${extOf(f.name)}`
				await write(media, name, f.bytes)
				fileOf.set(f.hash, name)
			}
			const at = Date.now()
			const name = backupName(at, manual)
			await write(snapshots, `${name}.parasol`, snap.db)
			// Read back: the file on disk is the snapshot, whole.
			if ((await sha256(await read(snapshots, `${name}.parasol`))) !== sha) {
				await snapshots.removeEntry(`${name}.parasol`).catch(() => {})
				throw new Error('The backup didn’t match what was written. It wasn’t kept.')
			}
			const note: Note = { v: 1, at, vault: vault.id, workspace: workspaces.info.name, sha, size: snap.db.byteLength, media: snap.media.map((m) => fileOf.get(m.hash) ?? m.hash) }
			await write(snapshots, `${name}.json`, JSON.stringify(note, null, '\t'))
			await this.thin(snapshots, media, [...before, { name, at, manual }], at)
			this.error = null
			this.looked(vault.id, writes, at)
			await this.refresh().catch(() => {})
			return 'saved'
		} catch (e) {
			const err = e as Error
			if (err.name === 'NotAllowedError' || err.name === 'SecurityError') this.access = 'ask'
			this.error = err.name === 'NotFoundError' ? 'The backup folder wasn’t found. Choose it again.' : err.message || 'The backup couldn’t be written.'
			throw e
		} finally {
			this.busy = false
		}
	}

	private looked(vault: string, writes: number, last: number) {
		this.seenWrites = writes
		this.lookedAt = Date.now()
		this.lastFor = vault
		this.last = last
	}

	private async note(snapshots: Dir, name: string): Promise<Note | null> {
		try {
			return JSON.parse(new TextDecoder().decode(await read(snapshots, `${name}.json`))) as Note
		} catch {
			return null
		}
	}

	/** Thins the snapshots out (ladder.ts), then removes media none of the rest needs. */
	private async thin(snapshots: Dir, media: Dir, all: { name: string; at: number; manual?: boolean }[], now: number) {
		const drop = new Set(prunable(all, now))
		for (const name of drop) {
			await snapshots.removeEntry(`${name}.parasol`).catch(() => {})
			await snapshots.removeEntry(`${name}.json`).catch(() => {})
		}
		const needed = new Set<string>()
		for (const b of all) {
			if (drop.has(b.name)) continue
			const note = await this.note(snapshots, b.name)
			// A snapshot whose note can't be read: what it needs isn't known, so no media is removed.
			if (!note) return
			for (const m of note.media) needed.add(m)
		}
		for (const file of await names(media, 'file')) if (!needed.has(file)) await media.removeEntry(file).catch(() => {})
	}

	/** Reads the folder again: every workspace's snapshots, and when the open one was last backed up. */
	async refresh() {
		const root = this.root
		if (!root || this.access !== 'ok') return
		const out: SavedBackup[] = []
		for (const dir of await names(root, 'directory')) {
			const m = /^(.*) \(([0-9a-f]{8})\)$/.exec(dir)
			if (!m) continue
			const snapshots = await (await root.getDirectoryHandle(dir)).getDirectoryHandle('snapshots').catch((): null => null)
			if (!snapshots) continue
			for (const file of await names(snapshots, 'file')) {
				const b = file.endsWith('.parasol') ? readBackupName(file.slice(0, -8)) : null
				if (b) out.push({ dir, workspace: m[1], name: b.name, at: b.at, manual: !!b.manual })
			}
		}
		this.saved = out.sort((a, b) => b.at - a.at)
		const vault = currentVault()
		if (vault) {
			const tail = ` (${vault.id.slice(0, 8)})`
			this.last = this.saved.find((b) => b.dir.endsWith(tail))?.at ?? null
			this.lastFor = vault.id
		}
	}

	/**
	 * Restores a snapshot as a new workspace, with its media from the folder, and gives the
	 * workspace's id. `missed` hears how many files the folder no longer had.
	 */
	async restore(b: SavedBackup, missed?: (count: number) => void): Promise<string> {
		if (!this.root) throw new Error('Choose the backup folder first.')
		const dir = await this.root.getDirectoryHandle(b.dir)
		const bytes = await read(await dir.getDirectoryHandle('snapshots'), `${b.name}.parasol`)
		const media = await dir.getDirectoryHandle('media').catch((): null => null)
		const fileOf = new Map((media ? await names(media, 'file') : []).map((n) => [hashOf(n), n]))
		const get = async (hash: string) => {
			const name = fileOf.get(hash)
			if (!media || !name) return null
			const data = await read(media, name)
			// A file that no longer matches its name is damaged: better empty than wrong.
			return (await sha256(data)) === hash ? data : null
		}
		return restoreBackup(new File([bytes as BlobPart], `${b.workspace}.parasol`), get, missed)
	}
}

export const backups = new Backups()
