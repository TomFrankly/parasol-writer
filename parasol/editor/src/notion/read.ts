/** Notion's Markdown (version 2) read into the editor's blocks. index.ts says how a page is kept as it was written. */
import { block, colorIn, keyOf, KINDS, plainOf, text, type NotionBlock, type Mark, type NotionPiece } from './blocks'

const unescapeHtml = (s: string) => s.replace(/&(lt|gt|amp|quot|#39);/g, (_, n: string) => ({ lt: '<', gt: '>', amp: '&', quot: '"', '#39': "'" })[n]!)
function attrsIn(tag: string): Record<string, string> {
	const out: Record<string, string> = {}
	for (const m of tag.matchAll(/([a-z][a-z0-9-]*)="([^"]*)"/g)) out[m[1]] = unescapeHtml(m[2])
	return out
}

const OPEN = /^<([a-z][a-z0-9_-]*)((?:\s+[a-z][a-z0-9-]*(?:="[^"]*")?)*)\s*(\/?)>/
/** Tags that stand in a line of text. Any other starts a block. */
const INLINE = new Set(['b', 'strong', 'i', 'em', 's', 'del', 'u', 'code', 'span', 'br', 'mention', 'date', 'link-preview', 'a'])
const MARKS: Record<string, string> = { b: 'strong', strong: 'strong', i: 'em', em: 'em', s: 'strikethrough', del: 'strikethrough', u: 'underline' }

/** What decides where a tag ends: a fence, an escaped character, and any tag. */
const TAG_OR_CODE = /(?:^|\n)([ \t]*)(`{3,}|~{3,})|\\[^]|<(\/?)([a-z][a-z0-9_-]*)(?:\s+[a-z][a-z0-9-]*(?:="[^"]*")?)*\s*(\/?)>/g
/**
 * Where each tag in a text ends: the start of its `</name>`, by where the tag starts, or -1. Its own kind
 * inside it is counted, and nothing in code is. The text is gone through once, when first asked, however
 * many tags it has.
 */
function endsIn(s: string): (tagStart: number) => number {
	let ends: Map<number, number> | null = null
	return (at) => (ends ??= matchTags(s)).get(at) ?? -1
}
function matchTags(s: string): Map<number, number> {
	const ends = new Map<number, number>()
	const open = new Map<string, number[]>()
	/** Fences, and `<code>`, that have no end from here on. */
	const endless = new Set<string>()
	const find = (words: string, from: number): number => {
		if (endless.has(words)) return -1
		const at = s.indexOf(words, from)
		if (at < 0) endless.add(words)
		return at
	}
	const re = new RegExp(TAG_OR_CODE)
	for (let m = re.exec(s); m; m = re.exec(s)) {
		const [whole, indent, fence, closes, name, self] = m
		if (fence) {
			const last = `\n${indent}${fence}`
			let end = find(last, m.index + whole.length)
			while (end >= 0 && !/^(?:\n|$)/.test(s.slice(end + last.length, end + last.length + 1))) end = find(last, end + 1)
			if (end >= 0) re.lastIndex = end + last.length
		} else if (name === 'code' && !closes && !self) {
			// Inline code holds its text as it is: a backslash there escapes nothing.
			const end = find('</code>', re.lastIndex)
			if (end < 0) continue
			ends.set(m.index, end)
			re.lastIndex = end + '</code>'.length
		} else if (name && closes) {
			const start = open.get(name)?.pop()
			if (start !== undefined) ends.set(start, m.index)
		} else if (name && !self) {
			const starts = open.get(name)
			if (starts) starts.push(m.index)
			else open.set(name, [m.index])
		}
	}
	return ends
}

const day = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })

const EMOJI = /^:[a-z][\w-]*:/i

/** A line of text, with its marks. */
export function readInline(s: string, marks: Mark[] = []): NotionBlock[] {
	const out: NotionBlock[] = []
	const endOf = endsIn(s)
	let run = ''
	const flush = () => {
		if (run) out.push(text(run, marks))
		run = ''
	}
	const add = (nodes: NotionBlock[]) => {
		flush()
		out.push(...nodes)
	}
	const kept = (type: string, label: string, notion: string) => add([{ type, text: label, notion, ...(marks.length && { marks }) }])
	for (let i = 0; i < s.length; ) {
		const c = s[i]
		if (c === '\\') {
			if (s[i + 1] === '\n') {
				add([{ type: 'hard_break' }])
				i += 2
			} else if (/[!-/:-@[-`{-~]/.test(s[i + 1] ?? '')) {
				run += s[i + 1]
				i += 2
			} else run += s[i++]
			continue
		}
		if (c === '\n') {
			// A line of its own is only wrapped text, but for the ones around a `<br />`.
			if (run && !run.endsWith(' ')) run += ' '
			i++
			continue
		}
		// Notion escapes these colons in plain words, so without that it's a custom emoji.
		const emoji = c === ':' ? EMOJI.exec(s.slice(i)) : null
		if (emoji) {
			kept('notion_emoji', emoji[0], emoji[0])
			i += emoji[0].length
			continue
		}
		const tag = c === '<' ? OPEN.exec(s.slice(i)) : null
		if (tag && INLINE.has(tag[1])) {
			const [whole, name, rest, self] = tag
			const at = attrsIn(rest)
			const from = i + whole.length
			if (name === 'br') {
				add([{ type: 'hard_break' }])
				i = from
				continue
			}
			const end = self ? from : endOf(i)
			if (end >= 0) {
				const inside = self ? '' : s.slice(from, end)
				const after = self ? from : end + name.length + 3
				if (MARKS[name]) add(readInline(inside, [...marks, { type: MARKS[name] }]))
				else if (name === 'code') add(inside ? [text(inside, [...marks, { type: 'code' }])] : [])
				else if (name === 'span') {
					const color = colorIn(at.color)
					const mark = color && (color.endsWith('_background') ? { type: 'highlight', attrs: { color: color.replace('_background', '') } } : { type: 'textColor', attrs: { color } })
					add(readInline(inside, mark ? [...marks.filter((m) => m.type !== mark.type), mark] : marks))
				} else if (name === 'a') add(readInline(inside, at.href ? [...marks, { type: 'link', attrs: { href: at.href } }] : marks))
				else if (name === 'date') kept('notion_date', at.start ? `${day(at.start)}${at['start-time'] ? ` ${at['start-time']}` : ''}${at.end ? ` → ${day(at.end)}` : ''}` : 'Date', s.slice(i, after))
				else kept(name === 'mention' ? 'notion_mention' : 'notion_link_preview', plainOf(readInline(inside)) || at.url || 'Mention', s.slice(i, after))
				i = after
				continue
			}
		}
		if (c === '[') {
			const cite = /^\[\^(https?:[^\]]+)\]/.exec(s.slice(i))
			if (cite) {
				kept('notion_citation', '[source]', cite[0])
				i += cite[0].length
				continue
			}
			const link = linkAt(s, i)
			if (link) {
				add(readInline(link.label, [...marks, { type: 'link', attrs: { href: link.href } }]))
				i = link.end
				continue
			}
		}
		if (c === '$') {
			const math = /^\$(?!\s)((?:\\.|[^$\\\n])+?)(?<!\s)\$(?!\d)/.exec(s.slice(i))
			if (math) {
				kept('notion_equation', math[1], math[0])
				i += math[0].length
				continue
			}
		}
		const entity = c === '&' ? /^&(lt|gt|amp|quot|#39);/.exec(s.slice(i)) : null
		if (entity) {
			run += unescapeHtml(entity[0])
			i += entity[0].length
			continue
		}
		run += c
		i++
	}
	flush()
	return out
}

/** `[label](address)` at `i`, its label's own brackets counted, and those in inline code not. */
function linkAt(s: string, i: number): { label: string; href: string; end: number } | null {
	let depth = 0
	let j = i
	for (; j < s.length; j++) {
		if (s[j] === '\\') j++
		else if (s[j] === '<' && s.startsWith('<code>', j)) j = Math.max(j, s.indexOf('</code>', j))
		else if (s[j] === '[') depth++
		else if (s[j] === ']' && !--depth) break
	}
	if (s[j + 1] !== '(') return null
	let k = j + 2
	for (depth = 1; k < s.length; k++) {
		if (s[k] === '\\') k++
		else if (s[k] === '(') depth++
		else if (s[k] === ')' && !--depth) break
		else if (s[k] === '\n') return null
	}
	if (k >= s.length) return null
	return { label: s.slice(i + 1, j), href: s.slice(j + 2, k).replace(/^<|>$/g, '').replace(/\\([!-/:-@[-`{-~])/g, '$1'), end: k + 1 }
}

const LIST = /^([ \t]*)(?:([-*+])|(\d{1,9})[.)])(?:[ \t]+(?:\[([ xX])\](?=[ \t]|$)[ \t]?)?([^]*)|[ \t]*)$/
const width = (indent: string) => [...indent].reduce((n, c) => n + (c === '\t' ? 4 : 1), 0)
const fenceOf = (line: string) => /^(`{3,}|~{3,})(.*)$/.exec(line)

/** The text cut into its pieces. Joined by a blank line they are the text again. */
export function piecesOf(markdown: string): string[] {
	const lines = markdown.replace(/\r\n?/g, '\n').split('\n')
	const out: string[] = []
	const text = lines.join('\n')
	const endOf = endsIn(text)
	/** Where the line `at` starts in the text. */
	let start = 0
	let at = 0
	while (at < lines.length) {
		if (!lines[at].trim()) {
			start += lines[at].length + 1
			at++
			continue
		}
		let end = at + 1
		const fence = fenceOf(lines[at])
		const tag = OPEN.exec(lines[at])
		if (fence) {
			while (end < lines.length && !(lines[end].startsWith(fence[1]) && !lines[end].slice(fence[1].length).replaceAll(fence[1][0], '').trim())) end++
			end++
		} else if (lines[at].trim() === '$$') {
			while (end < lines.length && lines[end].trim() !== '$$') end++
			end++
		} else if (tag && !INLINE.has(tag[1])) {
			if (!tag[3]) {
				const close = endOf(start)
				if (close >= 0) for (let next = start + lines[at].length + 1; next <= close; end++) next += lines[end].length + 1
			}
			// Anything on the last tag's own line goes with it.
		} else {
			const list = LIST.test(lines[at])
			for (; end < lines.length; end++) {
				if (lines[end].trim()) continue
				// A list goes on past a blank line when what follows is further in.
				if (!list || !/^(?: {2,}|\t)\S/.test(lines[end + 1] ?? '')) break
			}
		}
		const piece = lines.slice(at, end).join('\n')
		out.push(piece)
		start += piece.length + 1
		at = end
	}
	return out
}

const nested = (nodes: NotionBlock[], by: number): NotionBlock[] => (by ? nodes.map((n) => ({ ...n, attrs: { ...n.attrs, depth: Number(n.attrs?.depth ?? 0) + by } })) : nodes)
export const read = (markdown: string): NotionBlock[] => piecesOf(markdown).flatMap(readPiece)
/** A tag's inside: its first piece is its own line of text, and the rest are the blocks in it. */
function inside(body: string): { title: NotionBlock[]; children: NotionBlock[] } {
	const [first, ...rest] = piecesOf(body)
	if (first === undefined || /^<p\s*\/>$/.test(first.trim())) return { title: [], children: rest.flatMap(readPiece) }
	// It starts with a block, so it has no line of its own.
	const tag = OPEN.exec(first)
	if ((tag && !INLINE.has(tag[1])) || LIST.test(first.split('\n')[0]) || /^(#{1,6} |> |`{3}|\||!\[|---$|\$\$$)/.test(first)) return { title: [], children: [first, ...rest].flatMap(readPiece) }
	return { title: readInline(first), children: rest.flatMap(readPiece) }
}

/** Tags deeper than this are kept as Notion wrote them: reading or drawing them would run out of stack. */
const DEEPEST = 100
let deep = 0
function readPiece(piece: string): NotionBlock[] {
	deep++
	try {
		return readBlock(piece)
	} finally {
		deep--
	}
}
function readBlock(piece: string): NotionBlock[] {
	const lines = piece.split('\n')
	const first = lines[0]
	const fence = fenceOf(first)
	if (fence) {
		const code = lines.slice(1, lines.length > 1 && lines.at(-1)!.startsWith(fence[1]) ? -1 : undefined).join('\n')
		const language = fence[2].trim()
		return [block('code_block', { language: /^(txt|plain text|text)$/i.test(language) ? '' : language }, code ? [text(code)] : [])]
	}
	if (first.trim() === '$$') return [{ type: 'notion_equation', text: lines.slice(1, -1).join('\n'), notion: piece }]
	const heading = /^(#{1,6})[ \t]+([^]*)$/.exec(first)
	if (heading && lines.length === 1) return [block('heading', { level: heading[1].length }, readInline(heading[2]))]
	if (/^(?:-{3,}|\*{3,}|_{3,})\s*$/.test(piece)) return [{ type: 'horizontal_rule' }]
	if (first.startsWith('![') && lines.length === 1) {
		const image = linkAt(piece, 1)
		if (image && image.end === piece.trimEnd().length) return [block('image', { src: image.href, caption: plainOf(readInline(image.label)) })]
	}
	if (first.startsWith('>')) {
		const body = lines.map((l) => l.replace(/^> ?/, '')).join('\n')
		return [{ type: 'blockquote', content: [block('paragraph', {}, readInline(body))] }]
	}
	if (first.startsWith('|') && /^\|?[\s:|-]+\|?$/.test(lines[1] ?? '')) return [pipeTable(lines)]
	if (LIST.test(first)) return listRows(lines)
	const tag = OPEN.exec(first)
	if (tag && !INLINE.has(tag[1])) return readTag(piece, tag)
	return [block('paragraph', {}, readInline(piece))]
}

function listRows(lines: string[]): NotionBlock[] {
	const rows: NotionBlock[] = []
	const indents: number[] = []
	for (let i = 0; i < lines.length; i++) {
		const line = lines[i]
		const m = LIST.exec(line)
		if (!m) {
			if (!line.trim()) continue
			const by = /^[ \t]*/.exec(line)![0]
			if (width(by) > (indents[0] ?? 0)) {
				// A block inside an item (a picture, say), as far in as the item's own text: with it go the lines after it that are as far in, up to the next item.
				while (indents.length > 1 && indents.at(-1)! >= width(by)) indents.pop()
				const start = line.slice(by.length)
				// Only wrapped text ends where an item starts; a fence or a tag has its own end.
				const tag = OPEN.exec(start)
				let size = 1
				// Most are one line, a picture's tag. For the rest, the lines after it are read to find its end.
				if (!tag || INLINE.has(tag[1]) || !(tag[3] || start.includes(`</${tag[1]}>`))) {
					let end = i + 1
					while (end < lines.length && (lines[end].startsWith(by) || !lines[end].trim())) end++
					size = piecesOf(lines.slice(i, end).map((l) => l.slice(by.length)).join('\n'))[0].split('\n').length
				}
				const own = lines.slice(i, i + size).map((l) => l.slice(by.length))
				const whole = fenceOf(own[0]) || own[0].trim() === '$$' || (tag && !INLINE.has(tag[1]))
				const next = whole ? -1 : own.findIndex((l) => LIST.test(l))
				const taken = next > 0 ? own.slice(0, next) : own
				rows.push(...nested(readPiece(taken.join('\n')), indents.length))
				i += taken.length - 1
				continue
			}
			// A line that goes on from the item above it.
			const row = rows.findLast((r) => r.type === 'flat_list_item')!
			row.content = [...(row.content ?? []), text(' '), ...readInline(line.trim())]
			continue
		}
		const indent = width(m[1])
		while (indents.length && indents.at(-1)! >= indent) indents.pop()
		const depth = indents.length
		indents.push(indent)
		const kind = m[4] !== undefined ? 'todo' : m[3] ? 'ordered' : 'bullet'
		const starts = m[3] && m[3] !== '1' && !rows.some((r) => r.attrs?.kind === 'ordered' && Number(r.attrs.depth ?? 0) === depth) ? Number(m[3]) : null
		rows.push(block('flat_list_item', { kind, depth, checked: /x/i.test(m[4] ?? ''), start: starts }, readInline(m[5] ?? '')))
	}
	return rows
}

function cellsOf(line: string): string[] {
	const out = ['']
	const row = line.trim().replace(/^\|/, '').replace(/(?<!\\)\|$/, '')
	for (let i = 0; i < row.length; i++) {
		if (row[i] === '\\') out[out.length - 1] += row[i] + (row[++i] ?? '')
		else if (row[i] === '|') out.push('')
		else out[out.length - 1] += row[i]
	}
	// A pipe in inline code is escaped for the table's sake, and nothing else in it is.
	return out.map((c) => c.trim().replace(/<code>[^]*?<\/code>/g, (code) => code.replaceAll('\\|', '|')))
}
const cell = (header: boolean, attrs: Record<string, unknown>, color: string | null, body: string): NotionBlock => ({ ...block(header ? 'table_header' : 'table_cell', attrs), content: [block('paragraph', { color }, readInline(body.trim()))] })
function pipeTable([head, , ...rows]: string[]): NotionBlock {
	const top = cellsOf(head)
	const row = (cells: string[], header: boolean): NotionBlock => ({ type: 'table_row', content: top.map((_, i) => cell(header, {}, null, cells[i] ?? '')) })
	return { type: 'table', content: [row(top, true), ...rows.filter((r) => r.trim()).map((r) => row(cellsOf(r), false))] }
}
/** The parts of `name` straight inside `body`, each with its attributes. */
function parts(body: string, name: string): { attrs: Record<string, string>; body: string }[] {
	const out: { attrs: Record<string, string>; body: string }[] = []
	const endOf = endsIn(body)
	const re = new RegExp(`<(${name})((?:\\s+[a-z][a-z0-9-]*="[^"]*")*)\\s*(/?)>`, 'g')
	for (let m = re.exec(body); m; m = re.exec(body)) {
		const from = m.index + m[0].length
		const end = m[3] ? from : endOf(m.index)
		if (end < 0) break
		out.push({ attrs: { ...attrsIn(m[2]), tag: m[1] }, body: body.slice(from, end) })
		re.lastIndex = m[3] ? from : end + m[1].length + 3
	}
	return out
}
function tagTable(at: Record<string, string>, body: string): NotionBlock | null {
	const cols = parts(body, 'col').map((c) => c.attrs)
	const rows = parts(body.replace(/<colgroup>[\s\S]*?<\/colgroup>/, ''), 'tr')
	if (!rows.length) return null
	const table = rows.map((r, y) =>
		parts(r.body, 'td|th').map((c, x) =>
			cell(c.attrs.tag === 'th' || (at['header-row'] === 'true' && y === 0) || (at['header-column'] === 'true' && x === 0), { colwidth: Number(cols[x]?.width) ? [Number(cols[x].width)] : null }, colorIn(c.attrs.color ?? r.attrs.color ?? cols[x]?.color), c.body),
		),
	)
	const most = Math.max(...table.map((r) => r.length))
	if (!most) return null
	return { type: 'table', content: table.map((r) => ({ type: 'table_row', content: [...r, ...Array.from({ length: most - r.length }, () => cell(false, {}, null, ''))] })) }
}

function readTag(piece: string, [open, name, rest, self]: RegExpExecArray): NotionBlock[] {
	const at = attrsIn(rest)
	const end = self ? open.length : endsIn(piece)(0)
	const kept = (label = ''): NotionBlock[] => [{ type: `notion_${name.replaceAll('-', '_')}`, text: label, notion: piece }]
	if (end < 0) return [block('paragraph', {}, readInline(piece))]
	if (deep > DEEPEST) return kept()
	const body = self ? '' : piece.slice(open.length, end)
	// Words after the closing tag: not a shape Notion writes, so it's left as it is.
	if (!self && piece.slice(end + name.length + 3).trim()) return kept(plainOf(readInline(body)))
	const color = colorIn(at.color)
	const line = () => plainOf(readInline(body.trim()))
	switch (name) {
		case 'p': {
			const { title, children } = inside(body)
			return [block('paragraph', { color }, title), ...nested(children, 1)]
		}
		case 'h1':
		case 'h2':
		case 'h3':
		case 'h4':
			return [block('heading', { level: Number(name[1]), color }, readInline(body.trim()))]
		case 'quote': {
			const { title, children } = inside(body)
			return [block('blockquote', { color }, [...(title.length || !children.length ? [block('paragraph', {}, title)] : []), ...children])]
		}
		case 'callout': {
			const { title, children } = inside(body)
			const kind = Object.keys(KINDS).find((k) => KINDS[k][0] === at.icon && KINDS[k][1] === at.color)
			const icon = !at.icon ? null : /^(https:|\/)/.test(at.icon) ? { type: 'picture', src: at.icon } : { type: 'emoji', emoji: at.icon }
			return [block('callout', { kind, icon, color: kind ? null : color }, [...(title.length || !children.length ? [block('paragraph', {}, title)] : []), ...children])]
		}
		case 'toggle': {
			const { title, children } = inside(body)
			return [block('toggle', { color }, [block('toggle_summary', { heading: Number(at.heading?.[1] ?? 0) }, title), ...children])]
		}
		case 'todo': {
			const { title, children } = inside(body)
			return [block('flat_list_item', { kind: 'todo', checked: at.checked === 'true', color }, title), ...nested(children, 1)]
		}
		case 'ul':
		case 'ol':
			return parts(body, 'li').flatMap((li, i) => {
				const { title, children } = inside(li.body)
				const row = block('flat_list_item', { kind: name === 'ol' ? 'ordered' : 'bullet', color: colorIn(li.attrs.color), start: name === 'ol' && !i && Number(at.start) > 1 ? Number(at.start) : null }, title)
				return [name === 'ol' && at.type ? { ...row, more: { type: at.type } } : row, ...nested(children, 1)]
			})
		case 'columns': {
			const columns = parts(body, 'column')
			// There are no columns inside columns here, and would take the inner ones apart.
			if (columns.length < 2 || columns.some((c) => /(^|\n)<columns>/.test(c.body))) return kept(line())
			return [{ type: 'column_list', content: columns.map((c) => {
				const blocks = read(c.body)
				return block('column', { width: c.attrs.ratio ? Math.round(Number(c.attrs.ratio) * columns.length * 100) / 10_000 : null }, blocks.length ? blocks : [{ type: 'paragraph' }])
			}) }]
		}
		case 'table': {
			const table = tagTable(at, body)
			return table ? [at['fit-page-width'] ? { ...table, more: { 'fit-page-width': at['fit-page-width'] } } : table] : kept()
		}
		case 'image':
			return at.source ? [block('image', { src: at.source, caption: line(), color })] : kept(line())
		case 'video':
			return at.source && /\.(mp4|m4v|webm|mov)([?#]|$)/i.test(at.source) ? [{ ...block('video', { src: at.source, title: line() }), ...(at.color && { more: { color: at.color } }) }] : kept(line() || at.source)
		case 'audio':
			return at.source ? [{ ...block('audio', { src: at.source, name: line() }), ...(at.color && { more: { color: at.color } }) }] : kept(line())
		default:
			return kept(line() || at.alt || at.source || '')
	}
}

/** Footnotes, which Notion hasn't got: they're `[^1]` in its text, and `[^1]: …` for the footnote itself. */
function footnotes(blocks: NotionBlock[]): NotionBlock[] {
	const labels = new Set<string>()
	const notes = blocks.map((b): NotionBlock => {
		const first = b.type === 'paragraph' && b.content?.[0]?.type === 'text' ? b.content[0] : null
		const m = first && !first.marks ? /^\[\^([^\s\]]+)\]:[ ]?/.exec(first.text!) : null
		if (!m) return b
		labels.add(m[1])
		const left = first!.text!.slice(m[0].length)
		return { ...b, type: 'footnote', attrs: { ...b.attrs, label: m[1] }, content: [...(left ? [text(left)] : []), ...b.content!.slice(1)] }
	})
	if (!labels.size) return blocks
	const refs = (n: NotionBlock): NotionBlock[] => {
		if (n.content) return [{ ...n, content: n.type === 'code_block' ? n.content : n.content.flatMap(refs) }]
		if (n.type !== 'text' || n.marks?.some((m) => m.type === 'code')) return [n]
		return n.text!.split(/(\[\^[^\s\]]+\])/).flatMap((t): NotionBlock[] => {
			const label = /^\[\^(.+)\]$/.exec(t)?.[1]
			return label && labels.has(label) ? [{ type: 'footnote_ref', attrs: { label } }] : t ? [{ ...n, text: t }] : []
		})
	}
	return notes.flatMap(refs)
}

/** What to call a block that's kept as it is, and the address it holds. */
export function keptOf(type: string, notion: string): { name: string; source: string } {
	const [, tag = '', rest = ''] = /^<([\w-]+)([^>]*)>/.exec(notion) ?? []
	const at = attrsIn(rest)
	const name = ((tag === 'unknown' && at.alt) || type.replace(/^notion_/, '')).replace(/[_-]+/g, ' ')
	return { name: name === 'pdf' ? 'PDF' : name.charAt(0).toUpperCase() + name.slice(1), source: at.source ?? at.url ?? '' }
}

export type NotionReadOptions = {
	/** Reads `[^1]` with its `[^1]: …` as a footnote, for an editor with footnotes on. Off, they stay text. */
	footnotes?: boolean
}
/** What `readNotion` gives: the page's blocks, and its pieces. */
export type NotionText = { doc: NotionBlock; pieces: NotionPiece[] }
/** A page's text as the editor's blocks, and the pieces to save it by. */
export function readNotion(markdown: string, options: NotionReadOptions = {}): NotionText {
	const texts = piecesOf(markdown)
	const sizes: number[] = []
	const read = texts.flatMap((t) => {
		const got = readPiece(t)
		sizes.push(got.length)
		return got
	})
	const blocks = options.footnotes ? footnotes(read) : read
	let at = 0
	const pieces = texts.map((t, i) => ({ text: t, keys: blocks.slice(at, (at += sizes[i])).map(keyOf) }))
	return { doc: { type: 'doc', content: blocks.length ? blocks : [{ type: 'paragraph' }] }, pieces }
}

/** The subpages, databases and other things in a text that would be deleted in Notion if a save left them out: each one's address and its words. */
export function holds(markdown: string): { url: string; text: string }[] {
	const endOf = endsIn(markdown)
	return [...markdown.matchAll(/<(page|database|folder|unknown)\b[^>]*?\burl="([^"]*)"[^>]*?(\/?)>/g)].map((m) => {
		const from = m.index + m[0].length
		const end = m[3] ? from : endOf(m.index)
		return { url: m[2], text: markdown.slice(m.index, m[3] || end < 0 ? from : end + m[1].length + 3) }
	})
}
