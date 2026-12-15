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
 * written by the kit's writer. With no edit at all the result is the file's own bytes.
 */
import type { Node, Schema } from 'prosemirror-model'
import { fromMarkdown, writeMarkdown } from '@parasolui/editor/markdown'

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
}

const FRONT_MATTER = /^(?:---[ \t]*\n[\s\S]*?\n(?:---|\.\.\.)|\+\+\+[ \t]*\n[\s\S]*?\n\+\+\+)[ \t]*(?:\n|$)/

/** The fenced code block a line opens, if any: its fence (``` or ~~~, with its length). */
const fenceOf = (line: string) => /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1] ?? null

/** The body cut at blank lines (never inside a fenced code block or a `$$` math block), as offsets: each chunk runs from the start of its first line to the end of its last. */
function chunks(body: string): { start: number; end: number }[] {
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
			if (open < 0) open = pos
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

const same = (a: readonly Node[], b: readonly Node[]) => a.length === b.length && a.every((n, i) => n.eq(b[i]))

/** Reads a note's file. */
export function readNote(raw: string, schema: Schema): NoteFile {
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

	const doc = fromMarkdown(body, schema)
	const all: Node[] = []
	doc.forEach((n) => all.push(n))

	// Group the chunks into units whose blocks, read alone, are the whole body's blocks in order.
	const parts = chunks(body)
	const units: Unit[] = []
	const afterOf = (j: number) => body.slice(parts[j].end, j + 1 < parts.length ? parts[j + 1].start : body.length)
	let at = 0
	for (let i = 0; i < parts.length; ) {
		let j = i
		let found: Node[] | null = null
		for (; j < parts.length; j++) {
			const nodes = blocksOf(body.slice(parts[i].start, parts[j].end), schema)
			if (same(nodes, all.slice(at, at + nodes.length))) {
				found = nodes
				break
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
		at += found.length
		i = j + 1
	}
	// An empty body reads as one empty paragraph: no unit holds it.
	return { bom, eol, frontMatter, lead, units, doc, raw }
}

function blocksOf(text: string, schema: Schema): Node[] {
	const out: Node[] = []
	const d = fromMarkdown(text, schema)
	d.forEach((n) => out.push(n))
	// fromMarkdown gives an empty paragraph for nothing.
	if (!text.trim() && out.length === 1 && out[0].content.size === 0) return []
	return out
}

/** The kit's Markdown for some blocks, with no new line at the end. */
function written(nodes: Node[], schema: Schema): string {
	if (!nodes.length) return ''
	return writeMarkdown(schema.topNodeType.create(null, nodes)).replace(/\n$/, '')
}

const keys = new WeakMap<Node, string>()
/** A block's Markdown on its own: what it says, whatever attributes the editor gave it. */
function keyOf(n: Node, schema: Schema): string {
	let k = keys.get(n)
	if (k === undefined) keys.set(n, (k = written([n], schema)))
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
	/** The pieces of the body: a kept unit (its index) or blocks to write. */
	const pieces: ({ unit: number } | { nodes: Node[] })[] = []
	const add = (n: Node) => {
		const last = pieces[pieces.length - 1]
		if (last && 'nodes' in last) last.nodes.push(n)
		else pieces.push({ nodes: [n] })
	}
	// Blocks are compared by their Markdown, so attributes the editor adds (block ids) don't count as edits.
	const nowKey = now.map((n) => keyOf(n, schema))
	const matchAt = (unit: number, node: number) => {
		const un = file.units[unit]
		if (!un || !un.nodes.length || node + un.nodes.length > now.length) return false
		return un.nodes.every((n, i) => keyOf(n, schema) === nowKey[node + i])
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
		if (skipUnits > 0 && (skipNodes < 0 || skipUnits <= skipNodes)) u += skipUnits
		else if (skipNodes > 0) for (const n of now.slice(k, (k += skipNodes))) add(n)
		else {
			// This unit was edited: its blocks are written new.
			add(now[k++])
			if (u < file.units.length) u++
		}
	}
	let body = ''
	pieces.forEach((p, i) => {
		const prev = pieces[i - 1]
		if (!('unit' in p) && !written(p.nodes, schema)) return
		if (prev) body += 'unit' in prev && 'unit' in p && p.unit === prev.unit + 1 ? file.units[prev.unit].after : '\n\n'
		body += 'unit' in p ? file.units[p.unit].text : written(p.nodes, schema)
	})
	const last = pieces[pieces.length - 1]
	if (emptyDoc(doc)) body = ''
	else if (last && 'unit' in last && last.unit === file.units.length - 1) body += file.units[last.unit].after
	else body += '\n'
	let text = file.frontMatter + (body ? file.lead : '') + body
	if (file.eol === '\r\n') text = text.replace(/\n/g, '\r\n')
	return (file.bom ? '\uFEFF' : '') + text
}

/** The page of a new, empty note. */
export function emptyNote(schema: Schema): NoteFile {
	return readNote('', schema)
}

/** The front matter's YAML, without its `---` lines; '' when there is none. */
export function frontMatterYaml(file: NoteFile): string {
	return file.frontMatter.replace(/^---[ \t]*\n/, '').replace(/\n(?:---|\.\.\.)[ \t]*\n?$/, '')
}
