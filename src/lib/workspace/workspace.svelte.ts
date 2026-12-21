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
import { baseName, isNote, join, parentOf, stem, type Entry, type RootFS } from '../fs/types'
import { plainLines, snippetOf, tagsOf } from './tags'
import { CreatedIndex, frontCreated } from './created'
import { filesOf } from '../editor/find-file'
import { isNoteFile, mover, relinked } from './relink'

export type Root = {
	id: string
	name: string
	/** A picked folder, the browser's storage, this window's memory (a private window: nothing is saved), or a database workspace's vault. */
	kind: 'folder' | 'private' | 'session' | 'database'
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
	/** When it was made (0 while unknown): its front matter's `created:` or `date:`, else when Writer first saw it (created.ts). */
	created: number
	snippet: string
	tags: string[]
}

export type Tag = { id: string; label: string; count: number }

/** Something in a root's Trash: one trashing, of a note or a folder, and where it was. */
export type Trashed = { root: string; stamp: string; at: number; path: string; trashed: string; what: 'note' | 'folder' | 'file'; name: string }

/** One file action, as the edit history keeps it: enough to undo and redo it. */
export type FileStep =
	| { kind: 'create'; root: string; path: string; text: string }
	| { kind: 'mkdir'; root: string; path: string }
	| { kind: 'move'; root: string; from: string; to: string; what: 'note' | 'folder' | 'file'; links?: Relink[] }
	| { kind: 'trash'; root: string; path: string; trashed: string; what: 'note' | 'folder' | 'file' }

/** A note whose links a move changed: its path after the move, and its text before and after. */
export type Relink = { path: string; was: string; now: string }

/** The app's own folder in each root: the trash and revisions. Hidden from the tree. */
export const APP_DIR = '.parasol'
export const TRASH_DIR = `${APP_DIR}/trash`
const TRASH_DAYS = 30

/** A trashing's folder name: the time, as a name a disk takes. */
export const trashStamp = (at = new Date()) => at.toISOString().replace(/[:.]/g, '-')
/** When a trash folder (or the note beside it) was made, from its name (NaN for another name). */
export const trashedAt = (name: string) => Date.parse(name.replace(/\.json$/, '').replace(/^(\d{4}-\d\d-\d\d)T(\d\d)-(\d\d)-(\d\d)-(\d+)Z$/, '$1T$2:$3:$4.$5Z'))

const SKIP = new Set(['node_modules'])
const hidden = (name: string) => name.startsWith('.') || SKIP.has(name)
/**
 * How a rescan lists a root's folders: the backend's `snapshot` when it has one (one call for the
 * whole root, its files' times included), else `list` folder by folder, with times only after the
 * window came back (`outside`).
 */
async function lister(fs: RootFS, outside: boolean): Promise<(path: string) => Promise<Entry[]>> {
	const walk = (path: string) => fs.list(path, outside ? { times: true } : undefined)
	if (!fs.snapshot) return walk
	let all
	try {
		all = await fs.snapshot('')
	} catch {
		return walk
	}
	const under = new Map<string, Entry[]>([['', []]])
	for (const e of all) {
		const dir = parentOf(e.path)
		const name = baseName(e.path)
		under.set(dir, [...(under.get(dir) ?? []), e.kind === 'file' ? { name, kind: 'file', modified: e.modified } : { name, kind: 'directory' }])
		if (e.kind === 'directory' && !under.has(e.path)) under.set(e.path, [])
	}
	return async (path) => under.get(path) ?? []
}
export const idOf = (root: string, path: string) => `${root}:${path}`
export function splitId(id: string): { root: string; path: string } {
	const i = id.indexOf(':')
	return { root: id.slice(0, i), path: id.slice(i + 1) }
}
const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })

/** The folder as it was, when nothing about it changed: its object, so what shows it doesn't redraw. */
function same(was: Map<string, Folder>, f: Folder): Folder {
	const old = was.get(f.id)
	return old && old.name === f.name && old.parent === f.parent ? old : f
}
/** The same items in the same order. */
const sameList = <T>(a: readonly T[], b: readonly T[]) => a.length === b.length && a.every((x, i) => x === b[i])
const sameTags = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((t, i) => t === b[i])

export class Workspace {
	roots = $state<Root[]>([])
	folders = $state<Folder[]>([])
	notes = $state<Note[]>([])
	/**
	 * Counts the reads of the disk. The lists keep their objects when nothing changed, so what shows
	 * files the lists leave out (a folder's attachments) reads again on this instead.
	 */
	reads = $state(0)
	/** What the notes list shows: a folder's notes, or a tag's. */
	folder = $state<string | null>(null)
	tag = $state<string | null>(null)
	/** All Notes, or Bookmarks, in place of a folder or tag. */
	special = $state<'all' | 'bookmarks' | null>(null)
	/** The bookmarked notes, in their order (the app keeps them; see bookmarks.svelte.ts). */
	bookmarks: () => string[] = () => []
	/** The note picked in the list. */
	note = $state<string | null>(null)
	/** Open folders in the sidebar. */
	open = $state<Record<string, boolean>>({})
	/** True once every root has been read once. */
	ready = $state(false)

	/** Text read from disk, by note id, with the time it was read at: the index's cache. */
	private cache = new Map<string, { modified: number; snippet: string; tags: string[]; front: number | null }>()
	/** Each root's Created index (created.ts), by root id. */
	private born = new Map<string, CreatedIndex>()
	/** A root's Created index, read from its app folder once. */
	private async bornOf(root: string): Promise<CreatedIndex> {
		let b = this.born.get(root)
		if (!b) this.born.set(root, (b = new CreatedIndex(() => this.roots.find((r) => r.id === root)?.fs ?? null)))
		await b.load()
		return b
	}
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
	/** The notes the list shows, newest first (Bookmarks: in their own order). */
	shown(): Note[] {
		if (this.special === 'bookmarks') {
			const by = new Map(this.notes.map((n) => [n.id, n]))
			return this.bookmarks().flatMap((id): Note[] => (by.has(id) ? [by.get(id)!] : []))
		}
		const list = this.special === 'all' ? [...this.notes] : this.tag ? this.notes.filter((n) => n.tags.some((t) => t.toLowerCase() === this.tag)) : this.folder ? this.notesUnder(this.folder, this.subfolders) : []
		return list.sort((a, b) => b.modified - a.modified)
	}
	/** Whether the list shows the note `id` now (`shown()`'s test, for one note). */
	lists(id: string): boolean {
		const n = this.notes.find((x) => x.id === id)
		if (!n) return false
		if (this.special === 'bookmarks') return this.bookmarks().includes(id)
		if (this.special === 'all') return true
		if (this.tag) return n.tags.some((t) => t.toLowerCase() === this.tag)
		if (!this.folder) return false
		const inside = this.folder.endsWith(':') ? this.folder : `${this.folder}/`
		return n.folder === this.folder || (this.subfolders && n.folder.startsWith(inside))
	}
	/** The list shows a folder's notes (not a tag's, All Notes or Bookmarks). */
	get inFolder(): boolean {
		return !this.tag && !this.special
	}

	pickFolder(id: string) {
		this.folder = id
		this.tag = null
		this.special = null
	}
	pickTag(id: string) {
		this.tag = id
		this.special = null
	}
	pickSpecial(which: 'all' | 'bookmarks') {
		this.special = which
		this.tag = null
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

	/**
	 * Reads every root's folders again (or one root's), keeping what's picked if it's still there.
	 * Then reads the notes it hasn't seen. `outside`: other apps may have changed notes (the window
	 * came back), so every note's time is checked too, from the folder listings (one call a folder).
	 * After the app's own file actions it isn't needed: the app already knows what it wrote.
	 */
	async refresh(only?: string, { outside = false }: { outside?: boolean } = {}) {
		const gen = ++this.gen
		const folders: Folder[] = only ? this.folders.filter((f) => f.root !== only) : []
		const notes: Note[] = only ? this.notes.filter((n) => n.root !== only) : []
		// Every note's modified time this pass learned: from the listings after the window came back,
		// and always from a backend's snapshot (where it costs nothing extra).
		const times = new Map<string, number>()
		// What's still there keeps its object, and a list that comes back the same isn't set again,
		// so the folder tree and the notes list only redraw what changed.
		const was = { folders: new Map(this.folders.map((f) => [f.id, f])), notes: new Map(this.notes.map((n) => [n.id, n])) }
		for (const root of this.roots) {
			if (only && root.id !== only) continue
			if (!root.fs) {
				folders.push(same(was.folders, { id: idOf(root.id, ''), root: root.id, path: '', name: root.name, parent: null }))
				continue
			}
			await this.walk(root, await lister(root.fs, outside), '', null, folders, notes, times, was)
		}
		// A rename, a move or a later read changed things while this one read the disk: its list is stale.
		if (gen !== this.gen) return
		if (!sameList(this.folders, folders)) this.folders = folders
		if (!sameList(this.notes, notes)) this.notes = notes
		const ids = new Set(notes.map((n) => n.id))
		// A note that's gone is forgotten, so one put back at its path (Undo after Delete) is read again.
		for (const id of this.cache.keys()) if (!ids.has(id)) this.cache.delete(id)
		for (const id of this.lines.keys()) if (!ids.has(id)) this.lines.delete(id)
		const fids = new Set(folders.map((f) => f.id))
		if (this.note && !ids.has(this.note)) this.note = null
		if (this.folder && !fids.has(this.folder)) this.folder = folders.find((f) => f.parent === null)?.id ?? null
		if (!this.folder && folders.length) this.folder = folders[0].id
		this.ready = true
		this.reads++
		void this.index(times, outside)
	}

	private async walk(
		root: Root,
		list: (path: string) => Promise<Entry[]>,
		path: string,
		parent: string | null,
		folders: Folder[],
		notes: Note[],
		times: Map<string, number>,
		was: { folders: Map<string, Folder>; notes: Map<string, Note> },
	) {
		const id = idOf(root.id, path)
		folders.push(same(was.folders, { id, root: root.id, path, name: path ? baseName(path) : root.name, parent }))
		let entries
		try {
			entries = await list(path)
		} catch {
			return
		}
		for (const e of entries.sort(byName)) {
			if (hidden(e.name)) continue
			const p = join(path, e.name)
			if (e.kind === 'directory') await this.walk(root, list, p, id, folders, notes, times, was)
			else if (isNote(e.name)) {
				const nid = idOf(root.id, p)
				if (e.modified !== undefined) times.set(nid, e.modified)
				const old = was.notes.get(nid)
				const title = stem(e.name)
				// A note still there, in the same folder under the same name, keeps its object (a move
				// renames its id at once, but its folder comes from here).
				if (old && old.folder === id && old.title === title) notes.push(old)
				else notes.push({ id: nid, root: root.id, path: p, folder: id, title, modified: old?.modified ?? 0, created: old?.created ?? 0, snippet: old?.snippet ?? '', tags: old?.tags ?? [] })
			}
		}
	}

	private indexing = false
	/**
	 * Asked for again while a pass ran: the pass runs once more, over the notes as they are now
	 * (checking every note's time if any of the asks wanted that: `null` when none did).
	 */
	private again: { times: Map<string, number>; outside: boolean } | null = null
	/**
	 * Reads the notes it hasn't read yet, and each whose file changed since it was read, going by
	 * `times` (the modified times the rescan learned). Without a time for a note, `outside` (the window
	 * came back: another app may have changed it) asks the backend; otherwise a note it has read is
	 * left alone, so a file action costs the same however many notes there are. Changed notes are read
	 * in one call where the backend can (`readMany`).
	 */
	private async index(times: Map<string, number> = new Map(), outside = false): Promise<void> {
		if (this.indexing) {
			this.again = { times: new Map([...(this.again?.times ?? []), ...times]), outside: outside || !!this.again?.outside }
			return
		}
		this.indexing = true
		try {
			let changed = false
			const touched = new Set<CreatedIndex>()
			// First every note's time, then the changed ones read, by root, then what the list shows.
			const now = new Map<string, number>()
			const stale = new Map<RootFS, Note[]>()
			for (const n of this.notes) {
				const fs = this.rootOf(n.id)?.fs
				if (!fs) continue
				const hit = this.cache.get(n.id)
				let modified = times.get(n.id) ?? (hit && !outside ? hit.modified : undefined)
				if (modified === undefined) {
					const info = await fs.stat(n.path).catch((): null => null)
					if (!info) continue
					modified = info.modified
				}
				now.set(n.id, modified)
				if (!hit || hit.modified !== modified) stale.set(fs, [...(stale.get(fs) ?? []), n])
			}
			for (const [fs, due] of stale) {
				const texts = fs.readMany ? await fs.readMany(due.map((n) => n.path)).catch(() => new Map<string, { text: string }>()) : null
				for (const n of due) {
					const text = texts ? (texts.get(n.path)?.text ?? '') : (await fs.read(n.path).catch(() => ({ text: '' }))).text
					this.cache.set(n.id, { modified: now.get(n.id)!, snippet: snippetOf(text), tags: tagsOf(text), front: frontCreated(text) })
					this.lines.set(n.id, plainLines(text))
				}
			}
			// Every root's Created index first, so the pass below never waits. A wait between two
			// notes lets everything that reads the notes run again after each one (the tag list, the
			// sort, the list itself), each over every note: with 2,000 notes that froze the page for
			// 13 seconds. All the notes change in one go, and what reads them runs once.
			const borns = new Map<string, CreatedIndex>()
			for (const root of new Set(this.notes.map((n) => n.root))) borns.set(root, await this.bornOf(root))
			for (const n of this.notes) {
				const hit = this.cache.get(n.id)
				const modified = now.get(n.id)
				if (!hit || modified === undefined) continue
				// Created: the front matter's, else the index's; a note seen for the first time is put down at its modified time.
				const born = borns.get(n.root)!
				if (born.get(n.path) === undefined) {
					born.set(n.path, modified)
					touched.add(born)
				}
				const created = hit.front ?? born.get(n.path) ?? 0
				if (n.modified !== hit.modified || n.snippet !== hit.snippet || !sameTags(n.tags, hit.tags) || n.created !== created) {
					Object.assign(n, { modified: hit.modified, snippet: hit.snippet, tags: hit.tags, created })
					changed = true
				}
			}
			for (const b of touched) void b.save()
			if (changed) this.notes = [...this.notes]
		} finally {
			this.indexing = false
		}
		if (this.again) {
			const { times: next, outside: wide } = this.again
			this.again = null
			await this.index(next, wide)
		}
	}

	/** After the app writes a note: its row's time, snippet and tags, without re-reading the disk. */
	noteWritten(id: string, text: string, modified: number) {
		const entry = { modified, snippet: snippetOf(text), tags: tagsOf(text), front: frontCreated(text) }
		this.cache.set(id, entry)
		this.lines.set(id, plainLines(text))
		const n = this.notes.find((x) => x.id === id)
		if (n) {
			const born = this.born.get(n.root)?.get(n.path)
			Object.assign(n, { modified, snippet: entry.snippet, tags: entry.tags, created: entry.front ?? born ?? n.created })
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
		// Writer saw it made: its Created is now.
		const born = await this.bornOf(root)
		born.set(path, Date.now())
		await this.fsOf(folderId).write(path, text)
		void born.save()
		await this.refresh(root)
		return { id: idOf(root, path), step: { kind: 'create', root, path, text } }
	}

	/** A copy of a note beside it, named as Finder names one ("Name copy", "Name copy 2"). */
	async duplicateNote(id: string): Promise<{ id: string; step: FileStep }> {
		const n = this.notes.find((x) => x.id === id)
		if (!n) throw new Error('That note is gone')
		const { text } = await this.fsOf(id).read(n.path)
		return this.newNote(n.folder, `${n.title || 'Untitled'} copy`, text)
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

	/** Renames a file that isn't a note (an attachment, a code file) to the name typed, extension and all. */
	async renameFile(id: string, typed: string): Promise<{ id: string; step: FileStep } | null> {
		const { root, path } = splitId(id)
		const dot = typed.trim().startsWith('.') ? '.' : ''
		const clean = dot + safeName(typed.trim().slice(dot.length), 'Untitled')
		const at = clean.lastIndexOf('.')
		const [base, ext] = at > 0 ? [clean.slice(0, at), clean.slice(at)] : [clean, '']
		if (clean === baseName(path)) return null
		const taken = await this.taken(root, parentOf(path))
		return this.move(id, join(parentOf(path), freeName(base, ext, (n) => n !== baseName(path).toLowerCase() && taken(n))), 'note')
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
		if (!path) throw new Error('An opened folder can’t be moved; close it instead')
		if (what === 'folder' && (to.path === path || to.path.startsWith(`${path}/`))) return null
		const name = baseName(path)
		const ext = what === 'note' ? (/\.(md|markdown)$/i.exec(name)?.[0] ?? '') : ''
		const free = freeName(name.slice(0, name.length - ext.length), ext, await this.taken(root, to.path))
		this.setOpen(folderId, true)
		return this.move(id, join(to.path, free), what)
	}

	private async move(id: string, to: string, what: 'note' | 'folder') {
		const { root, path } = splitId(id)
		if (!path || !to) throw new Error('An opened folder can’t be moved; close it instead')
		await this.fsOf(id).rename(path, to)
		await moveRevisions(this.fsOf(id), path, to).catch(() => {})
		await this.bornMoved(root, path, to)
		this.rekey(root, path, to)
		const links = await this.relink(root, path, to)
		await this.refresh(root)
		return { id: idOf(root, to), step: { kind: 'move', root, from: path, to, what, ...(links.length ? { links } : {}) } as FileStep }
	}

	/**
	 * After a move: links to what moved, in every note of its folder, and the moved notes' own relative
	 * links, are changed to find it again (see relink.ts). Nothing in the app's own or another hidden
	 * folder (the trash) is followed.
	 */
	private async relink(root: string, from: string, to: string): Promise<Relink[]> {
		const hidden = (p: string) => p.split('/').some((s) => s.startsWith('.'))
		if (hidden(from) || hidden(to)) return []
		const fs = this.fsOf(idOf(root, ''))
		await this.onbeforerelink?.()
		const now = await filesOf(fs, true)
		const back = mover(to, from)
		const before = now.map(back)
		const moved = mover(from, to)
		const notes = now.filter(isNoteFile)
		const out: Relink[] = []
		for (let i = 0; i < notes.length; i += 16)
			await Promise.all(
				notes.slice(i, i + 16).map(async (p) => {
					const was = await fs.read(p).then((f) => f.text, (): null => null)
					if (was === null) return
					const next = relinked(was, back(p), p, before, moved)
					if (next === null) return
					await fs.write(p, next)
					out.push({ path: p, was, now: next })
				}),
			)
		if (out.length) this.onrelinked?.(out.map((l) => idOf(root, l.path)))
		return out
	}
	/** A move undone or done again: its link changes go back or come back, in notes no one has changed since. */
	private async putLinks(root: string, fs: RootFS, links: Relink[] | undefined, back: boolean, at: (path: string) => string) {
		if (!links?.length) return
		const ids: string[] = []
		for (const l of links) {
			const path = at(l.path)
			const cur = await fs.read(path).then((f) => f.text, (): null => null)
			if (cur !== (back ? l.now : l.was)) continue
			await fs.write(path, back ? l.was : l.now)
			ids.push(idOf(root, path))
		}
		if (ids.length) this.onrelinked?.(ids)
	}

	/** A note or folder moved: its Created entries (and those of the notes in it) follow. */
	private async bornMoved(root: string, from: string, to: string) {
		const born = await this.bornOf(root)
		// Into the app's own folder (a restore undone puts a note back in the trash): the trash isn't indexed.
		if (to === APP_DIR || to.startsWith(`${APP_DIR}/`)) born.take(from)
		else born.move(from, to)
		void born.save()
	}
	/** A note or folder went to the trash (or back): its Created entries are taken out, to travel with the trashing. */
	private async bornTaken(root: string, path: string) {
		const born = await this.bornOf(root)
		const taken = born.take(path)
		void born.save()
		return taken
	}
	/** Something came back from the trash to `to`: the Created entries its trashing kept go back in. */
	private async bornBack(root: string, fs: RootFS, stamp: string, to: string) {
		try {
			const m = JSON.parse((await fs.read(join(TRASH_DIR, `${stamp}.json`))).text) as { created?: unknown }
			const born = await this.bornOf(root)
			born.put(to, m.created)
			void born.save()
		} catch {
			// A trashing from before the index: the note is seen anew.
		}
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
	/** Before a move changes links in notes: what's typed in open notes is saved first. */
	onbeforerelink?: () => Promise<void>
	/** Notes whose text a move's link changes wrote (open ones read it again). */
	onrelinked?: (ids: string[]) => void

	/** What's in a folder, all the way down: its notes, its folders, and other files (the app doesn't show those). */
	async contents(id: string): Promise<{ notes: number; folders: number; other: number }> {
		const fs = this.fsOf(id)
		const out = { notes: 0, folders: 0, other: 0 }
		const walk = async (path: string) => {
			for (const e of await fs.list(path)) {
				if (e.kind === 'directory') {
					out.folders++
					await walk(join(path, e.name))
				} else if (isNote(e.name)) out.notes++
				else out.other++
			}
		}
		await walk(splitId(id).path)
		return out
	}

	/** Moves a note, folder or other file (a note's picture) to the root's trash (.parasol/trash/<time>/<path>). */
	async trash(id: string, what: 'note' | 'folder' | 'file'): Promise<FileStep> {
		const { root, path } = splitId(id)
		// An opened folder itself is closed, never trashed: that would empty the person's folder.
		if (!path || path === APP_DIR || path.startsWith(`${APP_DIR}/`)) throw new Error('An opened folder can’t be moved to the Trash; close it instead')
		const fs = this.fsOf(id)
		// Each trashing its own folder, even two in the same millisecond.
		let at = new Date()
		while (await fs.stat(join(TRASH_DIR, trashStamp(at)))) at = new Date(at.getTime() + 1)
		const stamp = trashStamp(at)
		const trashed = join(TRASH_DIR, stamp, path)
		await fs.rename(path, trashed)
		// The trash isn't indexed: its Created entries go with it, in the record beside it.
		const created = await this.bornTaken(root, path)
		// Beside it, what it was: the Trash lists it by this (a folder holding one note looks like the note).
		await fs.write(join(TRASH_DIR, `${stamp}.json`), JSON.stringify({ path, what, created })).catch(() => {})
		this.cache.delete(id)
		this.lines.delete(id)
		await this.refresh(root)
		return { kind: 'trash', root, path, trashed, what }
	}

	/**
	 * Empties trash older than 30 days. A clock that looks wrong (a trashing dated in the future, or
	 * the newest a year or more ago) empties nothing: the trash is kept rather than risk it.
	 */
	async sweepTrash(root: Root, now = Date.now()) {
		if (!root.fs) return
		const cutoff = now - TRASH_DAYS * 86_400_000
		const days = (await root.fs.list(TRASH_DIR).catch((): never[] => [])).map((d) => ({ name: d.name, at: trashedAt(d.name) }))
		const times = days.map((d) => d.at).filter(Number.isFinite)
		if (!times.length || Math.max(...times) > now + 86_400_000 || Math.max(...times) < now - 365 * 86_400_000) return
		for (const d of days) if (Number.isFinite(d.at) && d.at < cutoff) await root.fs.remove(join(TRASH_DIR, d.name), { recursive: !d.name.endsWith('.json') }).catch(() => {})
	}

	/** Everything in the open folders' Trash, newest first. */
	async trashed(): Promise<Trashed[]> {
		const out: Trashed[] = []
		for (const r of this.roots) {
			if (!r.fs) continue
			const entries = await r.fs.list(TRASH_DIR).catch((): never[] => [])
			const noted = new Set(entries.filter((e) => e.kind === 'file' && e.name.endsWith('.json')).map((e) => e.name.slice(0, -5)))
			for (const e of entries) {
				if (e.kind !== 'directory') continue
				let path = ''
				let what: 'note' | 'folder' | 'file' = 'folder'
				if (noted.has(e.name)) {
					try {
						const m = JSON.parse((await r.fs.read(join(TRASH_DIR, `${e.name}.json`))).text) as { path?: unknown; what?: unknown }
						if (typeof m.path === 'string' && m.path) ((path = m.path), (what = m.what === 'note' || m.what === 'file' ? m.what : 'folder'))
					} catch {
						/* read as one without a note, below */
					}
				}
				if (!path) {
					// Trash from before the note beside it: follow the one way down; a note at the end is the note.
					let at = ''
					for (;;) {
						const kids = (await r.fs.list(join(TRASH_DIR, e.name, at)).catch((): never[] => [])).filter((k) => !k.name.startsWith('.'))
						if (kids.length !== 1) break
						at = join(at, kids[0].name)
						if (kids[0].kind === 'file') {
							what = 'note'
							break
						}
					}
					if (!at || (what === 'note' && !isNote(at))) continue
					path = at
				}
				if (!(await r.fs.stat(join(TRASH_DIR, e.name, path)))) continue
				out.push({ root: r.id, stamp: e.name, at: trashedAt(e.name), path, trashed: join(TRASH_DIR, e.name, path), what, name: what === 'note' ? stem(baseName(path)) : baseName(path) })
			}
		}
		return out.sort((a, b) => (b.at || 0) - (a.at || 0))
	}

	/** Puts something back from the Trash where it was (beside, under a free name, if that's taken). */
	async restore(t: Trashed): Promise<{ id: string; step: FileStep }> {
		const fs = this.roots.find((r) => r.id === t.root)?.fs
		if (!fs) throw new Error('That folder isn’t open')
		const ext = t.what === 'note' ? (/\.(md|markdown)$/i.exec(t.path)?.[0] ?? '') : t.what === 'file' ? (/\.[^./]+$/.exec(t.path)?.[0] ?? '') : ''
		const base = baseName(t.path)
		const names = new Set((await fs.list(parentOf(t.path)).catch((): never[] => [])).map((e) => e.name.toLowerCase()))
		const to = join(parentOf(t.path), freeName(base.slice(0, base.length - ext.length), ext, (n) => names.has(n)))
		await fs.rename(t.trashed, to)
		await this.bornBack(t.root, fs, t.stamp, to)
		await this.tidyTrash(fs, t.stamp)
		await this.refresh(t.root)
		return { id: idOf(t.root, to), step: { kind: 'move', root: t.root, from: t.trashed, to, what: t.what } }
	}

	/** Deletes one trashing for good. The caller asks first. */
	async purge(t: Trashed) {
		const fs = this.roots.find((r) => r.id === t.root)?.fs
		if (!fs) throw new Error('That folder isn’t open')
		await fs.remove(join(TRASH_DIR, t.stamp), { recursive: true })
		await fs.remove(join(TRASH_DIR, `${t.stamp}.json`)).catch(() => {})
	}

	/** A trashing's folder, once it's empty (all of it put back), goes, with the note beside it. */
	private async tidyTrash(fs: RootFS, stamp: string) {
		const prune = async (path: string): Promise<boolean> => {
			const kids = await fs.list(path).catch((): never[] => [])
			let empty = true
			for (const k of kids) if (k.kind !== 'directory' || !(await prune(join(path, k.name)))) empty = false
			if (empty) await fs.remove(path).catch(() => {})
			return empty
		}
		if (await prune(join(TRASH_DIR, stamp))) await fs.remove(join(TRASH_DIR, `${stamp}.json`)).catch(() => {})
	}

	// Undo and redo of file steps: each checks the disk is as the step left it first.

	async undoStep(s: FileStep): Promise<void> {
		const fs = this.roots.find((r) => r.id === s.root)?.fs
		if (!fs) throw new Error('That folder isn’t open')
		if (s.kind === 'create') {
			const now = await fs.read(s.path).catch((): null => null)
			if (!now) return
			// A note typed in since is kept in the trash rather than lost.
			if (now.text !== s.text) await fs.rename(s.path, join(TRASH_DIR, trashStamp(), s.path))
			else await fs.remove(s.path)
			await this.bornTaken(s.root, s.path)
		} else if (s.kind === 'mkdir') {
			// Only an empty folder is undone; the remove itself refuses one with anything in it.
			const info = await fs.stat(s.path)
			if (!info) return
			if (info.kind !== 'directory' || (await fs.list(s.path)).length) throw new Error('The folder isn’t empty any more')
			await fs.remove(s.path)
		} else if (s.kind === 'move') {
			if (!(await fs.stat(s.to))) throw new Error(`“${baseName(s.to)}” has moved since`)
			if (await fs.stat(s.from)) throw new Error(`Something else is at “${s.from}” now`)
			await this.onbeforerelink?.()
			await this.putLinks(s.root, fs, s.links, true, (p) => p)
			await fs.rename(s.to, s.from)
			await moveRevisions(fs, s.to, s.from).catch(() => {})
			await this.bornMoved(s.root, s.to, s.from)
			this.rekey(s.root, s.to, s.from)
		} else {
			if (!(await fs.stat(s.trashed))) throw new Error('It’s no longer in the trash')
			if (await fs.stat(s.path)) throw new Error(`Something else is at “${s.path}” now`)
			await fs.rename(s.trashed, s.path)
			const stamp = s.trashed.slice(TRASH_DIR.length + 1).split('/')[0]
			if (stamp) await this.bornBack(s.root, fs, stamp, s.path)
			if (stamp) await this.tidyTrash(fs, stamp)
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
			await this.bornMoved(s.root, s.from, s.to)
			this.rekey(s.root, s.from, s.to)
			await this.onbeforerelink?.()
			await this.putLinks(s.root, fs, s.links, false, (p) => p)
		} else {
			if (!(await fs.stat(s.path))) throw new Error('It’s gone since')
			await fs.rename(s.path, s.trashed)
			await this.bornTaken(s.root, s.path)
		}
		await this.refresh(s.root)
	}
}
