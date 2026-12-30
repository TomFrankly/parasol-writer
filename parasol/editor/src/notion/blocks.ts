/** The blocks the reader and the writer share: their shape, Notion's colors and callouts, and how two are compared. */

/** `more` is what Notion says of a block that the editor has no place for. It's dropped there, and `keepMore` puts it back. */
export type NotionBlock = { type: string; attrs?: Record<string, unknown>; content?: NotionBlock[]; marks?: Mark[]; text?: string; notion?: string; more?: Record<string, string> }
export type Mark = { type: string; attrs?: Record<string, unknown> }
/** A piece of a page's text: Notion's words, and the blocks they are (`keys`, to compare by). */
export type NotionPiece = { text: string; keys: string[] }

const COLORS = ['gray', 'brown', 'orange', 'yellow', 'green', 'blue', 'purple', 'pink', 'red']
/** `blue_bg` in Notion's Markdown is `blue_background` on a block here. */
export const colorIn = (c: string | undefined) => (c && COLORS.includes(c.replace(/_bg$/, '')) ? c.replace(/_bg$/, '_background') : null)
export const colorOut = (c: unknown) => (typeof c === 'string' ? c.replace(/_background$/, '_bg') : '')

/** The editor's kinds of callout, as the icon and color each has in Notion. */
export const KINDS: Record<string, [icon: string, color: string]> = { note: ['ℹ️', 'blue_bg'], tip: ['💡', 'green_bg'], important: ['❗', 'purple_bg'], warning: ['⚠️', 'yellow_bg'], caution: ['🛑', 'red_bg'] }

export const text = (t: string, marks: Mark[] = []): NotionBlock => ({ type: 'text', text: t, ...(marks.length && { marks }) })
export const block = (type: string, attrs: Record<string, unknown>, content?: NotionBlock[]): NotionBlock => {
	const set = Object.fromEntries(Object.entries(attrs).filter(([, v]) => v !== null && v !== undefined && v !== '' && v !== 0 && v !== false))
	return { type, ...(Object.keys(set).length && { attrs: set }), ...(content?.length && { content }) }
}

/** A block as text that is the same however its unset attributes were saved, and without its id. */
export function keyOf(node: NotionBlock): string {
	const plain = (n: NotionBlock): unknown => {
		if (typeof n.notion === 'string') return { notion: n.notion, ...(n.attrs?.depth ? { depth: n.attrs.depth } : {}) }
		const attrs = Object.entries(n.attrs ?? {})
			.filter(([k, v]) => k !== 'id' && k !== 'unread' && v !== null && v !== undefined && v !== '' && v !== 0 && v !== false && !(v === 1 && k !== 'depth') && !(k === 'kind' && v === 'bullet'))
			.sort(([a], [b]) => (a < b ? -1 : 1))
		const kids: NotionBlock[] = []
		for (const c of n.content ?? []) {
			const last = kids.at(-1)
			if (c.type === 'text' && last?.type === 'text' && marksKey(last) === marksKey(c)) kids[kids.length - 1] = { ...last, text: last.text! + c.text! }
			else kids.push(c)
		}
		return { t: n.type, ...(n.text !== undefined && { text: n.text, m: marksKey(n) }), ...(attrs.length && { a: attrs }), ...(kids.length && { c: kids.map(plain) }) }
	}
	return JSON.stringify(plain(node))
}
const marksKey = (n: NotionBlock) =>
	(n.marks ?? [])
		.map((m) => `${m.type}:${m.attrs?.color ?? m.attrs?.href ?? ''}`)
		.sort()
		.join(' ')

/** The words in blocks, without their marks. */
export const plainOf = (nodes: NotionBlock[]): string => nodes.map((n) => n.text ?? (n.type === 'hard_break' ? '\n' : plainOf(n.content ?? []))).join('')
