/**
 * Export to Markdown for a Block Tree: each page as a `.md` file named for its title, and the pages
 * inside it in a folder of the same name beside it (`Welcome.md`, `Welcome/Recipes.md`), as
 * Notion's Markdown export does. The text is written by the kit's Markdown writer, with the page
 * editor's own schema; page blocks and `@` page mentions become relative links to the pages'
 * files, so the export opens as linked notes in Obsidian or any Markdown app. A page's icon goes in
 * its front matter. Trashed pages are left out.
 */
import { pageSchemaWith, writeMarkdown } from '@parasolui/editor'
import { zip, type ZipFile } from '../export/zip'

/** What the exporter reads of the tree (block-tree.svelte.ts's). */
export type PageSource = {
	children: (id: string | null) => readonly { id: string; title: string; icon?: unknown }[]
	doc: (id: string) => Promise<unknown>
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

/** One page's Markdown, its links to pages in the export made relative, others left as written. */
export function pageMarkdown(doc: unknown, path: string, paths: Map<string, string>, icon?: unknown): string {
	let text = ''
	if (doc && typeof doc === 'object') {
		try {
			text = writeMarkdown(pageSchema().nodeFromJSON(doc))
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
	const emoji = icon && typeof icon === 'object' && (icon as { type?: string }).type === 'emoji' ? (icon as { emoji?: string }).emoji : typeof icon === 'string' ? icon : undefined
	return (emoji ? `---\nicon: ${JSON.stringify(emoji)}\n---\n\n` : '') + text.replace(/\s*$/, '\n')
}

/** The files of an export: the pages in `roots` (null: every page) and everything inside them. */
export async function exportFiles(src: PageSource, roots: readonly string[] | null): Promise<ZipFile[]> {
	const paths = exportPaths(src, roots)
	const icons = new Map<string, unknown>()
	const walk = (parent: string | null) => {
		for (const p of src.children(parent)) {
			icons.set(p.id, p.icon)
			walk(p.id)
		}
	}
	walk(null)
	const files: ZipFile[] = []
	for (const [id, path] of paths) files.push({ path, data: pageMarkdown(await src.doc(id), path, paths, icons.get(id)) })
	return files
}

/** An export as one file to save: a lone page as its `.md`, more as a `.zip` named `name`. */
export async function exportBlob(src: PageSource, roots: readonly string[] | null, name: string): Promise<{ blob: Blob; name: string; count: number }> {
	const files = await exportFiles(src, roots)
	if (files.length === 1) return { blob: new Blob([files[0].data as BlobPart], { type: 'text/markdown' }), name: files[0].path, count: 1 }
	return { blob: zip(files), name: `${fileName(name)}.zip`, count: files.length }
}
