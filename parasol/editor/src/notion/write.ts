/** The editor's blocks written as Notion's Markdown (version 2): the ones that didn't change in the words Notion had for them. */
import { colorOut, keyOf, KINDS, plainOf, type NotionBlock, type NotionPiece } from './blocks'
import { piecesOf, read, readNotion, type NotionReadOptions } from './read'

const quoteAttr = (v: string) => v.replaceAll('&', '&amp;').replaceAll('"', '&quot;')
const tagOf = (name: string, attrs: Record<string, string | number | null | undefined> = {}) =>
	`<${name}${Object.entries(attrs)
		.filter(([, v]) => v !== null && v !== undefined && v !== '')
		.map(([k, v]) => ` ${k}="${quoteAttr(String(v))}"`)
		.join('')}>`
const wrap = (open: string, inner: string) => `${open}\n${inner}\n</${/^<([a-z0-9-]+)/.exec(open)![1]}>`
/** Text with every character that means something to Notion escaped. */
const escape = (t: string) => t.replace(/[\\*_~`$[\]<|^]|&(?=#?\w+;)|=(?==)|:(?=[a-z][\w-]*:)/gi, '\\$&')
const address = (href: string) => href.replace(/[\s()<>\\]/g, (c) => ({ '(': '%28', ')': '%29', '<': '%3C', '>': '%3E', '\\': '%5C' })[c] ?? encodeURIComponent(c))

/** The order tags go round a word, outermost first. */
const ORDER = ['textColor', 'highlight', 'strong', 'em', 'strikethrough', 'underline', 'code']
const TAGS: Record<string, string> = { strong: 'b', em: 'i', strikethrough: 's', underline: 'u' }

export function writeInline(nodes: NotionBlock[] = []): string {
	const link = (n: NotionBlock) => String(n.marks?.find((m) => m.type === 'link')?.attrs?.href ?? '')
	let out = ''
	for (let i = 0; i < nodes.length; ) {
		const href = link(nodes[i])
		let run = ''
		do run += writeLeaf(nodes[i++])
		while (i < nodes.length && link(nodes[i]) === href)
		const next = href && run ? `[${run}](${address(href)})` : run
		// An exclamation mark before a link would make it a picture.
		if (next.startsWith('[') && out.endsWith('!')) out = `${out.slice(0, -1)}\\!`
		out += next
	}
	return out
}
function writeLeaf(n: NotionBlock): string {
	const marks = [...(n.marks ?? [])].sort((a, b) => ORDER.indexOf(b.type) - ORDER.indexOf(a.type))
	const code = marks.some((m) => m.type === 'code')
	let s = ''
	if (typeof n.notion === 'string') s = n.notion
	else if (n.type === 'text') s = code ? n.text! : escape(n.text!).replaceAll('\n', '<br />')
	else if (n.type === 'hard_break') return '<br />'
	else if (n.type === 'footnote_ref') return `\\[^${String(n.attrs?.label)}\\]`
	else if (n.type === 'inline_image') s = `[${escape(String(n.attrs?.alt || 'Image'))}](${address(String(n.attrs?.src))})`
	else if (n.type === 'mention') s = escape(String(n.attrs?.label ?? ''))
	else s = escape(plainOf([n]))
	for (const m of marks) {
		if (m.type === 'code') s = `<code>${s}</code>`
		else if (TAGS[m.type]) s = `<${TAGS[m.type]}>${s}</${TAGS[m.type]}>`
		// Notion's words have one color each, a text color or a background.
		else if (m.type === 'highlight') s = `<span color="${String(m.attrs?.color ?? 'yellow')}_bg">${s}</span>`
		else if (m.type === 'textColor' && !marks.some((x) => x.type === 'highlight')) s = `<span color="${String(m.attrs?.color)}">${s}</span>`
	}
	return s
}
/** Without the spaces and line breaks at its edges. (One expression for the end would try every run of spaces in the text.) */
function trimmed(s: string): string {
	s = s.replace(/^(?:\s|<br \/>)+/, '')
	for (let end = s.trimEnd(); ; end = s.trimEnd()) {
		if (!end.endsWith('<br />')) return end
		s = end.slice(0, -'<br />'.length)
	}
}
/** A block's own line of text: nothing at its edges, and not taken for a list or a heading. */
const line = (n: NotionBlock) =>
	trimmed(writeInline(n.content))
		.replace(/^(#{1,6}(?=\s|$)|>|[-+](?=\s|$|-)|:{3})/, '\\$1')
		.replace(/^(\d{1,9})([.)])(?=\s|$)/, '$1\\$2')

type Tree = { node: NotionBlock; children: Tree[] }
/** Blocks in a row, each with how far in it is, as blocks inside blocks. */
function treeOf(nodes: NotionBlock[]): Tree[] {
	const out: Tree[] = []
	const open: { depth: number; tree: Tree }[] = []
	for (const node of nodes) {
		const depth = Number(node.attrs?.depth ?? 0)
		while (open.length && open.at(-1)!.depth >= depth) open.pop()
		const tree: Tree = { node, children: [] }
		;(open.at(-1)?.tree.children ?? out).push(tree)
		open.push({ depth, tree })
	}
	return out
}
const isRow = (t: Tree) => t.node.type === 'flat_list_item'
const plainImage = (t: Tree): boolean => t.node.type === 'image' && !t.node.attrs?.color && !t.children.length
/** Whether a row can be written with a dash: no color, and nothing but such rows and pictures inside it. */
const plainRow = (t: Tree): boolean => isRow(t) && !t.node.attrs?.color && !t.node.more && t.children.every((c) => plainRow(c) || plainImage(c))
/** A picture in a list, as Notion writes it: its address as it is, but for quotes. */
function imageLine({ attrs: a = {} }: NotionBlock): string {
	const caption = escape(String(a.caption ?? a.alt ?? '')).replaceAll('\n', '<br />')
	const open = `<image source="${String(a.src ?? '').replaceAll('"', '%22')}"`
	return caption ? `${open}>${caption}</image>` : `${open} />`
}

function rowLines(rows: Tree[], indent = ''): string[] {
	let n = 0
	return rows.flatMap(({ node, children }) => {
		if (node.type === 'image') {
			n = 0
			return [`${indent}${imageLine(node)}`]
		}
		const kind = node.attrs?.kind ?? 'bullet'
		n = kind === 'ordered' ? (n ? n + 1 : Number(node.attrs?.start ?? 1)) : 0
		const mark = kind === 'ordered' ? `${n}.` : '-'
		const box = kind === 'todo' ? ` [${node.attrs?.checked ? 'x' : ' '}]` : ''
		return [`${indent}${mark}${box} ${line(node)}`.trimEnd(), ...rowLines(children, `${indent}${' '.repeat(mark.length + 1)}`)]
	})
}
const withInside = (title: string, children: Tree[]) => [title || '<p />', ...writeTrees(children)].join('\n\n')

function writeTrees(trees: Tree[]): string[] {
	const out: string[] = []
	for (let i = 0; i < trees.length; ) {
		const t = trees[i]
		if (!isRow(t)) {
			out.push(...writeBlock(t))
			i++
			continue
		}
		// Rows of one kind side by side are one list; one that needs a tag gives its list tags.
		const kind = t.node.attrs?.kind ?? 'bullet'
		let end = i
		while (end < trees.length && isRow(trees[end]) && (trees[end].node.attrs?.kind ?? 'bullet') === kind) end++
		const rows = trees.slice(i, end)
		if (rows.every(plainRow)) out.push(rowLines(rows).join('\n'))
		else if (kind === 'todo') for (const r of rows) out.push(wrap(tagOf('todo', { checked: String(!!r.node.attrs?.checked), color: colorOut(r.node.attrs?.color) }), withInside(line(r.node), r.children)))
		else out.push(wrap(kind === 'ordered' ? tagOf('ol', { type: rows.find((r) => r.node.more)?.node.more!.type, start: Number(rows[0].node.attrs?.start) > 1 ? Number(rows[0].node.attrs!.start) : null }) : '<ul>', rows.map((r) => wrap(tagOf('li', { color: colorOut(r.node.attrs?.color) }), withInside(line(r.node), r.children))).join('\n')))
		i = end
	}
	return out
}

function writeBlock({ node, children }: Tree): string[] {
	const a = node.attrs ?? {}
	const color = colorOut(a.color)
	const after = () => writeTrees(children)
	if (typeof node.notion === 'string') return [node.notion, ...after()]
	/** The first block's line, and what comes after it. */
	const split = (nodes: NotionBlock[]): string => {
		const [first, ...rest] = nodes
		const own = first?.type === 'paragraph' && !first.attrs?.color && !Number(rest[0]?.attrs?.depth ?? 0)
		return withInside(own ? line(first) : '', treeOf(own ? rest : nodes))
	}
	switch (node.type) {
		case 'paragraph': {
			const own = line(node)
			// Spaces it starts with only last inside a tag.
			const [spaces] = own ? /^[ \t]*/.exec(String(node.content?.[0]?.text ?? ''))! : ['']
			if (!color && !children.length && !spaces) return [own || '<p />']
			// In a word with marks they are inside its tags already.
			return [wrap(tagOf('p', { color }), withInside((node.content?.[0]?.marks?.length ? '' : spaces) + own, children))]
		}
		case 'heading': {
			const level = Math.min(4, Number(a.level ?? 1))
			const own = line(node)
			if (!own) return ['<p />', ...after()]
			return [color ? wrap(tagOf(`h${level}`, { color }), own) : `${'#'.repeat(level)} ${own.replace(/^\\(?=[#>+-])/, '')}`, ...after()]
		}
		case 'footnote':
			return [`\\[^${String(a.label)}\\]: ${writeInline(node.content).trim()}`, ...after()]
		case 'blockquote': {
			const kids = node.content ?? []
			const own = kids.length === 1 && kids[0].type === 'paragraph' && !kids[0].attrs?.color ? line(kids[0]) : ''
			return [own && !color ? `> ${own}` : wrap(tagOf('quote', { color }), split(kids)), ...after()]
		}
		case 'callout': {
			const kind = KINDS[String(a.kind ?? '')]
			const icon = a.icon as { type?: string; emoji?: string; src?: string } | string | null | undefined
			const own = typeof icon === 'string' ? (icon.includes(':') ? '' : icon) : (icon?.emoji ?? (icon?.type === 'picture' ? icon.src : ''))
			return [wrap(tagOf('callout', { icon: own || kind?.[0] || (icon ? 'ℹ️' : ''), color: color || kind?.[1] }), split(node.content ?? [])), ...after()]
		}
		case 'toggle': {
			const [summary, ...kids] = node.content ?? []
			const level = Number(summary?.attrs?.heading ?? 0)
			return [wrap(tagOf('toggle', { heading: level ? `h${level}` : '', color }), withInside(summary ? line(summary) : '', treeOf(kids))), ...after()]
		}
		case 'code_block': {
			const code = plainOf(node.content ?? [])
			const longest = Math.max(2, ...[...code.matchAll(/`{3,}/g)].map((m) => m[0].length))
			const fence = '`'.repeat(longest + 1)
			return [`${fence}${String(a.language || 'txt')}\n${code}\n${fence}`, ...after()]
		}
		case 'horizontal_rule':
			return ['---', ...after()]
		case 'image':
			if (color) return [`${tagOf('image', { source: String(a.src ?? ''), color })}${escape(String(a.caption ?? a.alt ?? ''))}</image>`, ...after()]
			return [`![${escape(String(a.caption ?? a.alt ?? ''))}](${address(String(a.src ?? ''))})`, ...after()]
		case 'video':
		case 'audio':
		case 'embed': {
			const caption = String(a.title ?? a.name ?? '')
			const open = tagOf(node.type, { source: String(a.src ?? a.href ?? ''), ...node.more })
			return [caption ? wrap(open, escape(caption)) : open.replace(/>$/, ' />'), ...after()]
		}
		case 'column_list': {
			const columns = node.content ?? []
			if (columns.length < 2) return [...writeTrees(treeOf(columns[0]?.content ?? [])), ...after()]
			const widths = columns.map((c) => Number(c.attrs?.width ?? 1))
			const all = widths.reduce((x, y) => x + y, 0)
			const even = widths.every((w) => Math.abs(w - widths[0]) < 0.001)
			return [wrap('<columns>', columns.map((c, i) => wrap(tagOf('column', { ratio: even ? null : Math.round((widths[i] / all) * 10_000) / 100 }), writeTrees(treeOf(c.content ?? [])).join('\n\n'))).join('\n')), ...after()]
		}
		case 'table':
			return [writeTable(node), ...after()]
		default:
			return [escape(plainOf([node])) || '<p />', ...after()]
	}
}

/** A table's rows with a cell in every place: Notion has no merged cells, so what one covers is empty. */
function squared(table: NotionBlock): NotionBlock[][] {
	const out: NotionBlock[][] = (table.content ?? []).map((): NotionBlock[] => [])
	;(table.content ?? []).forEach((row, y) => {
		let x = 0
		for (const cell of row.content ?? []) {
			while (out[y][x]) x++
			const [wide, tall] = [Number(cell.attrs?.colspan ?? 1), Number(cell.attrs?.rowspan ?? 1)]
			for (let j = y; j < Math.min(y + tall, out.length); j++) for (let i = x; i < x + wide; i++) out[j][i] = i === x && j === y ? cell : { type: cell.type }
		}
	})
	const most = Math.max(0, ...out.map((r) => r.length))
	return out.map((r) => Array.from({ length: most }, (_, i) => r[i] ?? { type: 'table_cell' }))
}

function writeTable(table: NotionBlock): string {
	const rows = squared(table)
	if (!rows[0]?.length) return '<p />'
	const inner = (c: NotionBlock) => (c.content ?? []).map((p) => writeInline(p.content).trim()).filter(Boolean).join('<br />')
	// A pipe in inline code would end the cell in a table of pipes.
	const pipedCode = (c: NotionBlock) => (inner(c).match(/<code>[^]*?<\/code>/g) ?? []).some((code) => code.includes('|'))
	const color = (c: NotionBlock) => colorOut(c.content?.find((p) => p.attrs?.color)?.attrs?.color)
	const header = (c: NotionBlock) => c.type === 'table_header'
	const topRow = rows[0]?.every(header) ?? false
	const firstColumn = rows.length > 1 && rows.every((r) => r[0] && header(r[0]))
	const widths = (rows[0] ?? []).map((c) => (c.attrs?.colwidth as number[] | null | undefined)?.[0])
	if (!table.more && !rows.flat().some(pipedCode) && topRow && !firstColumn && !widths.some(Boolean) && !rows.flat().some(color)) {
		const row = (cells: string[]) => `| ${cells.join(' | ')} |`
		return [row(rows[0].map(inner)), row(rows[0].map(() => '---')), ...rows.slice(1).map((r) => row(r.map(inner)))].join('\n')
	}
	const cols = widths.some(Boolean) ? `<colgroup>\n${widths.map((w) => tagOf('col', { width: w }).replace(/>$/, ' />')).join('\n')}\n</colgroup>\n` : ''
	return wrap(tagOf('table', { ...table.more, 'header-row': String(topRow), 'header-column': String(firstColumn) }), cols + rows.map((r) => wrap('<tr>', r.map((c) => wrap(tagOf('td', { color: color(c) }), inner(c))).join('\n'))).join('\n'))
}

/** The page as pieces of Notion's Markdown: those of `was` whose blocks are unchanged as they were written, the rest anew. */
export function writeNotion(doc: NotionBlock, was: NotionPiece[] = []): NotionPiece[] {
	const blocks = doc.content ?? []
	const keys = blocks.map(keyOf)
	const deep = (i: number) => Number(blocks[i]?.attrs?.depth ?? 0) > 0
	const used = new Set<number>()
	const starting = new Map<string, number[]>()
	was.forEach((p, i) => p.keys.length && starting.set(p.keys[0], [...(starting.get(p.keys[0]) ?? []), i]))
	const out: NotionPiece[] = []
	let whole = blocks
	const write = (fresh: number[]) => {
		// One piece for each block at the top with what's in it, so a change stays as small as it can be.
		const nodes = fresh.map((i) => whole[i])
		const trees = treeOf(nodes)
		let at = 0
		const size = (t: Tree): number => 1 + t.children.reduce((n, c) => n + size(c), 0)
		for (let i = 0; i < trees.length; ) {
			let end = i + 1
			if (isRow(trees[i])) while (end < trees.length && isRow(trees[end]) && (trees[end].node.attrs?.kind ?? 'bullet') === (trees[i].node.attrs?.kind ?? 'bullet')) end++
			const group = trees.slice(i, end)
			const count = group.reduce((n, t) => n + size(t), 0)
			const mine = fresh.slice(at, at + count).map((k) => keys[k])
			// Some write as several pieces (a heading with blocks under it): the first stands for them all.
			const texts = writeTrees(group)
			texts.forEach((t, k) => out.push({ text: t, keys: k ? [] : mine }))
			at += count
			i = end
		}
	}
	// Which blocks are as they were, and the runs between them that aren't.
	const plan: (NotionPiece | number[])[] = []
	let fresh: number[] = []
	const flush = () => {
		if (fresh.length) plan.push(fresh)
		fresh = []
	}
	let next = 0
	for (let i = 0; i < blocks.length; ) {
		const fits = (p: number) => !used.has(p) && was[p].keys.every((k, n) => k === keys[i + n]) && !deep(i) && !deep(i + was[p].keys.length)
		const same = starting.get(keys[i]) ?? []
		const pick = same.find((p) => p >= next && fits(p)) ?? same.find(fits)
		if (pick === undefined) {
			fresh.push(i++)
			continue
		}
		flush()
		used.add(pick)
		next = pick + 1
		plan.push(was[pick])
		i += was[pick].keys.length
	}
	flush()
	whole = keepMore(blocks, new Set(plan.filter(Array.isArray).flat()), was.filter((_, i) => !used.has(i)))
	for (const p of plan) if (Array.isArray(p)) write(p); else out.push(p)
	keepComments(out, was)
	// A page with one empty line is an empty page.
	return out.length === 1 && out[0].text === '<p />' && !was.length ? [] : out
}
/** Gives the blocks written anew what the editor has no place for (`more`), from the blocks they were: first those that are the same, then the rest in order. */
function keepMore(blocks: NotionBlock[], fresh: Set<number>, gone: NotionPiece[]): NotionBlock[] {
	const old = gone.filter((p) => /<ol\b[^>]*\btype=|<table\b[^>]*\bfit-page-width=|<(?:video|audio)\b[^>]*\bcolor=/.test(p.text)).length ? gone.flatMap((p) => read(p.text)) : []
	if (!old.length) return blocks
	const kindOf = (n: NotionBlock) => (n.type === 'flat_list_item' ? (n.attrs?.kind === 'ordered' ? 'ordered' : '') : ['table', 'video', 'audio'].includes(n.type) ? n.type : '')
	const all = (nodes: NotionBlock[]): NotionBlock[] => nodes.flatMap((n) => [...(kindOf(n) ? [n] : []), ...all(n.content ?? [])])
	const were = all(old)
	const are = all(blocks.filter((_, i) => fresh.has(i)))
	const more = new Map<NotionBlock, Record<string, string>>()
	for (const kind of new Set(were.map(kindOf))) {
		const a = were.filter((n) => kindOf(n) === kind)
		const b = are.filter((n) => kindOf(n) === kind)
		const pair = (x: NotionBlock, y: NotionBlock): void => void (x.more && more.set(y, x.more))
		const same = (x?: NotionBlock, y?: NotionBlock) => !!x && !!y && keyOf(x) === keyOf(y)
		while (same(a[0], b[0])) pair(a.shift()!, b.shift()!)
		while (same(a.at(-1), b.at(-1))) pair(a.pop()!, b.pop()!)
		while (a.length && b.length) pair(a.shift()!, b.shift()!)
	}
	const put = (n: NotionBlock): NotionBlock => {
		const content = n.content?.map(put)
		return { ...n, ...(content && { content }), ...(more.has(n) && { more: more.get(n) }) }
	}
	return more.size ? blocks.map((n, i) => (fresh.has(i) ? put(n) : n)) : blocks
}
/** A comment is on words, which Notion marks with a tag round them: in a block written anew, the same words get their mark back. */
function keepComments(out: NotionPiece[], was: NotionPiece[]): void {
	const left = new Set(out)
	const gone = was.filter((p) => !left.has(p)).flatMap((p) => [...p.text.matchAll(/<span\b[^>]*?\bdiscussion-urls="([^"]*)"[^>]*>([^<]+)<\/span>/g)])
	const before = new Set(was)
	for (const [, urls, words] of gone) {
		const homes = out.flatMap((p, i) => (!before.has(p) && p.text.split(words).length === 2 && !p.text.startsWith('```') ? [i] : []))
		if (homes.length !== 1) continue
		const p = out[homes[0]]
		out[homes[0]] = { ...p, text: p.text.replace(words, () => `<span discussion-urls="${urls}">${words}</span>`) }
	}
}

/** What was sent, in the words Notion answered with: as many pieces came back as went, so each is the same blocks. */
export function answered(sent: NotionPiece[], markdown: string, options: NotionReadOptions = {}): NotionPiece[] {
	const texts = piecesOf(markdown)
	return texts.length === sent.length ? texts.map((t, i) => ({ text: t, keys: sent[i].keys })) : readNotion(markdown, options).pieces
}
