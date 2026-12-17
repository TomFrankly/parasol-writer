/**
 * A note's tags: `tags:` in its front matter (a YAML list, a [flow, list] or a comma string), as
 * Obsidian writes them, set in Note Info as a multi-select property, like Notion's. A `#word` in the
 * text is just text, not a tag. Nested tags keep their slash ("travel/2026"). Tags compare
 * case-insensitively.
 */
/** A note's front matter: the YAML between its opening `---` lines. */
export const FRONT = /^﻿?---[ \t]*\r?\n([\s\S]*?)\r?\n(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/

/** Hugo's TOML front matter, between `+++` lines. */
const FRONT_TOML = /^\uFEFF?\+\+\+[ \t]*\r?\n([\s\S]*?)\r?\n\+\+\+[ \t]*(?:\r?\n|$)/
/** The front matter's tags key: `tags:`, else `tag:` (as Obsidian reads them). */
const KEY = /^(tags|tag)[ \t]*:/i

/** Tags the front matter can't be edited around safely: left as it is, and the change refused. */
export class TagsNotEditable extends Error {}

type Found = { at: number; end: number; values: string[] }

const clean = (s: string) => s.replace(/\s+#.*$/, '').trim().replace(/^['"]|['"]$/g, '').replace(/^#/, '').trim()

/** Where the tags are in the YAML's lines (the key's line, and its list's lines), and what they are. Null: none. */
function findTags(lines: string[]): Found | null {
	let at = lines.findIndex((l) => /^tags[ \t]*:/i.test(l))
	if (at < 0) at = lines.findIndex((l) => /^tag[ \t]*:/i.test(l))
	if (at < 0) return null
	const rest = lines[at].replace(KEY, '').trim()
	// The value's own lines: indented ones, list items and comments under the key.
	let end = at + 1
	while (end < lines.length && /^(\s|-(\s|$)|#)/.test(lines[end])) end++
	while (end > at + 1 && /^\s*(#.*)?$/.test(lines[end - 1])) end--
	const more = lines.slice(at + 1, end)
	if (rest.startsWith('[')) {
		const flow = [rest, ...more].join(' ')
		if (!/\]\s*(#.*)?$/.test(flow) || flow.indexOf(']') !== flow.lastIndexOf(']')) throw new TagsNotEditable()
		return { at, end, values: flow.replace(/\s*#[^\]]*$/, '').replace(/^\[|\]\s*$/g, '').split(',').map(clean).filter(Boolean) }
	}
	if (rest && !rest.startsWith('#')) {
		if (more.length || /^[{|>&*!]/.test(rest)) throw new TagsNotEditable()
		return { at, end, values: rest.split(/[,\s]+/).map(clean).filter(Boolean) }
	}
	const values: string[] = []
	for (const l of more) {
		if (/^\s*(#.*)?$/.test(l)) continue
		const m = /^\s*-\s+(.*)$/.exec(l)
		if (!m) throw new TagsNotEditable()
		values.push(clean(m[1]))
	}
	return { at, end, values: values.filter(Boolean) }
}

function frontTags(yaml: string): string[] {
	try {
		return findTags(yaml.split(/\r?\n/))?.values ?? []
	} catch {
		return []
	}
}

/** A tag as YAML or TOML writes it: in quotes when it has a character that means something there. */
const quoted = (t: string, toml = false) => (toml || /[:,[\]{}#&*!|>'"%@`]|^[-?\s]|\s$/.test(t) ? JSON.stringify(t) : t)

/**
 * The note's text with its tags set to `tags`: the front matter's `tags:` (or `tag:`) is rewritten
 * (made, or dropped when it's left empty), as Obsidian writes it; everything else in it is kept as
 * it was. Hugo's TOML front matter gets `tags = […]`. Throws TagsNotEditable, changing nothing, for
 * tags written in a way it can't rewrite safely.
 */
export function withTags(text: string, tags: string[]): string {
	const bom = text.startsWith('\uFEFF') ? '\uFEFF' : ''
	const raw = text.slice(bom.length)
	const eol = raw.includes('\r\n') ? '\r\n' : '\n'
	const seen = new Set<string>()
	const front = tags
		.map((t) => t.trim().replace(/^#/, ''))
		.filter((t) => t && !seen.has(t.toLowerCase()) && seen.add(t.toLowerCase()))
	const toml = FRONT_TOML.exec(raw)
	if (toml) {
		const lines = toml[1].split(/\r?\n/)
		const at = lines.findIndex((l) => /^tags\s*=/.test(l))
		if (at >= 0 && !/\]\s*(#.*)?$/.test(lines[at])) throw new TagsNotEditable()
		const line = front.length ? `tags = [${front.map((t) => quoted(t, true)).join(', ')}]` : null
		if (at >= 0) lines.splice(at, 1, ...(line ? [line] : []))
		else if (line) lines.push(line)
		return `${bom}+++${eol}${lines.join(eol)}${eol}+++${eol}${raw.slice(toml[0].length)}`
	}
	const fm = FRONT.exec(raw)
	const key = fm ? (findTags(fm[1].split(/\r?\n/))?.at ?? -1) : -1
	const lines = fm ? fm[1].split(/\r?\n/) : []
	const name = key >= 0 ? KEY.exec(lines[key])![1] : 'tags'
	const line = front.length ? `${name}: [${front.map((t) => quoted(t)).join(', ')}]` : null
	if (!fm) return line ? `${bom}---${eol}${line}${eol}---${eol}${raw}` : text
	const found = findTags(lines)
	if (found) lines.splice(found.at, found.end - found.at, ...(line ? [line] : []))
	else if (line) lines.push(line)
	const rest = raw.slice(fm[0].length)
	if (!lines.some((l) => l.trim())) return bom + rest
	const close = /\r?\n(---|\.\.\.)[ \t]*(\r?\n|$)/.exec(fm[0].slice(fm[0].indexOf(fm[1]) + fm[1].length))
	return `${bom}---${eol}${lines.join(eol)}${eol}${close?.[1] ?? '---'}${close?.[2] ?? eol}${rest}`
}

export function tagsOf(text: string): string[] {
	const raw = text.replace(/^\uFEFF/, '')
	const fm = FRONT.exec(raw)
	const toml = fm ? null : FRONT_TOML.exec(raw)
	const list = fm ? frontTags(fm[1]) : toml ? tomlTags(toml[1]) : []
	const seen = new Map<string, string>()
	for (const t of list) if (t && !seen.has(t.toLowerCase())) seen.set(t.toLowerCase(), t)
	return [...seen.values()]
}

function tomlTags(toml: string): string[] {
	const line = toml.split(/\r?\n/).find((l) => /^tags\s*=\s*\[.*\]/.test(l))
	return line ? line.replace(/^[^[]*\[|\][^\]]*$/g, '').split(',').map(clean).filter(Boolean) : []
}

/** The note's opening words for its list row: the body without front matter, headings' marks or Markdown punctuation. */
export function snippetOf(text: string, max = 160): string {
	let out = ''
	for (const line of plainLines(text)) {
		out = out ? `${out} ${line}` : line
		if (out.length >= max) break
	}
	return out.slice(0, max)
}

/** A note's text without its front matter and Markdown marks, a line per paragraph, empty lines and rules left out. */
export function plainLines(text: string): string[] {
	const fm = FRONT.exec(text)
	const body = fm ? text.slice(fm[0].length) : text
	const out: string[] = []
	for (const raw of body.split(/\r?\n/)) {
		const line = raw
			.replace(/^\s{0,3}(#{1,6}\s+|>\s?|[-*+]\s+(\[[ xX]\]\s+)?|\d+[.)]\s+)/, '')
			.replace(/!?\[\[([^\]|]*)(\|[^\]]*)?\]\]/g, '$1')
			// Pictures first, so a picture inside a link (`[![alt](src)](href)`) leaves its alt text.
			.replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
			.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
			.replace(/[*_~`]+/g, '')
			.replace(/<[^>]+>/g, '')
			.trim()
		if (!line || /^([-=*_]{3,}|```.*|~~~.*|\|?[\s:|-]+\|?)$/.test(line)) continue
		out.push(line)
	}
	return out
}
