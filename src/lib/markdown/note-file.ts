/**
 * A note's file and the page the editor shows, both ways, changing only what was edited.
 *
 * The kit's `writeMarkdown` writes every block in its own style, so saving a note another editor
 * wrote would rewrite lines nobody touched (`*` bullets become `-`, `__bold__` becomes `**bold**`).
 * Here a file is read into parts that are written back exactly as they were unless their blocks
 * changed:
 *
 * - a byte-order mark, kept or left out as found;
 * - the line endings (CRLF or LF), kept; the editor sees LF;
 * - front matter (`---` … `---` at the top), passed through byte for byte and never shown in the page;
 * - the body, cut into *units*: runs of source text whose blocks, read alone, are exactly the
 *   blocks the whole body reads into. A unit is usually one block (a paragraph, a heading, a list
 *   item); a loose list or anything that only reads right together is one unit;
 * - the text between units (blank lines) and after the last one, kept.
 *
 * `writeNote(file, doc)` lines the page's top-level blocks up with the units: a unit whose blocks
 * are all still there, unchanged and in order, is written as its original text; anything else is
 * written by the kit's writer. With no edit at all the result is the file's own bytes. A unit
 * edited where it stands keeps the blank lines (or line break) it had on either side.
 *
 * With `lineBreaks: 'paragraph'` (an Obsidian vault without Strict line breaks: line-breaks.ts),
 * each line of text is a paragraph of its own, as Obsidian shows it, and paragraphs written new
 * get one line break between them, as Obsidian writes them, rather than a blank line.
 */
import type { Node, Schema } from 'prosemirror-model'
import { fromMarkdown, writeMarkdown, type LineBreaks } from '@parasolui/editor/markdown'

export type Unit = {
	/** The unit's source text, as in the file (LF line endings). */
	text: string
	/** What separates it from the next unit (or ends the body, for the last). */
	after: string
	/** The blocks it reads into. */
	nodes: Node[]
}

export type NoteFile = {
	bom: boolean
	eol: '\n' | '\r\n'
	/** The front matter block with its closing line and line break, as in the file (LF); '' when none. */
	frontMatter: string
	/** What comes before the first unit (blank lines at the top of the body). */
	lead: string
	units: Unit[]
	/** The page as the editor opens it. */
	doc: Node
	/** The file's whole text, as read (with its BOM and line endings), for a no-change save. */
	raw: string
	/** How a single line break between lines of text was read, and how new paragraphs are written. */
	lineBreaks: LineBreaks
}

const FRONT_MATTER = /^(?:---[ \t]*\n[\s\S]*?\n(?:---|\.\.\.)|\+\+\+[ \t]*\n[\s\S]*?\n\+\+\+)[ \t]*(?:\n|$)/

/** The fenced code block a line opens, if any: its fence (``` or ~~~, with its length). */
const fenceOf = (line: string) => /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1] ?? null

/**
 * The body cut at blank lines (never inside a fenced code block or a `$$` math block), as offsets:
 * each chunk runs from the start of its first line to the end of its last. With `eachLine`, at
 * every line break too, and always above a line that may start HTML or math, which can come right
 * under text: readNote groups lines that only read right together (a table) back into one unit.
 */
function chunks(body: string, eachLine = false): { start: number; end: number }[] {
	const out: { start: number; end: number }[] = []
	let fence: string | null = null
	let math = false
	let open = -1
	let lastEnd = 0
	let pos = 0
	for (const line of body.split('\n')) {
		const lineEnd = pos + line.length
		const blank = line.trim() === ''
		if (fence || math) {
			if (fence && new RegExp(`^ {0,3}\\${fence[0]}{${fence.length},}[ \\t]*$`).test(line)) fence = null
			else if (math && line.trim() === '$$') math = false
			lastEnd = lineEnd
		} else if (blank) {
			if (open >= 0) out.push({ start: open, end: lastEnd })
			open = -1
		} else {
			const cut = eachLine || /^ {0,3}(?:<|\$\$)/.test(line)
			if (cut && open >= 0) out.push({ start: open, end: lastEnd })
			if (open < 0 || cut) open = pos
			lastEnd = lineEnd
			const f = fenceOf(line)
			if (f) fence = f
			else if (line.trim() === '$$') math = true
		}
		pos = lineEnd + 1
	}
	if (open >= 0) out.push({ start: open, end: lastEnd })
	return out
}

/** Blocks read alone (`a`) are the note's own (`b`). The first one's `gap`, the blank lines above it in the note, is only known there. */
const same = (a: readonly Node[], b: readonly Node[]) => a.length === b.length && a.every((n, i) => n.eq(b[i]) || (!i && n.type === b[i].type && n.attrs.gap !== b[i].attrs.gap && n.type.create({ ...n.attrs, gap: b[i].attrs.gap }, n.content, n.marks).eq(b[i])))

/** Reads a note's file. `lineBreaks`: how a single line break between lines of text reads (see LineBreaks). */
export function readNote(raw: string, schema: Schema, lineBreaks: LineBreaks = 'space'): NoteFile {
	const bom = raw.startsWith('﻿')
	let text = bom ? raw.slice(1) : raw
	const eol: NoteFile['eol'] = /\r\n/.test(text) ? '\r\n' : '\n'
	if (eol === '\r\n') text = text.replace(/\r\n/g, '\n')
	const fm = FRONT_MATTER.exec(text)
	const frontMatter = fm ? fm[0] : ''
	let body = text.slice(frontMatter.length)
	const leadMatch = /^(?:[ \t]*\n)*/.exec(body)
	const lead = leadMatch ? leadMatch[0] : ''
	body = body.slice(lead.length)

	const options = { lineBreaks }
	const doc = fromMarkdown(body, schema, options)
	const all: Node[] = []
	doc.forEach((n) => all.push(n))

	// Group the chunks into units whose blocks, read alone, are the whole body's blocks in order.
	const parts = chunks(body, lineBreaks === 'paragraph')
	const units: Unit[] = []
	const afterOf = (j: number) => body.slice(parts[j].end, j + 1 < parts.length ? parts[j + 1].start : body.length)
	let at = 0
	/** Each unit's first chunk and first block, to join a unit to the one before. */
	const starts: { part: number; at: number }[] = []
	for (let i = 0; i < parts.length; ) {
		let j = i
		let found: Node[] | null = null
		for (; j < parts.length; j++) {
			const nodes = blocksOf(body.slice(parts[i].start, parts[j].end), schema, options)
			if (same(nodes, all.slice(at, at + nodes.length))) {
				found = nodes
				break
			}
		}
		// Nothing from here reads alone (a list row indented under the row before): join the unit before, then the one before that.
		for (let back = 1; !found && back <= 3 && units.length >= back; back++) {
			const from = starts[starts.length - back]
			for (j = i; j < parts.length; j++) {
				const nodes = blocksOf(body.slice(parts[from.part].start, parts[j].end), schema, options)
				if (same(nodes, all.slice(from.at, from.at + nodes.length))) {
					found = nodes
					break
				}
			}
			if (found) {
				units.splice(units.length - back, back)
				starts.splice(starts.length - back, back)
				i = from.part
				at = from.at
			}
		}
		if (!found) {
			// Nothing lines up (a footnote the writer moves to the end, a link reference used before
			// it's defined): the rest is one unit, written as it was until any of its blocks change.
			const last = parts.length - 1
			units.push({ text: body.slice(parts[i].start, parts[last].end), after: afterOf(last), nodes: all.slice(at) })
			at = all.length
			break
		}
		units.push({ text: body.slice(parts[i].start, parts[j].end), after: afterOf(j), nodes: found })
		starts.push({ part: i, at })
		at += found.length
		i = j + 1
	}
	// Text that reads into no block of its own (a closing `</details>`, a link reference) goes with the unit
	// before it, so it's kept, and written as it was, with that unit.
	for (let i = units.length - 1; i > 0; i--)
		if (!units[i].nodes.length) {
			const was = units[i - 1]
			units.splice(i - 1, 2, { text: was.text + was.after + units[i].text, after: units[i].after, nodes: was.nodes })
		}
	// An empty body reads as one empty paragraph: no unit holds it.
	return { bom, eol, frontMatter, lead, units, doc, raw, lineBreaks }
}

function blocksOf(text: string, schema: Schema, options: { lineBreaks: LineBreaks }): Node[] {
	const out: Node[] = []
	const d = fromMarkdown(text, schema, options)
	d.forEach((n) => out.push(n))
	// fromMarkdown gives an empty paragraph for nothing.
	if (!text.trim() && out.length === 1 && out[0].content.size === 0) return []
	return out
}

/**
 * The source a page shows as it is written, line for line (HTML, `$$` math: the kit's `verbatim`), or
 * null for any other block. Once it's edited the kit may no longer read it as one of those, and would
 * escape it (`\$$\`); what's written here is what the page shows.
 */
function sourceOf(n: Node): string | null {
	if (!isLine(n)) return null
	let text = ''
	let broken = false
	let plain = true
	n.forEach((c) => {
		if (c.isText && !c.marks.length) text += c.text
		else if (c.type.name === 'hard_break' && c.attrs.lineEnd === '') ((text += '\n'), (broken = true))
		else plain = false
	})
	return broken && plain ? text : null
}

/** The kit's Markdown for some blocks, with no new line at the end. */
function kitWritten(nodes: Node[], schema: Schema): string {
	const out: string[] = []
	let run: Node[] = []
	const flush = () => {
		if (run.length) out.push(writeMarkdown(schema.topNodeType.create(null, run)).replace(/\n$/, ''))
		run = []
	}
	for (const n of nodes) {
		const source = sourceOf(n)
		if (source === null) run.push(n)
		else (flush(), out.push(source))
	}
	flush()
	return out.join('\n\n')
}

/** A top-level paragraph (not one nested under a list row): what a line of text reads into with `lineBreaks: 'paragraph'`. */
const isLine = (n: Node | undefined) => !!n && n.type.name === 'paragraph' && !n.attrs.depth

/**
 * Some blocks' Markdown, with no new line at the end. With `lineBreaks: 'paragraph'`, one line break
 * between two paragraphs, as Obsidian writes them (an empty paragraph between them is the blank line).
 */
function written(nodes: Node[], schema: Schema, lineBreaks: LineBreaks): string {
	if (lineBreaks !== 'paragraph') return kitWritten(nodes, schema)
	// Runs cut where one paragraph follows another; each run is the kit's, and the runs are joined by one line break.
	const runs: Node[][] = []
	nodes.forEach((n, i) => (i && isLine(nodes[i - 1]) && isLine(n) ? runs.push([n]) : (runs[runs.length - 1] ?? runs[runs.push([]) - 1]).push(n)))
	const texts = runs.map((run) => tight(kitWritten(run, schema), schema))
	while (texts.length && !texts[0]) texts.shift()
	while (texts.length && !texts[texts.length - 1]) texts.pop()
	return texts.join('\n')
}

const QUOTED = /^\s*>/
const ROW = /^\s*(?:[-*+]|\d+[.)])(?:\s|$)|^\s+\S/
/** Two lines in the same quote, or list rows (or a row and what's indented under it). */
const inside = (above: string, below: string) => (QUOTED.test(above) && QUOTED.test(below)) || (ROW.test(above) && ROW.test(below))

/**
 * The kit's Markdown for `nodes` without the blank lines it puts between blocks in a quote (`>`) or
 * between list rows, where the blocks read the same without them: an Obsidian note has none there.
 */
function tight(text: string, schema: Schema): string {
	const lines = text.split('\n')
	if (lines.length < 3 || lines.length > 400) return text
	const keysOf = (t: string) =>
		blocksOf(t, schema, { lineBreaks: 'paragraph' })
			.map((n) => keyOf(n, schema))
			.join('\n\n')
	const want = keysOf(text)
	const reads = (t: string) => keysOf(t) === want
	let fence = false
	for (let i = lines.length - 2; i > 0; i--) {
		if (/^\s*(>\s*)*(`{3,}|~{3,})/.test(lines[i])) fence = !fence
		if (fence || !/^\s*(>\s*)*$/.test(lines[i]) || !inside(lines[i - 1], lines[i + 1])) continue
		const without = [...lines.slice(0, i), ...lines.slice(i + 1)]
		if (reads(without.join('\n'))) lines.splice(i, 1)
	}
	return lines.join('\n')
}

const keys = new WeakMap<Node, string>()
/** A block's Markdown on its own: what it says, whatever attributes the editor gave it. */
function keyOf(n: Node, schema: Schema): string {
	let k = keys.get(n)
	if (k === undefined) keys.set(n, (k = kitWritten([n], schema)))
	return k
}

/** True when the page is empty (one empty paragraph). */
const emptyDoc = (doc: Node) => doc.childCount === 0 || (doc.childCount === 1 && doc.firstChild!.isTextblock && doc.firstChild!.content.size === 0)

/** The file's new text for an edited page: unchanged units keep their source, the rest the kit's writer. */
export function writeNote(file: NoteFile, doc: Node): string {
	if (doc.eq(file.doc)) return file.raw
	const schema = doc.type.schema
	const now: Node[] = []
	doc.forEach((n) => now.push(n))
	/** The pieces of the body: a kept unit (its index), or blocks to write, with the units they took the place of when edited where they stood. */
	const pieces: ({ unit: number } | { nodes: Node[]; first?: number; last?: number })[] = []
	const add = (n: Node, replaced?: number) => {
		const last = pieces[pieces.length - 1]
		// Two paragraphs edited where they stand are an edit each, so what's between them stays as it was.
		const apart = last && 'nodes' in last && replaced !== undefined && last.last === replaced - 1 && isLine(n) && isLine(last.nodes.at(-1))
		if (last && 'nodes' in last && !apart) {
			last.nodes.push(n)
			if (replaced !== undefined) ((last.first ??= replaced), (last.last = replaced))
		} else pieces.push({ nodes: [n], first: replaced, last: replaced })
	}
	// Blocks are compared by their Markdown, so attributes the editor adds (block ids) don't count as edits.
	const nowKey = now.map((n) => keyOf(n, schema))
	const matchAt = (unit: number, node: number) => {
		const un = file.units[unit]
		if (!un || !un.nodes.length || node + un.nodes.length > now.length) return false
		return un.nodes.every((n, i) => keyOf(n, schema) === nowKey[node + i])
	}
	/** The units from `u` to `to` are gone from the page: next to an edited one they're part of its edit (two rows joined into one). */
	const drop = (to: number) => {
		const last = pieces[pieces.length - 1]
		if (last && 'nodes' in last && last.last === u - 1) last.last = to - 1
		u = to
	}
	let u = 0
	let k = 0
	while (k < now.length) {
		if (matchAt(u, k)) {
			pieces.push({ unit: u })
			k += file.units[u].nodes.length
			u++
			continue
		}
		// Units deleted here (the next block is a later unit's), or blocks added here (this unit comes later).
		let skipUnits = -1
		for (let v = u + 1; v < file.units.length; v++)
			if (matchAt(v, k)) {
				skipUnits = v - u
				break
			}
		let skipNodes = -1
		if (u < file.units.length)
			for (let m = k + 1; m < now.length; m++)
				if (matchAt(u, m)) {
					skipNodes = m - k
					break
				}
		if (skipUnits > 0 && (skipNodes < 0 || skipUnits <= skipNodes)) drop(u + skipUnits)
		else if (skipNodes > 0) for (const n of now.slice(k, (k += skipNodes))) add(n)
		else {
			// This unit was edited: its blocks are written new.
			add(now[k++], u < file.units.length ? u : undefined)
			if (u < file.units.length) u++
		}
	}
	if (u < file.units.length) drop(file.units.length)
	const mode = file.lineBreaks
	/** The units a piece stands for, first and last: a kept unit's own, an edited one's. */
	const firstOf = (p: (typeof pieces)[number]) => ('unit' in p ? p.unit : p.first)
	const lastOf = (p: (typeof pieces)[number]) => ('unit' in p ? p.unit : p.last)
	const lastNode = (p: (typeof pieces)[number]) => ('unit' in p ? file.units[p.unit].nodes.at(-1) : p.nodes.at(-1))
	const firstNode = (p: (typeof pieces)[number]) => ('unit' in p ? file.units[p.unit].nodes[0] : p.nodes[0])
	let body = ''
	let prev: (typeof pieces)[number] | undefined
	for (const p of pieces) {
		const text = 'unit' in p ? file.units[p.unit].text : p.first !== undefined && p.last !== undefined ? patched(file, p.first, p.last, p.nodes, schema) : written(p.nodes, schema, mode)
		if (!text) continue
		if (prev) {
			// Two pieces that stood together in the file keep what was between them; new neighbors get a
			// blank line, or one line break between two paragraphs with `lineBreaks: 'paragraph'`.
			const was = lastOf(prev)
			const next = firstOf(p)
			body += was !== undefined && next === was + 1 ? file.units[was].after : mode === 'paragraph' && isLine(lastNode(prev)) && isLine(firstNode(p)) ? '\n' : '\n\n'
		}
		body += text
		prev = p
	}
	const last = pieces[pieces.length - 1]
	const lastUnit = last && lastOf(last)
	if (emptyDoc(doc)) body = ''
	else if (lastUnit !== undefined && lastUnit === file.units.length - 1) body += file.units[lastUnit].after
	else body += '\n'
	let text = file.frontMatter + (body ? file.lead : '') + body
	if (file.eol === '\r\n') text = text.replace(/\n/g, '\r\n')
	return (file.bom ? '\uFEFF' : '') + text
}

/**
 * The new text for units `first`..`last` of `file`, edited into `nodes`: the units' own text with only
 * the part that changed written new, so what wasn't touched keeps its spelling (`*` bullets, `[/]`
 * task marks, `2.` numbers, a table's spacing, line breaks) even where the kit would write it
 * differently. The change is found between the kit's Markdown for the old blocks and for the new
 * ones, and laid onto the source where the two line up. The result must read back into the same
 * blocks as the kit's own; if no splice does, the kit's Markdown is used.
 */
function patched(file: NoteFile, first: number, last: number, nodes: Node[], schema: Schema): string {
	const mode = file.lineBreaks
	const units = file.units.slice(first, last + 1)
	const fresh = written(nodes, schema, mode)
	let src = ''
	units.forEach((u, i) => (src += u.text + (i < units.length - 1 ? u.after : '')))
	const old = written(units.flatMap((u) => u.nodes), schema, mode)
	if (old === src) return fresh
	// The change, between the kit's old Markdown and its new.
	let pre = 0
	while (pre < old.length && pre < fresh.length && old[pre] === fresh[pre]) pre++
	let suf = 0
	while (suf < old.length - pre && suf < fresh.length - pre && old[old.length - 1 - suf] === fresh[fresh.length - 1 - suf]) suf++
	// The standard: what the kit's own Markdown reads back as (Markdown can't keep everything a page holds, a trailing space say).
	const keysOf = (text: string) =>
		blocksOf(text, schema, { lineBreaks: mode })
			.map((n) => keyOf(n, schema))
			.join('\n\n')
	const want = keysOf(fresh)
	const reads = (text: string) => keysOf(text) === want
	const byLine = byLines(old, fresh, src, reads)
	if (byLine !== null) return byLine
	const aligned = [align(old, src), alignFromEnd(old, src)]
	// The change as small as it is, then widened a word at a time on each side: a word the kit writes
	// another way (`_em_Q` can't be written with `_`) is written the kit's way, and only that word.
	for (let widen = 0; widen < 4; widen++) {
		const mid = fresh.slice(pre, fresh.length - suf)
		// Lined up from the start, then from the end: a mark written another way (`_em_`, `*em*`) can line up either way.
		for (const at of aligned) {
			if (!at) continue
			const got = splices(old, src, at, pre, old.length - suf, mid).find(reads)
			if (got !== undefined) return got
		}
		if (pre === 0 && suf === 0) break
		while (pre > 0 && !/\s/.test(old[pre - 1])) pre--
		if (widen && pre > 0) pre--
		while (suf > 0 && !/\s/.test(old[old.length - suf])) suf--
		if (widen && suf > 0) suf--
	}
	return fresh
}

/**
 * When the kit's old Markdown and the source have the same lines (a list, a table, a quote), the
 * kit's old and new lines are lined up and only the lines the edit changed are written:
 *
 * - a line the kit writes the same (or only spaced differently: a table's padding, its delimiter
 *   row's dashes) keeps the source's;
 * - a changed line is spliced into its source line;
 * - lines added (Enter in a list item) are the kit's, indented as the source indents (tabs, say).
 *
 * Null when the lines don't match up or the result doesn't read right.
 */
function byLines(old: string, fresh: string, src: string, reads: (text: string) => boolean): string | null {
	const o = old.split('\n')
	const f = fresh.split('\n')
	const s = src.split('\n')
	if (o.length < 2 || o.length !== s.length) return null
	// Spacing, and a table's delimiter row growing with its column, don't count as a change.
	const squash = (t: string) => t.replace(/\s+/g, '').replace(/-+/g, '-')
	const same = (a: string, b: string) => a === b || squash(a) === squash(b)
	// How the source indents what the kit indents with spaces, learned from the lines they share.
	const indent = new Map<string, string>()
	o.forEach((line, i) => {
		const k = /^\s*/.exec(line)![0]
		if (k && !indent.has(k)) indent.set(k, /^\s*/.exec(s[i])![0])
	})
	const reindent = (line: string) => {
		const k = /^\s*/.exec(line)![0]
		return k && indent.has(k) ? indent.get(k)! + line.slice(k.length) : line
	}
	// The kit's old and new lines, lined up (longest common run, spacing aside).
	const L: number[][] = Array.from({ length: o.length + 1 }, () => new Array<number>(f.length + 1).fill(0))
	for (let i = o.length - 1; i >= 0; i--) for (let j = f.length - 1; j >= 0; j--) L[i][j] = same(o[i], f[j]) ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1])
	const out: string[] = []
	let i = 0
	let j = 0
	const spliceLine = (k: number, line: string) => {
		let pre = 0
		while (pre < o[k].length && pre < line.length && o[k][pre] === line[pre]) pre++
		let suf = 0
		while (suf < o[k].length - pre && suf < line.length - pre && o[k][o[k].length - 1 - suf] === line[line.length - 1 - suf]) suf++
		const at = align(o[k], s[k])
		return at ? splices(o[k], s[k], at, pre, o[k].length - suf, line.slice(pre, line.length - suf))[0] : reindent(line)
	}
	while (i < o.length || j < f.length) {
		if (i < o.length && j < f.length && same(o[i], f[j])) {
			out.push(o[i] === f[j] ? s[i] : s[i])
			i++
			j++
			continue
		}
		// A run of changed lines: old o[i..a), new f[j..b).
		let a = i
		let b = j
		while ((a < o.length || b < f.length) && !(a < o.length && b < f.length && same(o[a], f[b]) && L[a][b] === L[a + 1][b + 1] + 1)) {
			if (b < f.length && (a >= o.length || L[a][b + 1] >= L[a + 1][b])) b++
			else a++
		}
		// The first new line takes the place of the first old one (an edit in it, Enter in it); the rest are new.
		for (let k = j; k < b; k++) out.push(k === j && a > i ? spliceLine(i, f[k]) : reindent(f[k]))
		i = a
		j = b
	}
	const text = out.join('\n')
	return text !== src && reads(text) ? text : null
}

/** The ways to lay `mid` over the source where `old[pre..oldEnd)` lines up with it (`at`), best first. */
function splices(old: string, src: string, at: Int32Array, pre: number, oldEnd: number, mid: string): string[] {
	// The source around the change: up to the last character that lines up before it, from the first after it.
	let start = 0
	for (let i = pre - 1; i >= 0; i--)
		if (at[i] >= 0) {
			start = at[i] + 1
			break
		}
	let end = src.length
	for (let i = oldEnd; i < old.length; i++)
		if (at[i] >= 0) {
			end = at[i]
			break
		}
	// Within it, the source of the old text that changed, if any lines up, and what's on either side.
	let inFirst = -1
	let inLast = -1
	for (let i = pre; i < oldEnd; i++)
		if (at[i] >= 0) {
			if (inFirst < 0) inFirst = at[i]
			inLast = at[i]
		}
	const left = inFirst >= 0 ? src.slice(start, inFirst) : src.slice(start, end)
	const right = inFirst >= 0 ? src.slice(inLast + 1, end) : ''
	const head = src.slice(0, start)
	const tail = src.slice(end)
	const around = src.slice(start, end)
	// Text the source has and the kit doesn't (trailing spaces, a dropped mark) is kept when the result still reads right.
	const tries = inFirst >= 0 ? [head + left + mid + right + tail, head + mid + right + tail, head + left + mid + tail, head + mid + tail] : [head + mid + left + tail, head + left + mid + tail, head + mid + tail]
	// The source's own spacing around what changed (a table cell's), kept.
	if (inFirst >= 0 && mid.trim()) {
		const was = src.slice(inFirst, inLast + 1)
		tries.unshift(head + left + /^\s*/.exec(was)![0] + mid.trim() + /\s*$/.exec(was)![0] + right + tail)
	}
	// Only spacing changed in the kit's old text (a table's padding): add to the source's spacing rather than replace it.
	if (!old.slice(pre, oldEnd).trim()) tries.unshift(head + mid + around + tail, head + around + mid + tail)
	return tries
}

/** As `align`, but lined up from the end. */
function alignFromEnd(a: string, b: string): Int32Array | null {
	const rev = align([...a].reverse().join(''), [...b].reverse().join(''))
	if (!rev) return null
	const out = new Int32Array(a.length).fill(-1)
	for (let i = 0; i < a.length; i++) {
		const j = rev[a.length - 1 - i]
		out[i] = j < 0 ? -1 : b.length - 1 - j
	}
	return out
}

/**
 * For each character of `a`, the index of the same character in `b` on a longest common
 * subsequence, or -1. Null when the two are too far apart to line up cheaply.
 */
function align(a: string, b: string): Int32Array | null {
	const out = new Int32Array(a.length).fill(-1)
	let pre = 0
	while (pre < a.length && pre < b.length && a[pre] === b[pre]) out[pre] = pre++
	let suf = 0
	while (suf < a.length - pre && suf < b.length - pre && a[a.length - 1 - suf] === b[b.length - 1 - suf]) {
		out[a.length - 1 - suf] = b.length - 1 - suf
		suf++
	}
	const n = a.length - pre - suf
	const m = b.length - pre - suf
	if (n === 0 || m === 0) return out
	if (n * m > 4_000_000) return null
	// Lengths of the longest common subsequence of the suffixes, row by row.
	const w = m + 1
	const L = new Uint16Array((n + 1) * w)
	for (let i = n - 1; i >= 0; i--)
		for (let j = m - 1; j >= 0; j--)
			L[i * w + j] = a[pre + i] === b[pre + j] ? L[(i + 1) * w + j + 1] + 1 : Math.max(L[(i + 1) * w + j], L[i * w + j + 1])
	let i = 0
	let j = 0
	while (i < n && j < m) {
		if (a[pre + i] === b[pre + j]) {
			out[pre + i] = pre + j
			i++
			j++
		} else if (L[(i + 1) * w + j] >= L[i * w + j + 1]) i++
		else j++
	}
	return out
}

/** The page of a new, empty note. */
export function emptyNote(schema: Schema): NoteFile {
	return readNote('', schema)
}

/** The front matter's YAML, without its `---` lines; '' when there is none. */
export function frontMatterYaml(file: NoteFile): string {
	return file.frontMatter.replace(/^---[ \t]*\n/, '').replace(/\n(?:---|\.\.\.)[ \t]*\n?$/, '')
}
