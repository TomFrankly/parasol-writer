/**
 * The folder tree's notes and files (Settings › General › Show notes in sidebar): what sits under
 * each folder, in the tree's order. Notes come from the workspace; the other files (pictures, PDFs)
 * are read here, one folder at a time, for the folders that show open in the tree, and again after
 * each read of the disk.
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

	/** The folders whose rows show (every folder above them open). Read whether open or not, so a
	 * folder that holds only files (an assets folder) still has its arrow. */
	private shownFolders(): Folder[] {
		const open = this.ws.open
		return this.ws.folders.filter((f) => this.ws.pathTo(f.parent).every((p) => open[p.id]))
	}

	private async load(f: Folder) {
		const fs = this.ws.rootOf(f.id)?.fs
		if (!fs) return
		const { root, path } = splitId(f.id)
		const out: Attachment[] = []
		for (const e of await fs.list(path).catch((): never[] => [])) {
			if (e.kind === 'directory' || hidden(e.name) || isNote(e.name)) continue
			const p = join(path, e.name)
			const info = await fs.stat(p).catch((): null => null)
			out.push({ id: idOf(root, p), root, path: p, folder: f.id, name: e.name, kind: kindOf(e.name), size: info?.size ?? 0, modified: info?.modified ?? 0 })
		}
		const was = this.lists[f.id]
		const same = was && was.length === out.length && was.every((a, i) => a.id === out[i]!.id && a.modified === out[i]!.modified)
		if (!same) this.lists = { ...this.lists, [f.id]: out }
	}

	/** A file deleted from its row: gone from the tree at once. */
	forget(id: string) {
		for (const [k, list] of Object.entries(this.lists)) if (list.some((a) => a.id === id)) this.lists = { ...this.lists, [k]: list.filter((a) => a.id !== id) }
	}

	/** What sits under `folder`, in the tree's order. */
	entries(folder: string, o: TreeOrder): TreeEntry[] {
		const folders: TreeEntry[] = this.ws.foldersIn(folder).map((f) => ({ kind: 'folder', id: f.id, name: f.name, folder: f }))
		if (!o.notes) return folders
		const notes: TreeEntry[] = this.ws.notesIn(folder).map((n) => ({ kind: 'note', id: n.id, name: n.title || baseName(n.path).replace(/\.md$/i, ''), note: n }))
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
