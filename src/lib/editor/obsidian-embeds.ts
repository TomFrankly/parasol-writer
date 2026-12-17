/**
 * Obsidian's picture embeds, `![[Pasted image 20240203081755.png]]`: read as the picture they
 * name, and written back as they were. The target is a file name, or a path, as Obsidian keeps it
 * (pictures.ts finds the file: the vault's own path, then beside the note, then by name anywhere
 * in the folder, as Obsidian does). After a `|`, a size in pixels (`|300`, `|300x200`) is the
 * picture's width; other text is its alt text.
 *
 * The picture's `src` is the target with `wiki:` in front (no Markdown address has that scheme), so
 * the writer knows to keep the embed's form. An embed of anything but a picture (a note, a PDF) is
 * left as text.
 */
import type { Extension, MarkdownNodeWriter } from '@parasolui/editor'
import type { Node, Schema } from 'prosemirror-model'

/** What an embed's `src` starts with. */
export const WIKI_SRC = 'wiki:'
const PICTURE = /\.(png|jpe?g|gif|webp|avif|svg|bmp)$/i
const EMBED = /^!\[\[([^[\]\n]+)\]\]/
const SIZE = /^(\d+)(?:x(\d+))?$/

type Embed = { target: string; alt: string; width: string | null; height: string | null }

/** `![[target|…]]` at the start of `s`, if it names a picture; and how long it is. */
export function readEmbed(s: string): (Embed & { length: number }) | null {
	const m = EMBED.exec(s)
	if (!m) return null
	const [target, ...rest] = m[1].split('|')
	if (!PICTURE.test(target.split('#')[0].trim())) return null
	let alt = ''
	let width: string | null = null
	let height: string | null = null
	for (const part of rest) {
		const size = SIZE.exec(part.trim())
		if (size) [width, height] = [size[1], size[2] ?? null]
		else alt = part.trim()
	}
	return { target: target.trim(), alt, width, height, length: m[0].length }
}

/** The target a picture's `src` names, when it came from an embed. */
export const embedTarget = (src: unknown): string | null => (typeof src === 'string' && src.startsWith(WIKI_SRC) ? src.slice(WIKI_SRC.length) : null)

const block = (e: Embed) => (e.width ? `{width=${e.width}${e.height ? ` height=${e.height}` : ''}}` : null)
const picked = (schema: Schema, name: string) => schema.nodes[name] ?? null

/** The embed as written, from the picture now: its alt text and its size in pixels. */
function writeEmbed(node: Node): string {
	const target = embedTarget(node.attrs.src)!
	const attrs = typeof node.attrs.attributes === 'string' ? node.attrs.attributes : ''
	const width = /(?:^|[\s{])width=(\d+)(?=[\s}])/.exec(attrs)?.[1]
	const height = /(?:^|[\s{])height=(\d+)(?=[\s}])/.exec(attrs)?.[1]
	const alt = String(node.attrs.alt ?? '').replace(/[[\]|]/g, '')
	return `![[${target}${alt ? `|${alt}` : ''}${width ? `|${width}${height ? `x${height}` : ''}` : ''}]]`
}
const keepEmbed: MarkdownNodeWriter = (node, md, before) => (embedTarget(node.attrs.src) !== null ? writeEmbed(node) : (before?.(node, md) ?? ''))

export const obsidianEmbeds: Extension = {
	name: 'obsidian-embeds',
	markdown: {
		blocks: [
			{
				name: 'obsidian-embed',
				// Before a picture's own line (40).
				priority: 41,
				starts: (lines, at) => {
					const s = lines[at].trim()
					const e = readEmbed(s)
					return !!e && e.length === s.length
				},
				parse(lines, at, md) {
					const e = readEmbed(lines[at].trim())!
					const image = picked(md.schema, 'image')
					if (!image) return null
					const attrs = image.spec.attrs ?? {}
					return { node: image.create({ src: WIKI_SRC + e.target, alt: e.alt, ...('attributes' in attrs && block(e) ? { attributes: block(e) } : {}) }), lines: 1 }
				},
			},
		],
		inline: [
			{
				name: 'obsidian-inline-embed',
				start: '!',
				// Before the inline picture's `![…](…)`.
				priority: 10,
				parse(s, i, md) {
					const e = readEmbed(s.slice(i))
					const type = picked(md.schema, 'inline_image')
					if (!e || !type) return null
					return { nodes: [type.create({ src: WIKI_SRC + e.target, alt: e.alt, attributes: block(e) }, null, md.marks)], length: e.length }
				},
			},
		],
		write: { image: keepEmbed, inline_image: keepEmbed },
	},
}
