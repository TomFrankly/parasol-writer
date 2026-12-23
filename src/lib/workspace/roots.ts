/**
 * Opening the workspace's roots: a folder the person picks, or the browser's private storage, and
 * the ones opened before (from IndexedDB) on start.
 */
import { HandleFS, canPickFolders, permitted, privateRoot } from '../fs/handle-fs'
import { forgetRoot, saveRoot, savedRoots, type SavedRoot } from '../fs/handles-db'
import { MemoryFS } from '../fs/memory-fs'
import type { RootFS } from '../fs/types'
import { storage } from './storage.svelte'
import { FIRST, workspaces } from './workspaces.svelte'
import type { Root, Workspace } from './workspace.svelte'

/** A new workspace's first notes (starter/index.ts). */
const starter = async (fs: RootFS, kept: 'folder' | 'private' | 'session') => (await import('../starter')).writeStarter(fs, kept)
/** A workspace that was given them opens on Welcome. */
const openWelcome = (ws: Workspace, root: string) => {
	const id = ws.notes.find((n) => n.id === `${root}:Welcome.md`)?.id
	if (id) ws.note = id
}

/** The handles of picked folders, so a locked one can ask for leave again from a click. */
const handles = new Map<string, FileSystemDirectoryHandle>()

const newId = () => Math.random().toString(36).slice(2, 10)

/**
 * A saved root opened again. Each kind has its branch: a new backend adds its kind to SavedRoot and
 * a case here (docs/storage-backends.md), and TypeScript points here until it has. A kind this
 * version doesn't know (saved by a newer one) fails plainly instead of being taken for a folder.
 */
async function rootFrom(saved: SavedRoot, ask = false): Promise<Root> {
	const kind = saved.kind
	switch (kind) {
		case 'private':
			return { id: saved.id, name: saved.name, kind, fs: new HandleFS(await privateRoot(saved.dir)) }
		case 'folder': {
			if (!saved.handle) throw new Error(`“${saved.name}” was saved without its folder`)
			handles.set(saved.id, saved.handle)
			const ok = await permitted(saved.handle, ask)
			return { id: saved.id, name: saved.name, kind, fs: ok ? new HandleFS(saved.handle) : null }
		}
		default: {
			const unknown: never = kind
			throw new Error(`“${saved.name}” is stored in a way this version can’t open (${String(unknown)})`)
		}
	}
}

/** A database workspace: its one vault, a SQLite database in this browser (sqlite-vault.ts). */
export const isDatabase = () => workspaces.info.kind === 'database'
/** The workspace runs on the Block Tree's store (a Block Tree, or Notes): pages and databases in a vault here, shown by src/panes/blocks, not the Markdown panes. */
export const isBlocks = () => workspaces.info.kind === 'blocks' || workspaces.info.kind === 'database'
/** A Notes workspace: the Block Tree's store in another shape, folders of notes (src/lib/blocks/notes.ts). */
export const isNotes = () => workspaces.info.kind === 'database'
/** The workspace's notes or pages are in a database vault in this browser (Notes, Block Tree). */
export const inVault = () => isDatabase() || isBlocks()

/** What runs when another tab changes the database vault: the app reads it again (App.svelte). */
let vaultChanged: () => void = () => {}
export const onVaultChange = (fn: () => void): void => void (vaultChanged = fn)

/** The file a database workspace's vault is kept in. */
export const vaultFile = (workspace: string) => `vault-${workspace}.sqlite3`
type Vault = import('../fs/sqlite-vault').Vault
/** This workspace's vault, once it's open. */
let openVaultNow: Vault | null = null
/** A Block Tree's vault, once open (block-tree.svelte.ts), for Download Backup. */
export const setBlockVault = (v: Vault): void => void (openVaultNow = v)
/** The open workspace's vault, for the automatic backups (backup/backups.svelte.ts); null for a Markdown Files workspace. */
export const currentVault = (): Vault | null => openVaultNow

/** What a restore says when a snapshot from a backup folder is opened without that folder's media. */
export const NEEDS_MEDIA = 'This backup keeps its images and recordings in the media folder beside it. Choose the backup folder in Settings › Backups and restore it from there.'

/**
 * Download Backup: the vault's database, as one `.parasol` file (a SQLite database inside), named for the workspace and the day. It
 * restores as a new workspace (`restoreBackup`), here or in another browser.
 */
export async function backupVault(): Promise<File> {
	if (!openVaultNow) throw new Error('The vault isn’t open')
	const bytes = await openVaultNow.exportDb()
	const day = new Date().toLocaleDateString('en-CA')
	const name = `${workspaces.info.name.replace(/[\\/:*?"<>|]/g, '-')} ${day}.parasol`
	return new File([bytes as BlobPart], name, { type: 'application/x-parasol' })
}

/**
 * Restore from Backup: a new workspace (Notes or Block Tree, as the backup is) holding the backup in `file`, named for it. It's a
 * copy, so it has its own vault id. Throws, saying why, if the file isn't a backup; nothing is added.
 * A snapshot from a backup folder gets its files' bytes from `media` (by hash); without it, it is refused.
 */
export async function restoreBackup(file: File, media?: (hash: string) => Promise<Uint8Array | null>, missed?: (count: number) => void): Promise<string> {
	const { restoreVault } = await import('../fs/sqlite-vault')
	const name = file.name.replace(/\.(parasol|sqlite3?|db)$/i, '').replace(/ \d{4}-\d{2}-\d{2}$/, '')
	const w = workspaces.add(name, 'database')
	try {
		const { kind, missing } = await restoreVault(vaultFile(w.id), new Uint8Array(await file.arrayBuffer()), media)
		if (missing && !media) throw new Error(NEEDS_MEDIA)
		if (missing) missed?.(missing)
		if (kind === 'blocks') workspaces.setKind(w.id, 'blocks')
		return w.id
	} catch (e) {
		workspaces.remove(w.id)
		await deleteDatabase(w.id).catch(() => {})
		throw e
	}
}

/** Deletes a database workspace's vault from this browser (when the workspace is removed). */
export async function deleteDatabase(workspace: string): Promise<void> {
	const { deleteVault } = await import('../fs/sqlite-vault')
	await deleteVault(vaultFile(workspace))
}

/**
 * Opens a database workspace's vault, with a first note in it the first time. Its file is named for
 * the workspace, so each database workspace has its own; every tab can have it open (sqlite-vault.ts).
 */
async function openDatabase(ws: Workspace) {
	const { openVault } = await import('../fs/sqlite-vault')
	const vault = await openVault(vaultFile(workspaces.current), () => vaultChanged())
	openVaultNow = vault
	void storage.request()
	const fresh = !(await vault.fs.list('')).length
	if (fresh) await starter(vault.fs, 'private')
	const root: Root = { id: `db-${workspaces.current}`, name: workspaces.info.name, kind: 'database', fs: vault.fs }
	ws.addRoot(root)
	await ws.refresh(root.id)
	ws.pickFolder(`${root.id}:`)
	if (fresh) openWelcome(ws, root.id)
}

/**
 * Opens the roots used before. Picked folders the browser hasn't let us write yet come back locked.
 * A database workspace opens its vault instead; what went wrong, when it can't, is returned.
 */
export async function restoreRoots(ws: Workspace): Promise<string | null> {
	if (isDatabase()) {
		try {
			await openDatabase(ws)
			return null
		} catch (e) {
			return e instanceof Error ? e.message : String(e)
		}
	}
	let saved: SavedRoot[] = []
	try {
		// Only the current workspace's folders.
		saved = (await savedRoots()).filter((s) => (s.workspace ?? FIRST) === workspaces.current)
	} catch {
		/* no IndexedDB (a private window in some browsers): start empty */
	}
	for (const s of saved) ws.addRoot(await rootFrom(s).catch((): Root => ({ id: s.id, name: s.name, kind: s.kind, fs: null })))
	if (saved.some((s) => s.kind === 'private')) void storage.check()
	await ws.refresh()
	for (const r of ws.roots) void ws.sweepTrash(r)
	return null
}

/** Asks for leave to write a locked folder (must run from a click). */
export async function unlockRoot(ws: Workspace, id: string): Promise<boolean> {
	const h = handles.get(id)
	const r = ws.roots.find((x) => x.id === id)
	if (!h || !r) return false
	if (!(await permitted(h, true))) return false
	ws.addRoot({ ...r, fs: new HandleFS(h) })
	await ws.refresh(id)
	return true
}

/** Shows the folder picker and opens what's picked. Null when the person cancels. */
export async function openFolder(ws: Workspace): Promise<Root | null> {
	if (!canPickFolders()) return null
	let handle: FileSystemDirectoryHandle
	try {
		handle = await window.showDirectoryPicker!({ id: 'parasol-writer', mode: 'readwrite' })
	} catch {
		return null
	}
	for (const [id, h] of handles) if (await h.isSameEntry(handle)) return ws.roots.find((r) => r.id === id) ?? null
	const saved: SavedRoot = { id: newId(), name: handle.name, kind: 'folder', handle, workspace: workspaces.current }
	await saveRoot(saved).catch(() => {})
	const root = await rootFrom(saved)
	// A folder with nothing in it (hidden files aside) gets the first notes too; one with anything in it is left as it is.
	const fresh = !!root.fs && (await root.fs.list('')).every((e) => e.name.startsWith('.'))
	if (root.fs && fresh) await starter(root.fs, 'folder')
	ws.addRoot(root)
	await ws.refresh(root.id)
	ws.pickFolder(`${root.id}:`)
	if (fresh) openWelcome(ws, root.id)
	return root
}

/** What a private window says when it won't keep notes. */
export const PRIVATE_WINDOW = 'This browser can’t keep notes in a private window. Open Parasol Writer in a regular window.'

/**
 * Opens the browser's private storage, with a first note in it the first time, and asks the browser
 * to keep it (from the click that chose it). Throws PRIVATE_WINDOW when the browser refuses its
 * storage (Safari's Private Browsing).
 */
export async function openPrivate(ws: Workspace): Promise<Root> {
	const had = ws.roots.find((r) => r.kind === 'private')
	if (had) return had
	// Before anything waits, so it's still part of the click.
	void storage.request()
	// The first workspace's notes are in `Notes`, as before workspaces; each other one has its own folder.
	const first = workspaces.current === FIRST
	const dir = first ? undefined : `Notes-${workspaces.current}`
	try {
		await privateRoot(dir)
	} catch {
		throw new Error(PRIVATE_WINDOW)
	}
	const saved: SavedRoot = first ? { id: 'private', name: 'On This Device', kind: 'private' } : { id: `private-${workspaces.current}`, name: 'On This Device', kind: 'private', workspace: workspaces.current, dir }
	await saveRoot(saved).catch(() => {})
	const root = await rootFrom(saved)
	const fresh = !(await root.fs!.list('')).length
	if (fresh) await starter(root.fs!, 'private')
	ws.addRoot(root)
	await ws.refresh(root.id)
	ws.pickFolder(`${root.id}:`)
	if (fresh) openWelcome(ws, root.id)
	return root
}

/**
 * Notes for this window only, in memory: what a private window can use. Nothing is saved, so
 * closing the window loses them unless they're exported.
 */
export async function openSession(ws: Workspace): Promise<Root> {
	const had = ws.roots.find((r) => r.kind === 'session')
	if (had) return had
	const fs = new MemoryFS({}, { now: Date.now })
	await starter(fs, 'session')
	const root: Root = { id: 'session', name: 'Temporary Notes', kind: 'session', fs }
	ws.addRoot(root)
	await ws.refresh(root.id)
	ws.pickFolder(`${root.id}:`)
	openWelcome(ws, root.id)
	// Closing the window loses them: the browser asks first.
	addEventListener('beforeunload', (e) => {
		if (ws.roots.some((r) => r.id === root.id)) e.preventDefault()
	})
	return root
}

/** Takes a root out of the workspace. Its files stay where they are. */
export async function closeRoot(ws: Workspace, id: string) {
	await forgetRoot(id).catch(() => {})
	handles.delete(id)
	ws.removeRoot(id)
}
