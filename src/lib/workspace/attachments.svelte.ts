/**
 * Attachments: the files in a folder that aren't notes (pictures, PDFs, audio, video, anything
 * else). The notes list shows them under the folder's notes, and one opens in the note's place.
 *
 * The workspace keeps notes only; this reads a folder's other files when the list shows that folder
 * (and again whenever the workspace re-reads the disk). An attachment opens in a tab, as a note does
 * (`file:<id>`): the attachments open in tabs are `opened`, wherever their folder is, and the one in
 * the active tab is `current` (the app sets it from the tabs).
 */
import { isNote, join } from '../fs/types'
import { showFileUrl, type ShownFile } from '@parasolui/ui/attachment-viewer'
import { idOf, splitId, type Note, type Workspace } from './workspace.svelte'

export type AttachmentKind = 'image' | 'pdf' | 'audio' | 'video' | 'other'

export type Attachment = {
	id: string
	root: string
	path: string
	/** The folder it's in (a folder id). */
	folder: string
	name: string
	kind: AttachmentKind
	size: number
	modified: number
}

/** A row of the notes list: a note, the Attachments heading, or an attachment. */
export type ListItem = { key: string; note?: Note; file?: Attachment }
export const HEADING_KEY = '\u0000attachments'

const EXT: Record<AttachmentKind, string[]> = {
	image: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'avif', 'bmp', 'ico', 'heic', 'heif', 'tif', 'tiff'],
	pdf: ['pdf'],
	audio: ['mp3', 'm4a', 'aac', 'wav', 'ogg', 'oga', 'opus', 'flac', 'weba'],
	video: ['mp4', 'm4v', 'webm', 'mov', 'ogv', 'mkv'],
	other: [],
}
export const extOf = (name: string) => (name.includes('.') ? name.slice(name.lastIndexOf('.') + 1).toLowerCase() : '')

export function kindOf(name: string): AttachmentKind {
	const ext = extOf(name)
	for (const k of ['image', 'pdf', 'audio', 'video'] as const) if (EXT[k].includes(ext)) return k
	return 'other'
}

/** The kind's icon (lucide), as Finder and Google Drive mark a file by its type. */
export const KIND_ICON = {
	image: 'lucide:image',
	pdf: 'lucide:file-text',
	audio: 'lucide:music',
	video: 'lucide:video',
	other: 'lucide:file',
} as const satisfies Record<AttachmentKind, string>

/** "PNG image", "PDF document", "MP3 audio": Finder's Kind. */
export function kindLabel(a: { name: string; kind: AttachmentKind }): string {
	const ext = extOf(a.name).toUpperCase()
	if (a.kind === 'pdf') return 'PDF document'
	const word = { image: 'image', audio: 'audio', video: 'video', other: 'file', pdf: '' }[a.kind]
	return ext ? `${ext} ${word}` : a.kind === 'other' ? 'File' : word
}

/** "820 bytes", "24 KB", "3.1 MB", as Finder writes sizes (1000 to a KB). */
export function fileSize(bytes: number): string {
	if (bytes < 1000) return `${bytes} ${bytes === 1 ? 'byte' : 'bytes'}`
	const units = ['KB', 'MB', 'GB', 'TB']
	let n = bytes / 1000
	let i = 0
	while (n >= 1000 && i < units.length - 1) ((n /= 1000), i++)
	return `${n >= 10 ? Math.round(n) : Math.round(n * 10) / 10} ${units[i]}`
}

/** "0:42", "1:02:03". */
export function duration(seconds: number): string {
	if (!Number.isFinite(seconds)) return ''
	const s = Math.round(seconds)
	const h = Math.floor(s / 3600)
	const m = Math.floor((s % 3600) / 60)
	const pad = (n: number) => String(n).padStart(2, '0')
	return h ? `${h}:${pad(m)}:${pad(s % 60)}` : `${m}:${pad(s % 60)}`
}

export const hidden = (name: string) => name.startsWith('.') || name === 'node_modules'
// One collator, made once: `localeCompare` with options makes one per call, which a folder of thousands of files feels.
const names = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })
export const byName = (a: { name: string }, b: { name: string }) => names.compare(a.name, b.name)

/** How many folders' attachment lists are kept. */
const KEEP_LISTS = 30
/** The shown folder, as the key of its list ('' when the list shows no folder). */
const keyOf = (ws: { inFolder: boolean; folder: string | null; subfolders: boolean }) => (ws.inFolder && ws.folder ? `${ws.subfolders ? 'deep' : 'own'}:${ws.folder}` : '')

export class Attachments {
	/**
	 * The attachments of each folder read lately (by `keyOf`), so the list switches folders in one
	 * step: a folder never shows another's files while its own are read, and one seen before shows
	 * what it had at once, then what it has now.
	 */
	private lists = $state<Record<string, Attachment[]>>({})
	/** The shown folder's attachments, by name: always the shown folder's, never the last one's. */
	get items(): Attachment[] {
		return this.lists[keyOf(this.ws)] ?? []
	}
	/** Keeps `key`'s list, and the last few folders' with it. */
	private set(key: string, list: Attachment[]) {
		if (!key) return
		const next = { ...this.lists }
		delete next[key]
		next[key] = list
		const keys = Object.keys(next)
		for (const k of keys.slice(0, Math.max(0, keys.length - KEEP_LISTS))) delete next[k]
		this.lists = next
	}
	/** The attachment in the active tab, set by the app from its tabs. */
	current = $state<Attachment | null>(null)
	/** The attachments open in tabs, by id (their folder may not be the one the list shows). */
	opened = $state<Record<string, Attachment>>({})
	/** Ids of attachments open in tabs that are gone from disk: their tabs close. */
	missing = $state<string[]>([])
	/** Facts read from each file as it shows: an image's size, a recording's length. */
	facts = $state<Record<string, { width?: number; height?: number; duration?: number }>>({})
	/** Opens an attachment in a tab: the app's tabs set it. */
	onopen: (id: string, newTab: boolean, background: boolean) => void = () => {}

	private urls = new Map<string, { modified: number; shown: ShownFile }>()
	private reading = new Map<string, Promise<ShownFile>>()
	private gen = 0

	constructor(private ws: Workspace) {
		$effect.root(() => {
			// The shown folder, read again each time the workspace reads the disk.
			$effect(() => {
				const folder = ws.inFolder ? ws.folder : null
				const deep = ws.subfolders
				// After each read of the disk (not after each save of a note).
				void ws.reads
				void this.load(folder, deep)
			})
		})
	}

	get open(): string | null {
		return this.current?.id ?? null
	}

	has(id: string): boolean {
		return this.items.some((a) => a.id === id)
	}

	/** One shown in the list or open in a tab. */
	get(id: string): Attachment | null {
		return this.opened[id] ?? this.items.find((a) => a.id === id) ?? null
	}

	/** Opens one of the list's attachments in the active tab (or a new one), as a note opens. */
	pick(id: string, newTab = false, background = false) {
		const a = this.items.find((x) => x.id === id)
		if (!a) return
		this.opened[id] = a
		this.onopen(id, newTab, background)
	}

	/** Opens an attachment found elsewhere (the folder tree's), as `pick` opens one of the list's. */
	show(a: Attachment, newTab = false, background = false) {
		this.opened[a.id] = a
		this.onopen(a.id, newTab, background)
	}

	/**
	 * The attachments open in tabs are these: the others are let go, and one not known yet (a tab
	 * kept from last time) is read from disk; one that isn't there is `missing`.
	 */
	keep(ids: string[]) {
		const want = new Set(ids)
		for (const id of Object.keys(this.opened)) if (!want.has(id)) delete this.opened[id]
		for (const id of want) if (!this.opened[id] && !this.missing.includes(id)) void this.find(id)
		this.prune()
	}

	private async find(id: string): Promise<void> {
		const local = this.items.find((a) => a.id === id)
		if (local) return void (this.opened[id] = local)
		const fs = this.ws.rootOf(id)?.fs
		// A folder still waiting for access: its tab waits too.
		if (!fs) return
		const { root, path } = splitId(id)
		const info = await fs.stat(path).catch((): null => null)
		if (!info) return void (this.missing = [...this.missing, id])
		const at = path.lastIndexOf('/')
		const dir = at < 0 ? '' : path.slice(0, at)
		const name = path.slice(at + 1)
		this.opened[id] = { id, root, path, folder: idOf(root, dir), name, kind: kindOf(name), size: info.size ?? 0, modified: info.modified ?? 0 }
	}

	private async load(folder: string | null, deep: boolean) {
		const gen = ++this.gen
		const fs = folder ? this.ws.rootOf(folder)?.fs : null
		if (!folder || !fs) return
		const key = keyOf({ inFolder: true, folder, subfolders: deep })
		const { root, path } = splitId(folder)
		const out: Attachment[] = []
		const walk = async (dir: string) => {
			const entries = await fs.list(dir).catch((): never[] => [])
			for (const e of entries.sort(byName)) {
				if (hidden(e.name)) continue
				const p = join(dir, e.name)
				if (e.kind === 'directory') {
					if (deep) await walk(p)
				} else if (!isNote(e.name)) {
					const info = await fs.stat(p).catch((): null => null)
					out.push({ id: idOf(root, p), root, path: p, folder: idOf(root, dir), name: e.name, kind: kindOf(e.name), size: info?.size ?? 0, modified: info?.modified ?? 0 })
				}
			}
		}
		await walk(path)
		if (gen !== this.gen) return
		this.set(key, out)
		// One open in a tab follows a change on disk (a new size); gone from its own folder, its tabs close.
		const gone: string[] = []
		for (const cur of Object.values(this.opened)) {
			const now = out.find((a) => a.id === cur.id)
			if (now && (now.modified !== cur.modified || now.size !== cur.size)) this.opened[cur.id] = now
			else if (!now && (cur.folder === folder || (deep && cur.folder.startsWith(folder.endsWith(':') ? folder : `${folder}/`))) && !(await fs.stat(cur.path).catch((): null => null))) gone.push(cur.id)
		}
		if (gen !== this.gen) return
		if (gone.length) this.missing = [...this.missing, ...gone]
		this.prune()
	}

	/** Deletes the file from its folder (asked about first): its tabs close, its row goes. */
	async remove(of: string | Attachment): Promise<void> {
		const a = typeof of === 'string' ? this.get(of) : of
		const id = typeof of === 'string' ? of : of.id
		const fs = this.ws.rootOf(id)?.fs
		if (!a || !fs) throw new Error('This folder needs access first')
		await fs.remove(a.path)
		for (const [key, list] of Object.entries(this.lists)) if (list.some((x) => x.id === id)) this.set(key, list.filter((x) => x.id !== id))
		this.missing = [...this.missing, id]
		delete this.facts[id]
	}

	/** Saves a copy where the browser saves downloads. */
	async download(of: string | Attachment): Promise<void> {
		const a = typeof of === 'string' ? this.get(of) : of
		if (!a) return
		const link = document.createElement('a')
		// link-ok: a blob URL the app made from the file's own bytes, never a typed or read address.
		link.href = await this.url(a)
		link.download = a.name
		link.click()
	}

	/** A blob URL for an attachment's bytes, shown safely (`shown`). */
	async url(a: Attachment): Promise<string> {
		return (await this.shown(a)).url
	}

	/**
	 * How an attachment shows and a blob URL for it (made once, made again when the file changes), for
	 * AttachmentViewer's `shown`. The bytes go through showFileUrl (@parasolui/ui/attachment-viewer): typed by
	 * what they really are, so a page or a script in the folder is never run with the app's access, and an SVG is cleaned.
	 */
	async shown(a: Attachment): Promise<ShownFile> {
		const hit = this.urls.get(a.id)
		if (hit && hit.modified === a.modified) return hit.shown
		// The list's thumbnail and the viewer ask at once: one read.
		const key = `${a.id}\u0000${a.modified}`
		const going = this.reading.get(key)
		if (going) return going
		const read = (async () => {
			const fs = this.ws.rootOf(a.id)?.fs
			if (!fs) throw new Error('This folder needs access first')
			const shown = await showFileUrl(await fs.readBytes(a.path), a.name)
			const was = this.urls.get(a.id)
			if (was) URL.revokeObjectURL(was.shown.url)
			this.urls.set(a.id, { modified: a.modified, shown })
			return shown
		})()
		this.reading.set(key, read)
		return read.finally(() => this.reading.delete(key))
	}

	/** The storage an attachment is in, or null while its folder needs access. */
	fsOf(a: Attachment) {
		return this.ws.rootOf(a.id)?.fs ?? null
	}

	/** Lets go of the URLs of attachments no longer shown or open. */
	private prune() {
		const keep = new Set([...this.items.map((a) => a.id), ...Object.keys(this.opened)])
		for (const [id, u] of this.urls)
			if (!keep.has(id)) {
				URL.revokeObjectURL(u.shown.url)
				this.urls.delete(id)
			}
	}

	/** Where it is: its folders, outermost first, joined. */
	placeOf(a: Attachment): string {
		return this.ws
			.pathTo(a.folder)
			.map((f) => f.name)
			.join(' › ')
	}

	/**
	 * The notes that link to it: those in its opened folder whose text has its name (as typed, or as
	 * a link writes it, %20 for a space). Read from disk, so it's asked for when one opens.
	 */
	async linkedFrom(a: Attachment): Promise<Note[]> {
		const fs = this.ws.rootOf(a.id)?.fs
		if (!fs) return []
		const names = [...new Set([a.name, encodeURI(a.name), a.name.replace(/ /g, '%20')])]
		const out: Note[] = []
		for (const n of this.ws.notes) {
			if (n.root !== a.root) continue
			const { text } = await fs.read(n.path).catch(() => ({ text: '' }))
			if (names.some((x) => text.includes(x))) out.push(n)
		}
		return out
	}
}
