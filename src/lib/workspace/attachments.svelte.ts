/**
 * Attachments: the files in a folder that aren't notes (pictures, PDFs, audio, video, anything
 * else). The notes list shows them under the folder's notes, and one opens in the note's place.
 *
 * The workspace keeps notes only; this reads a folder's other files when the list shows that folder
 * (and again whenever the workspace re-reads the disk). An open attachment is `open`; it shows in the
 * open tabs' place, and picking a note closes it.
 */
import { isNote, join } from '../fs/types'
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
/** Types the browser needs told for a blob it shows (an SVG, a PDF in a frame). */
const MIME: Record<string, string> = {
	svg: 'image/svg+xml',
	pdf: 'application/pdf',
	png: 'image/png',
	jpg: 'image/jpeg',
	jpeg: 'image/jpeg',
	gif: 'image/gif',
	webp: 'image/webp',
	avif: 'image/avif',
	mp3: 'audio/mpeg',
	m4a: 'audio/mp4',
	wav: 'audio/wav',
	ogg: 'audio/ogg',
	opus: 'audio/ogg',
	flac: 'audio/flac',
	mp4: 'video/mp4',
	m4v: 'video/mp4',
	webm: 'video/webm',
	mov: 'video/quicktime',
	ogv: 'video/ogg',
}

export const extOf = (name: string) => (name.includes('.') ? name.slice(name.lastIndexOf('.') + 1).toLowerCase() : '')

export function kindOf(name: string): AttachmentKind {
	const ext = extOf(name)
	for (const k of ['image', 'pdf', 'audio', 'video'] as const) if (EXT[k].includes(ext)) return k
	return 'other'
}

/** The kind's icon (lucide), as Finder and Google Drive mark a file by its type. */
export const KIND_ICON: Record<AttachmentKind, string> = {
	image: 'lucide:image',
	pdf: 'lucide:file-text',
	audio: 'lucide:music',
	video: 'lucide:video',
	other: 'lucide:file',
}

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

const hidden = (name: string) => name.startsWith('.') || name === 'node_modules'
const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })

export class Attachments {
	/** The shown folder's attachments, by name. */
	items = $state<Attachment[]>([])
	/** The open attachment (kept while the list shows another folder, as the open note is). */
	current = $state<Attachment | null>(null)
	/** Facts read from the file as it shows: an image's size, a recording's length. */
	facts = $state<{ id: string; width?: number; height?: number; duration?: number } | null>(null)

	private urls = new Map<string, { modified: number; url: string }>()
	private gen = 0

	constructor(private ws: Workspace) {
		$effect.root(() => {
			// The shown folder, read again each time the workspace reads the disk.
			$effect(() => {
				const folder = ws.inFolder ? ws.folder : null
				const deep = ws.subfolders
				// ws.folders is new after each read of the disk (not after each save of a note).
				void ws.folders
				void this.load(folder, deep)
			})
			// A note picked anywhere (the list, the palette, a link, another tab) closes the attachment.
			let was = ws.note
			$effect(() => {
				const now = ws.note
				if (now && now !== was) this.current = null
				was = now
			})
		})
	}

	get open(): string | null {
		return this.current?.id ?? null
	}

	has(id: string): boolean {
		return this.items.some((a) => a.id === id)
	}

	/** Opens one of the list's attachments, in the tabs' place (they stay open behind it). */
	pick(id: string) {
		const a = this.items.find((x) => x.id === id)
		if (!a) return
		this.current = a
		this.facts = null
	}

	close() {
		this.current = null
	}

	private async load(folder: string | null, deep: boolean) {
		const gen = ++this.gen
		const fs = folder ? this.ws.rootOf(folder)?.fs : null
		if (!folder || !fs) {
			this.items = []
			return
		}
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
		this.items = out
		// The open one follows a change on disk (a new size), and closes once it's gone from its own folder.
		const cur = this.current
		if (cur) {
			const now = out.find((a) => a.id === cur.id)
			if (now && (now.modified !== cur.modified || now.size !== cur.size)) this.current = now
			else if (!now && cur.folder === folder && !(await fs.stat(cur.path).catch((): null => null))) this.current = null
		}
		this.prune()
	}

	/** A blob URL for an attachment's bytes (made once, made again when the file changes). */
	async url(a: Attachment): Promise<string> {
		const hit = this.urls.get(a.id)
		if (hit && hit.modified === a.modified) return hit.url
		const fs = this.ws.rootOf(a.id)?.fs
		if (!fs) throw new Error('This folder needs access first')
		const raw = await fs.readBytes(a.path)
		const type = MIME[extOf(a.name)]
		const blob = type && raw.type !== type ? new Blob([raw], { type }) : raw
		const url = URL.createObjectURL(blob)
		if (hit) URL.revokeObjectURL(hit.url)
		this.urls.set(a.id, { modified: a.modified, url })
		return url
	}

	/** Lets go of the URLs of attachments no longer shown or open. */
	private prune() {
		const keep = new Set(this.items.map((a) => a.id))
		if (this.current) keep.add(this.current.id)
		for (const [id, u] of this.urls)
			if (!keep.has(id)) {
				URL.revokeObjectURL(u.url)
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
