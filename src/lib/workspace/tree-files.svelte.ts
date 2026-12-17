/**
 * The folder tree's notes and files (Settings › General › Show notes in sidebar): what sits under
 * each folder, in the tree's order. Notes come from the workspace; the other files (pictures, PDFs)
 * are read here, one folder at a time, for the folders whose rows show in the tree, and again after
 * each read of the disk. Built for big folders: what's under a folder is looked up, not searched
 * for, and each folder's rows are sorted once per change, since the tree asks again on every draw.
 */
import { isNote, join } from '../fs/types'
import { byName, hidden, kindOf, type Attachment } from './attachments.svelte'
import { idOf, splitId, type Folder, type Note, type Workspace } from './workspace.svelte'

/** One row under a folder: a folder, a note or a file. */
export type TreeEntry = { kind: 'folder'; id: string; name: string; folder: Folder } | { kind: 'note'; id: string; name: string; note: Note } | { kind: 'file'; id: string; name: string; file: Attachment }

export type TreeOrder = { notes: boolean; files: boolean; sort: 'name' | 'modified'; foldersFirst: boolean }

const baseName = (path: string) => path.slice(path.lastIndexOf('/') + 1)

export class TreeFiles {
	/** Each open folder's files that aren't notes, by folder id. */
	private lists = $state<Record<string, Attachment[]>>({})

	constructor(
		private ws: Workspace,
		on: () => boolean,
	) {
		$effect.root(() => {
			$effect(() => {
				if (!on()) return
				void ws.reads
				for (const f of this.shownFolders()) void this.load(f)
			})
		})
	}

	/** Each folder's folders, and each folder's notes, by folder id ('' for the top level). */
	private foldersIn = $derived.by(() => {
		const by = new Map<string, Folder[]>()
		for (const f of this.ws.folders) {
			const list = by.get(f.parent ?? '')
			if (list) list.push(f)
			else by.set(f.parent ?? '', [f])
		}
		return by
	})
	private notesIn = $derived.by(() => {
		const by = new Map<string, Note[]>()
		for (const n of this.ws.notes) {
			const list = by.get(n.folder)
			if (list) list.push(n)
			else by.set(n.folder, [n])
		}
		return by
	})

	/** The folders whose rows show (every folder above them open). Read whether open or not, so a
	 * folder that holds only files (an assets folder) still has its arrow. */
	private shownFolders(): Folder[] {
		const open = this.ws.open
		const out: Folder[] = []
		// Down from the top, into open folders only: the cost is the rows that show.
		const walk = [...(this.foldersIn.get('') ?? [])]
		for (let f = walk.pop(); f; f = walk.pop()) {
			out.push(f)
			if (open[f.id]) walk.push(...(this.foldersIn.get(f.id) ?? []))
		}
		return out
	}

	private async load(f: Folder) {
		const fs = this.ws.rootOf(f.id)?.fs
		if (!fs) return
		const { root, path } = splitId(f.id)
		const found = (await fs.list(path).catch((): never[] => [])).filter((e) => e.kind !== 'directory' && !hidden(e.name) && !isNote(e.name))
		const out: Attachment[] = []
		// A batch at a time: a folder of thousands of files isn't thousands of reads one after another.
		for (let i = 0; i < found.length; i += 64) {
			const batch = found.slice(i, i + 64).map(async (e): Promise<Attachment> => {
				const p = join(path, e.name)
				const info = await fs.stat(p).catch((): null => null)
				return { id: idOf(root, p), root, path: p, folder: f.id, name: e.name, kind: kindOf(e.name), size: info?.size ?? 0, modified: info?.modified ?? 0 }
			})
			out.push(...(await Promise.all(batch)))
		}
		const was = this.lists[f.id]
		const same = was && was.length === out.length && was.every((a, i) => a.id === out[i]!.id && a.modified === out[i]!.modified)
		if (!same) this.lists = { ...this.lists, [f.id]: out }
	}

	/** A file deleted from its row: gone from the tree at once. */
	forget(id: string) {
		for (const [k, list] of Object.entries(this.lists)) if (list.some((a) => a.id === id)) this.lists = { ...this.lists, [k]: list.filter((a) => a.id !== id) }
	}

	/** The top-level folders (the opened roots), as the tree's rows. */
	roots(): TreeEntry[] {
		return (this.foldersIn.get('') ?? []).map((f) => ({ kind: 'folder', id: f.id, name: f.name, folder: f }))
	}

	/** Whether anything sits under `folder`, without listing it (a closed folder's arrow). */
	has(folder: string, o: TreeOrder): boolean {
		if (this.foldersIn.get(folder)?.length) return true
		return o.notes && (!!this.notesIn.get(folder)?.length || (o.files && !!this.lists[folder]?.length))
	}

	/** Each folder's rows as last sorted, for the lists and the order they were sorted from. */
	private sorted: { folders: unknown; notes: unknown; lists: unknown; order: string; by: Map<string, TreeEntry[]> } | null = null

	/** What sits under `folder`, in the tree's order. The same list until something changes. */
	entries(folder: string, o: TreeOrder): TreeEntry[] {
		const order = `${o.notes}|${o.files}|${o.sort}|${o.foldersFirst}`
		const kept = this.sorted
		if (!kept || kept.folders !== this.foldersIn || kept.notes !== this.notesIn || kept.lists !== this.lists || kept.order !== order) this.sorted = { folders: this.foldersIn, notes: this.notesIn, lists: this.lists, order, by: new Map() }
		const by = this.sorted!.by
		let out = by.get(folder)
		if (!out) by.set(folder, (out = this.sort(folder, o)))
		return out
	}

	private sort(folder: string, o: TreeOrder): TreeEntry[] {
		const folders: TreeEntry[] = (this.foldersIn.get(folder) ?? []).map((f) => ({ kind: 'folder', id: f.id, name: f.name, folder: f }))
		if (!o.notes) return folders
		const notes: TreeEntry[] = (this.notesIn.get(folder) ?? []).map((n) => ({ kind: 'note', id: n.id, name: n.title || baseName(n.path).replace(/\.md$/i, ''), note: n }))
		const files: TreeEntry[] = o.files ? (this.lists[folder] ?? []).map((a) => ({ kind: 'file', id: a.id, name: a.name, file: a })) : []
		const when = (e: TreeEntry) => (e.kind === 'note' ? e.note.modified : e.kind === 'file' ? e.file.modified : 0)
		const order = (a: TreeEntry, b: TreeEntry) => (o.sort === 'modified' ? when(b) - when(a) || byName(a, b) : byName(a, b))
		if (o.foldersFirst) return [...folders.sort(byName), ...[...notes, ...files].sort(order)]
		return [...folders, ...notes, ...files].sort(order)
	}

	/** A file shown in the tree, by id. */
	file(id: string): Attachment | undefined {
		for (const list of Object.values(this.lists)) {
			const a = list.find((x) => x.id === id)
			if (a) return a
		}
		return undefined
	}
}
