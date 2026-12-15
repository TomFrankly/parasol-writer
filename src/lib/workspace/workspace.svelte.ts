/**
 * The workspace: the folders the person opened (each a root), every folder and note under them,
 * and the tags in the notes. The disk is the truth: this is a picture of it, re-read after each
 * change the app makes and when the window comes back into focus.
 *
 * Ids are "<root id>:<path>", the root's own folder "<root id>:". File actions (new, rename, move,
 * delete) go through here and report what they did as a FileStep, which the edit history keeps
 * and can undo.
 */
import { moveRevisions } from '../history/revisions'
import { freeName, safeName } from '../fs/names'
import { baseName, isNote, join, parentOf, stem, type RootFS } from '../fs/types'
import { plainLines, snippetOf, tagsOf } from './tags'

export type Root = {
	id: string
	name: string
	kind: 'folder' | 'private'
	/** null while a picked folder waits for leave to write (the browser asks after a click). */
	fs: RootFS | null
}

export type Folder = { id: string; root: string; path: string; name: string; parent: string | null }

export type Note = {
	id: string
	root: string
	path: string
	folder: string
	title: string
	modified: number
	snippet: string
	tags: string[]
}

export type Tag = { id: string; label: string; count: number }

/** One file action, as the edit history keeps it: enough to undo and redo it. */
export type FileStep =
	| { kind: 'create'; root: string; path: string; text: string }
	| { kind: 'mkdir'; root: string; path: string }
	| { kind: 'move'; root: string; from: string; to: string; what: 'note' | 'folder' }
	| { kind: 'trash'; root: string; path: string; trashed: string; what: 'note' | 'folder' }

/** The app's own folder in each root: the trash and revisions. Hidden from the tree. */
export const APP_DIR = '.parasol'
export const TRASH_DIR = `${APP_DIR}/trash`
const TRASH_DAYS = 30

const SKIP = new Set(['node_modules'])
const hidden = (name: string) => name.startsWith('.') || SKIP.has(name)
export const idOf = (root: string, path: string) => `${root}:${path}`
export function splitId(id: string): { root: string; path: string } {
	const i = id.indexOf(':')
	return { root: id.slice(0, i), path: id.slice(i + 1) }
}
const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })

export class Workspace {
	roots = $state<Root[]>([])
	folders = $state<Folder[]>([])
	notes = $state<Note[]>([])
	/** What the notes list shows: a folder's notes, or a tag's. */
	folder = $state<string | null>(null)
	tag = $state<string | null>(null)
	/** The note picked in the list. */
	note = $state<string | null>(null)
	/** Open folders in the sidebar. */
	open = $state<Record<string, boolean>>({})
	/** True once every root has been read once. */
	ready = $state(false)

	/** Text read from disk, by note id, with the time it was read at: the index's cache. */
	private cache = new Map<string, { modified: number; snippet: string; tags: string[] }>()
	/** Each note's plain text, a line per paragraph, for search and the palette's preview. Not reactive: search reads it as it's asked. */
	private lines = new Map<string, string[]>()

	/** A note's plain text, a line per paragraph (empty until the note has been read once). */
	linesOf(id: string): string[] {
		return this.lines.get(id) ?? []
	}

	get tags(): Tag[] {
		const m = new Map<string, Tag>()
		for (const n of this.notes)
			for (const t of n.tags) {
				const k = t.toLowerCase()
				const tag = m.get(k)
				if (tag) tag.count++
				else m.set(k, { id: k, label: t, count: 1 })
			}
		return [...m.values()].sort((a, b) => a.label.localeCompare(b.label, undefined, { sensitivity: 'base' }))
	}

	rootOf(id: string): Root | undefined {
		return this.roots.find((r) => r.id === splitId(id).root)
	}
	fsOf(id: string): RootFS {
		const fs = this.rootOf(id)?.fs
		if (!fs) throw new Error('This folder needs access first')
		return fs
	}
	foldersIn(parent: string | null): Folder[] {
		return this.folders.filter((f) => f.parent === parent)
	}
	notesIn(folder: string): Note[] {
		return this.notes.filter((n) => n.folder === folder)
	}
	/** A folder and every folder above it, outermost first. */
	pathTo(id: string | null): Folder[] {
		const out: Folder[] = []
		for (let f = this.folders.find((x) => x.id === id); f; f = this.folders.find((x) => x.id === f!.parent)) out.unshift(f)
		return out
	}
	/** A folder's list also shows the notes in the folders inside it (Settings › General). */
	subfolders = $state(false)

	/** A folder's notes, and with `deep` those of every folder inside it. */
	notesUnder(folder: string, deep: boolean): Note[] {
		if (!deep) return this.notesIn(folder)
		const inside = folder.endsWith(':') ? folder : `${folder}/`
		return this.notes.filter((n) => n.folder === folder || n.folder.startsWith(inside))
	}
	/** The notes the list shows, newest first. */
	shown(): Note[] {
		const list = this.tag ? this.notes.filter((n) => n.tags.some((t) => t.toLowerCase() === this.tag)) : this.folder ? this.notesUnder(this.folder, this.subfolders) : []
		return list.sort((a, b) => b.modified - a.modified)
	}

	pickFolder(id: string) {
		this.folder = id
		this.tag = null
	}
	pickTag(id: string) {
		this.tag = id
	}
	setOpen(id: string, open: boolean) {
		this.open = { ...this.open, [id]: open }
	}

	// Reading the disk.

	addRoot(root: Root) {
		this.roots = [...this.roots.filter((r) => r.id !== root.id), root]
	}
	removeRoot(id: string) {
		this.roots = this.roots.filter((r) => r.id !== id)
		this.folders = this.folders.filter((f) => f.root !== id)
		this.notes = this.notes.filter((n) => n.root !== id)
		if (this.folder && splitId(this.folder).root === id) this.folder = null
		if (this.note && splitId(this.note).root === id) this.note = null
	}

	/** Reads every root again (or one), keeping what's picked if it's still there. */
	async refresh(only?: string) {
		const gen = ++this.gen
		const folders: Folder[] = only ? this.folders.filter((f) => f.root !== only) : []
		const notes: Note[] = only ? this.notes.filter((n) => n.root !== only) : []
		for (const root of this.roots) {
			if (only && root.id !== only) continue
			if (!root.fs) {
				folders.push({ id: idOf(root.id, ''), root: root.id, path: '', name: root.name, parent: null })
				continue
			}
			await this.walk(root, '', null, folders, notes)
		}
		// A rename, a move or a later read changed things while this one read the disk: its list is stale.
		if (gen !== this.gen) return
		this.folders = folders
		this.notes = notes
		const ids = new Set(notes.map((n) => n.id))
		const fids = new Set(folders.map((f) => f.id))
		if (this.note && !ids.has(this.note)) this.note = null
		if (this.folder && !fids.has(this.folder)) this.folder = folders.find((f) => f.parent === null)?.id ?? null
		if (!this.folder && folders.length) this.folder = folders[0].id
		this.ready = true
		void this.index()
	}

	private async walk(root: Root, path: string, parent: string | null, folders: Folder[], notes: Note[]) {
		const id = idOf(root.id, path)
		folders.push({ id, root: root.id, path, name: path ? baseName(path) : root.name, parent })
		let entries
		try {
			entries = await root.fs!.list(path)
		} catch {
			return
		}
		for (const e of entries.sort(byName)) {
			if (hidden(e.name)) continue
			const p = join(path, e.name)
			if (e.kind === 'directory') await this.walk(root, p, id, folders, notes)
			else if (isNote(e.name)) {
				const nid = idOf(root.id, p)
				const old = this.notes.find((n) => n.id === nid)
				notes.push({ id: nid, root: root.id, path: p, folder: id, title: stem(e.name), modified: old?.modified ?? 0, snippet: old?.snippet ?? '', tags: old?.tags ?? [] })
			}
		}
	}

	private indexing = false
	/** Reads each note whose file changed since it was last read: its time, snippet and tags. */
	private async index() {
		if (this.indexing) return
		this.indexing = true
		try {
			let changed = false
			for (const n of this.notes) {
				const fs = this.rootOf(n.id)?.fs
				if (!fs) continue
				const info = await fs.stat(n.path).catch((): null => null)
				if (!info) continue
				const hit = this.cache.get(n.id)
				if (hit && hit.modified === info.modified) {
					if (n.modified !== info.modified || n.snippet !== hit.snippet) Object.assign(n, { modified: info.modified, snippet: hit.snippet, tags: hit.tags })
					continue
				}
				const { text } = await fs.read(n.path).catch(() => ({ text: '' }))
				const entry = { modified: info.modified, snippet: snippetOf(text), tags: tagsOf(text) }
				this.cache.set(n.id, entry)
				this.lines.set(n.id, plainLines(text))
				Object.assign(n, entry)
				changed = true
			}
			if (changed) this.notes = [...this.notes]
		} finally {
			this.indexing = false
		}
	}

	/** After the app writes a note: its row's time, snippet and tags, without re-reading the disk. */
	noteWritten(id: string, text: string, modified: number) {
		const entry = { modified, snippet: snippetOf(text), tags: tagsOf(text) }
		this.cache.set(id, entry)
		this.lines.set(id, plainLines(text))
		const n = this.notes.find((x) => x.id === id)
		if (n) {
			Object.assign(n, entry)
			this.notes = [...this.notes]
		}
	}

	// File actions. Each returns the step it took, for the edit history.

	private async taken(root: string, folder: string) {
		const fs = this.roots.find((r) => r.id === root)!.fs!
		const names = new Set((await fs.list(folder)).map((e) => e.name.toLowerCase()))
		return (n: string) => names.has(n)
	}

	async newNote(folderId: string, title = 'Untitled', text = ''): Promise<{ id: string; step: FileStep }> {
		const { root, path: folder } = splitId(folderId)
		const name = freeName(safeName(title), '.md', await this.taken(root, folder))
		const path = join(folder, name)
		await this.fsOf(folderId).write(path, text)
		await this.refresh(root)
		return { id: idOf(root, path), step: { kind: 'create', root, path, text } }
	}

	async newFolder(parentId: string, name = 'New Folder'): Promise<{ id: string; step: FileStep }> {
		const { root, path: parent } = splitId(parentId)
		const path = join(parent, freeName(safeName(name, 'New Folder'), '', await this.taken(root, parent)))
		await this.fsOf(parentId).mkdir(path)
		this.setOpen(parentId, true)
		await this.refresh(root)
		return { id: idOf(root, path), step: { kind: 'mkdir', root, path } }
	}

	/** Renames a note's file from its title, keeping its extension. Null when the name is unchanged. */
	async renameNote(id: string, title: string): Promise<{ id: string; step: FileStep } | null> {
		const { root, path } = splitId(id)
		const ext = /\.(md|markdown)$/i.exec(path)?.[0] ?? '.md'
		const base = safeName(title)
		if (`${base}${ext}` === baseName(path)) return null
		const taken = await this.taken(root, parentOf(path))
		const name = freeName(base, ext, (n) => n !== baseName(path).toLowerCase() && taken(n))
		return this.move(id, join(parentOf(path), name), 'note')
	}

	async renameFolder(id: string, name: string): Promise<{ id: string; step: FileStep } | null> {
		const { root, path } = splitId(id)
		if (!path) return null
		const base = safeName(name, 'New Folder')
		if (base === baseName(path)) return null
		const taken = await this.taken(root, parentOf(path))
		return this.move(id, join(parentOf(path), freeName(base, '', (n) => n !== baseName(path).toLowerCase() && taken(n))), 'folder')
	}

	/** Moves a note or folder into another folder of the same root. Null when it's already there. */
	async moveInto(id: string, folderId: string, what: 'note' | 'folder'): Promise<{ id: string; step: FileStep } | null> {
		const { root, path } = splitId(id)
		const to = splitId(folderId)
		if (to.root !== root) throw new Error('Moving between folders you opened separately isn’t supported yet')
		if (parentOf(path) === to.path) return null
		if (what === 'folder' && (to.path === path || to.path.startsWith(`${path}/`))) return null
		const name = baseName(path)
		const ext = what === 'note' ? (/\.(md|markdown)$/i.exec(name)?.[0] ?? '') : ''
		const free = freeName(name.slice(0, name.length - ext.length), ext, await this.taken(root, to.path))
		this.setOpen(folderId, true)
		return this.move(id, join(to.path, free), what)
	}

	private async move(id: string, to: string, what: 'note' | 'folder') {
		const { root, path } = splitId(id)
		await this.fsOf(id).rename(path, to)
		await moveRevisions(this.fsOf(id), path, to).catch(() => {})
		this.rekey(root, path, to)
		await this.refresh(root)
		return { id: idOf(root, to), step: { kind: 'move', root, from: path, to, what } as FileStep }
	}

	/** Bumped by each read of the disk and each rename or move, so a read that's overtaken is dropped. */
	private gen = 0

	/** Keeps what's picked, open and cached when a path changes under it. */
	private rekey(root: string, from: string, to: string) {
		this.gen++
		const move = (id: string | null) => {
			if (!id) return id
			const s = splitId(id)
			if (s.root !== root) return id
			if (s.path === from) return idOf(root, to)
			if (s.path.startsWith(`${from}/`)) return idOf(root, to + s.path.slice(from.length))
			return id
		}
		// The lists follow at once, so the notes list never shows a note that's no longer there.
		this.folders = this.folders.map((f) => {
			const id = move(f.id)!
			if (id === f.id) return f
			const path = splitId(id).path
			return { ...f, id, path, name: path ? baseName(path) : f.name, parent: move(f.parent) }
		})
		this.notes = this.notes.map((n) => {
			const id = move(n.id)!
			if (id === n.id) return n
			const path = splitId(id).path
			return { ...n, id, path, folder: move(n.folder)!, title: stem(baseName(path)) }
		})
		this.note = move(this.note)
		this.folder = move(this.folder)
		this.open = Object.fromEntries(Object.entries(this.open).map(([k, v]) => [move(k)!, v]))
		this.cache = new Map([...this.cache].map(([k, v]) => [move(k)!, v]))
		this.onrekey?.(move)
	}
	/** Told when ids change under a move, so open tabs and editors follow. */
	onrekey?: (move: (id: string | null) => string | null) => void

	/** Moves a note or folder to the root's trash (.parasol/trash/<time>/<path>). */
	async trash(id: string, what: 'note' | 'folder'): Promise<FileStep> {
		const { root, path } = splitId(id)
		const trashed = join(TRASH_DIR, new Date().toISOString().replace(/[:.]/g, '-'), path)
		await this.fsOf(id).rename(path, trashed)
		this.cache.delete(id)
		this.lines.delete(id)
		await this.refresh(root)
		return { kind: 'trash', root, path, trashed, what }
	}

	/** Empties trash older than 30 days. */
	async sweepTrash(root: Root) {
		if (!root.fs) return
		const cutoff = Date.now() - TRASH_DAYS * 86_400_000
		const days = await root.fs.list(TRASH_DIR).catch((): never[] => [])
		for (const d of days) {
			const t = Date.parse(d.name.replace(/^(\d{4}-\d\d-\d\d)T(\d\d)-(\d\d)-(\d\d)-(\d+)Z$/, '$1T$2:$3:$4.$5Z'))
			if (Number.isFinite(t) && t < cutoff) await root.fs.remove(join(TRASH_DIR, d.name)).catch(() => {})
		}
	}

	// Undo and redo of file steps: each checks the disk is as the step left it first.

	async undoStep(s: FileStep): Promise<void> {
		const fs = this.roots.find((r) => r.id === s.root)?.fs
		if (!fs) throw new Error('That folder isn’t open')
		if (s.kind === 'create') {
			const now = await fs.read(s.path).catch((): null => null)
			if (!now) return
			// A note typed in since is kept in the trash rather than lost.
			if (now.text !== s.text) await fs.rename(s.path, join(TRASH_DIR, new Date().toISOString().replace(/[:.]/g, '-'), s.path))
			else await fs.remove(s.path)
		} else if (s.kind === 'mkdir') {
			if ((await fs.list(s.path).catch((): never[] => [])).length) throw new Error('The folder isn’t empty any more')
			await fs.remove(s.path).catch(() => {})
		} else if (s.kind === 'move') {
			if (!(await fs.stat(s.to))) throw new Error(`“${baseName(s.to)}” has moved since`)
			if (await fs.stat(s.from)) throw new Error(`Something else is at “${s.from}” now`)
			await fs.rename(s.to, s.from)
			await moveRevisions(fs, s.to, s.from).catch(() => {})
			this.rekey(s.root, s.to, s.from)
		} else {
			if (!(await fs.stat(s.trashed))) throw new Error('It’s no longer in the trash')
			if (await fs.stat(s.path)) throw new Error(`Something else is at “${s.path}” now`)
			await fs.rename(s.trashed, s.path)
		}
		await this.refresh(s.root)
	}

	async redoStep(s: FileStep): Promise<void> {
		const fs = this.roots.find((r) => r.id === s.root)?.fs
		if (!fs) throw new Error('That folder isn’t open')
		if (s.kind === 'create') {
			if (await fs.stat(s.path)) throw new Error(`Something else is at “${s.path}” now`)
			await fs.write(s.path, s.text)
		} else if (s.kind === 'mkdir') await fs.mkdir(s.path)
		else if (s.kind === 'move') {
			if (!(await fs.stat(s.from))) throw new Error(`“${baseName(s.from)}” has moved since`)
			if (await fs.stat(s.to)) throw new Error(`Something else is at “${s.to}” now`)
			await fs.rename(s.from, s.to)
			await moveRevisions(fs, s.from, s.to).catch(() => {})
			this.rekey(s.root, s.from, s.to)
		} else {
			if (!(await fs.stat(s.path))) throw new Error('It’s gone since')
			await fs.rename(s.path, s.trashed)
		}
		await this.refresh(s.root)
	}
}
