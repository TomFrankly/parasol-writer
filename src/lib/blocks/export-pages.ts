/**
 * Export to Markdown for a Block Tree: each page as a `.md` file named for its title, and the pages
 * inside it in a folder of the same name beside it (`Welcome.md`, `Welcome/Recipes.md`), as
 * Notion's Markdown export does. The text is written by the kit's Markdown writer, with the page
 * editor's own schema; page blocks and `@` page mentions become relative links to the pages'
 * files, so the export opens as linked notes in Obsidian or any Markdown app. A page's icon and
 * cover go in its front matter, and its pictures, clips and cover are saved as files beside it.
 * Trashed pages are left out.
 */
import { pageSchemaWith, readDoc, writeMarkdown } from '@parasolui/editor'
import { zip, type ZipFile } from '../export/zip'

/** What the exporter reads of the tree (block-tree.svelte.ts's). */
export type PageSource = {
	children: (id: string | null) => readonly { id: string; title: string; icon?: unknown; picture?: { src?: string } | null }[]
	doc: (id: string) => Promise<unknown>
	/** A folder (a Notes workspace's): it has no file of its own, only the folder its notes are in. */
	folder?: (id: string) => boolean
	/** More front matter lines for a page (a note's tags and when it was made). */
	front?: (id: string) => string[]
}

let schema: ReturnType<typeof pageSchemaWith> | null = null
// The same blocks as BlockPage's editor (its `footnotes`).
const pageSchema = () => (schema ??= pageSchemaWith({ footnotes: true }))

/** A title as a file or folder name: no path characters, not empty, not hidden. */
export function fileName(title: string): string {
	const s = title
		.replace(/[\\/:*?"<>|#^[\]]/g, '-')
		.replace(/\s+/g, ' ')
		.trim()
		.replace(/^\.+/, '')
	return s.slice(0, 120) || 'Untitled'
}

/** The path from the folder of `from` to `to` (both paths in the export), each part URL-encoded for a Markdown link. */
export function relativePath(from: string, to: string): string {
	const a = from.split('/').slice(0, -1)
	const b = to.split('/')
	let i = 0
	while (i < a.length && i < b.length - 1 && a[i] === b[i]) i++
	return [...a.slice(i).map(() => '..'), ...b.slice(i)].map(encodeURIComponent).join('/')
}

/** Each page's path in the export, under `roots` and everything inside them; siblings with the same name get " 2", " 3". */
export function exportPaths(src: Pick<PageSource, 'children'>, roots: readonly string[] | null): Map<string, string> {
	const out = new Map<string, string>()
	const place = (pages: readonly { id: string; title: string }[], dir: string) => {
		const taken = new Set<string>()
		for (const p of pages) {
			const base = fileName(p.title)
			let name = base
			for (let n = 2; taken.has(name.toLowerCase()); n++) name = `${base} ${n}`
			taken.add(name.toLowerCase())
			const path = dir ? `${dir}/${name}` : name
			out.set(p.id, `${path}.md`)
			place(src.children(p.id), path)
		}
	}
	const top = src.children(null)
	place(roots ? top.filter((p) => roots.includes(p.id)) : top, '')
	if (roots) for (const id of roots) if (!out.has(id)) place(findIn(src, id), '')
	return out
}
/** A page that isn't at the top level, as a list of one, from its title among its parent's pages. */
function findIn(src: Pick<PageSource, 'children'>, id: string): { id: string; title: string }[] {
	const walk = (parent: string | null): { id: string; title: string }[] => {
		for (const p of src.children(parent)) {
			if (p.id === id) return [p]
			const deeper = walk(p.id)
			if (deeper.length) return deeper
		}
		return []
	}
	return walk(null)
}

/** What a page's front matter and first line say besides its text: its icon and its cover, as files in the export or as written. */
export type PageExtras = { icon?: unknown; iconFile?: string; cover?: string; front?: string[] }

type Json = { type?: string; attrs?: Record<string, unknown>; content?: Json[] }
/** A recording is kept in the workspace, not in the export: its block is written as a line naming it. */
function namedAudio(doc: unknown): unknown {
	const walk = (n: Json): Json =>
		n.type === 'audio'
			? { type: 'paragraph', content: [{ type: 'text', text: `Recording: ${String(n.attrs?.name ?? '')}` } as Json] }
			: n.content
				? { ...n, content: n.content.map(walk) }
				: n
	return walk(doc as Json)
}

/** One page's Markdown, its links to pages in the export made relative, others left as written. */
export function pageMarkdown(doc: unknown, path: string, paths: Map<string, string>, extras: PageExtras = {}): string {
	let text = ''
	if (doc && typeof doc === 'object') {
		try {
			text = writeMarkdown(readDoc(pageSchema(), namedAudio(doc)).doc)
		} catch {
			text = ''
		}
	}
	const link = (id: string) => (paths.has(id) ? relativePath(path, paths.get(id)!) : null)
	text = text
		.replace(/\]\(page:([^)\s]+)\)/g, (m, id: string) => {
			const to = link(id)
			return to ? `](${to})` : m
		})
		.replace(/\[@((?:\\.|[^\]\\])+)\]\(mention:page:([^)\s]+)\)/g, (m, label: string, id: string) => {
			const to = link(id)
			return to ? `[${label}](${to})` : m
		})
	const icon = extras.icon
	const emoji = icon && typeof icon === 'object' && (icon as { type?: string }).type === 'emoji' ? (icon as { emoji?: string }).emoji : typeof icon === 'string' ? icon : undefined
	const front = [emoji ? `icon: ${JSON.stringify(emoji)}` : extras.iconFile ? `icon: ${JSON.stringify(extras.iconFile)}` : '', extras.cover ? `cover: ${JSON.stringify(extras.cover)}` : '', ...(extras.front ?? [])].filter(Boolean)
	return (front.length ? `---\n${front.join('\n')}\n---\n\n` : '') + (extras.cover ? `![Cover](${extras.cover})\n\n` : '') + text.replace(/\s*$/, '\n')
}

/** A file a page shows, fetched: its bytes and type, or null when it can't be had (a dead `blob:` link, a site that refuses). */
export type LoadFile = (src: string) => Promise<{ data: Uint8Array; type: string } | null>

/** Reads a `data:` address itself; fetches anything else, giving up after 20 seconds. */
export const loadFile: LoadFile = async (src) => {
	const data = dataUrl(src)
	if (data) return data
	if (!/^(https?|blob):/i.test(src)) return null
	try {
		const res = await fetch(src, { signal: AbortSignal.timeout(20_000) })
		if (!res.ok) return null
		return { data: new Uint8Array(await res.arrayBuffer()), type: res.headers.get('content-type') ?? '' }
	} catch {
		return null
	}
}

/** A `data:` address's bytes and type, or null. */
export function dataUrl(src: string): { data: Uint8Array; type: string } | null {
	const m = /^data:([^;,]*)((?:;[^;,]*)*?)(;base64)?,(.*)$/is.exec(src)
	if (!m) return null
	try {
		if (m[3]) {
			const bin = atob(m[4].replace(/\s/g, ''))
			const data = new Uint8Array(bin.length)
			for (let i = 0; i < bin.length; i++) data[i] = bin.charCodeAt(i)
			return { data, type: m[1] }
		}
		return { data: new TextEncoder().encode(decodeURIComponent(m[4])), type: m[1] }
	} catch {
		return null
	}
}

const EXT: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/gif': 'gif', 'image/webp': 'webp', 'image/avif': 'avif', 'image/svg+xml': 'svg', 'video/mp4': 'mp4', 'video/webm': 'webm', 'video/quicktime': 'mov' }
/** The extension for a file: from its type, else from its address, else none. */
function extension(type: string, src: string): string {
	const t = EXT[type.split(';')[0].trim().toLowerCase()]
	if (t) return t
	const m = /\.([a-z0-9]{2,5})$/i.exec(src.split(/[?#]/)[0])
	return m && !/^data:/i.test(src) ? m[1].toLowerCase() : 'bin'
}

/** The media nodes' addresses in a doc's JSON (pictures, clips and their posters), each once. */
function mediaIn(doc: unknown, out = new Set<string>()): Set<string> {
	if (!doc || typeof doc !== 'object') return out
	const n = doc as { type?: string; attrs?: Record<string, unknown>; content?: unknown[] }
	if (n.attrs && (n.type === 'image' || n.type === 'inline_image' || n.type === 'video')) {
		for (const k of ['src', 'poster']) if (typeof n.attrs[k] === 'string' && n.attrs[k]) out.add(n.attrs[k] as string)
	}
	for (const c of n.content ?? []) mediaIn(c, out)
	return out
}
/** A copy of a doc's JSON with media addresses swapped by `to`. */
function swapMedia(doc: unknown, to: Map<string, string>): unknown {
	if (!doc || typeof doc !== 'object') return doc
	const n = doc as { type?: string; attrs?: Record<string, unknown>; content?: unknown[] }
	const attrs = n.attrs && { ...n.attrs }
	if (attrs) for (const k of ['src', 'poster']) if (typeof attrs[k] === 'string' && to.has(attrs[k] as string)) attrs[k] = to.get(attrs[k] as string)
	return { ...n, ...(attrs && { attrs }), ...(n.content && { content: n.content.map((c) => swapMedia(c, to)) }) }
}

/**
 * The files of an export: the pages in `roots` (null: every page) and everything inside them, and
 * the pictures, clips and covers they show, each in its page's folder (`Welcome/cover.jpg`), as
 * Notion's export. One that can't be fetched keeps its web address.
 */
export async function exportFiles(src: PageSource, roots: readonly string[] | null, load: LoadFile = loadFile): Promise<ZipFile[]> {
	const paths = exportPaths(src, roots)
	const nodes = new Map<string, { icon?: unknown; picture?: { src?: string } | null }>()
	const walk = (parent: string | null) => {
		for (const p of src.children(parent)) {
			nodes.set(p.id, p)
			walk(p.id)
		}
	}
	walk(null)
	const files: ZipFile[] = []
	const taken = new Set([...paths.values()].map((p) => p.toLowerCase()))
	const fetched = new Map<string, Promise<{ data: Uint8Array; type: string } | null>>()
	const fetchOnce = (s: string) => fetched.get(s) ?? (fetched.set(s, load(s)), fetched.get(s)!)
	/** Saves `s` beside the page at `path` as `name.<ext>`; its path relative to the page's file, or null. */
	const keep = async (s: string, path: string, name: string): Promise<string | null> => {
		const got = await fetchOnce(s)
		if (!got) return null
		const dir = path.slice(0, -'.md'.length)
		const ext = extension(got.type, s)
		let file = `${dir}/${name}.${ext}`
		for (let n = 2; taken.has(file.toLowerCase()); n++) file = `${dir}/${name} ${n}.${ext}`
		taken.add(file.toLowerCase())
		files.push({ path: file, data: got.data })
		return relativePath(path, file)
	}
	for (const [id, path] of paths) {
		if (src.folder?.(id)) continue
		const node = nodes.get(id)
		const extras: PageExtras = { icon: node?.icon, front: src.front?.(id) }
		const cover = node?.picture?.src
		if (cover) extras.cover = (await keep(cover, path, 'cover')) ?? (/^https?:/i.test(cover) ? cover : undefined)
		const icon = node?.icon as { type?: string; src?: string } | undefined
		if (icon && typeof icon === 'object' && icon.type === 'picture' && icon.src) extras.iconFile = (await keep(icon.src, path, 'icon')) ?? undefined
		let doc = await src.doc(id)
		const swaps = new Map<string, string>()
		let i = 0
		for (const m of mediaIn(doc)) {
			const to = await keep(m, path, `${/^(data:video|.*\.(mp4|webm|mov)$)/i.test(m) ? 'clip' : 'picture'} ${++i}`)
			if (to) swaps.set(m, to)
		}
		if (swaps.size) doc = swapMedia(doc, swaps)
		files.push({ path, data: pageMarkdown(doc, path, paths, extras) })
	}
	return files
}

/** An export as one file to save: a lone page with nothing in it to save as its `.md`, more as a `.zip` named `name`. */
export async function exportBlob(src: PageSource, roots: readonly string[] | null, name: string, load?: LoadFile): Promise<{ blob: Blob; name: string; count: number }> {
	const files = await exportFiles(src, roots, load)
	const count = files.filter((f) => f.path.endsWith('.md') && typeof f.data === 'string').length
	if (files.length === 1) return { blob: new Blob([files[0].data as BlobPart], { type: 'text/markdown' }), name: files[0].path, count }
	return { blob: zip(files), name: `${fileName(name)}.zip`, count }
}
