/**
 * A note's tags: `tags:` in its front matter (a YAML list, a [flow, list] or a comma string), as
 * Obsidian writes them, set in Note Info as a multi-select property, like Notion's. A `#word` in the
 * text is just text, not a tag. Nested tags keep their slash ("travel/2026"). Tags compare
 * case-insensitively.
 */
/** A note's front matter: the YAML between its opening `---` lines. */
export const FRONT = /^﻿?---[ \t]*\r?\n([\s\S]*?)\r?\n(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/

function frontTags(yaml: string): string[] {
	const lines = yaml.split(/\r?\n/)
	const at = lines.findIndex((l) => /^(tags|tag|keywords):/i.test(l))
	if (at < 0) return []
	const rest = lines[at].replace(/^[^:]+:\s*/, '')
	const clean = (s: string) => s.trim().replace(/^['"]|['"]$/g, '').replace(/^#/, '')
	if (rest.startsWith('[')) return rest.replace(/^\[|\]\s*$/g, '').split(',').map(clean).filter(Boolean)
	if (rest.trim()) return rest.split(/[,\s]+/).map(clean).filter(Boolean)
	const out: string[] = []
	for (const l of lines.slice(at + 1)) {
		const m = /^\s*-\s+(.*)$/.exec(l)
		if (!m) break
		out.push(clean(m[1]))
	}
	return out.filter(Boolean)
}

/**
 * The note's text with its tags set to `tags`: the front matter's `tags:` is rewritten (made, or
 * dropped when it's left empty), as Obsidian writes it.
 */
export function withTags(text: string, tags: string[]): string {
	const bom = text.startsWith('\uFEFF') ? '\uFEFF' : ''
	const raw = text.slice(bom.length)
	const eol = raw.includes('\r\n') ? '\r\n' : '\n'
	const seen = new Set<string>()
	const front = tags
		.map((t) => t.trim().replace(/^#/, ''))
		.filter((t) => t && !seen.has(t.toLowerCase()) && seen.add(t.toLowerCase()))
	const line = front.length ? `tags: [${front.join(', ')}]` : null
	const fm = FRONT.exec(raw)
	if (!fm) return line ? `${bom}---${eol}${line}${eol}---${eol}${raw}` : text
	const lines = fm[1].split(/\r?\n/)
	const at = lines.findIndex((l) => /^(tags|tag|keywords):/i.test(l))
	if (at >= 0) {
		let end = at + 1
		if (!lines[at].replace(/^[^:]+:\s*/, '').trim()) while (end < lines.length && /^\s*-\s+/.test(lines[end])) end++
		lines.splice(at, end - at, ...(line ? [line] : []))
	} else if (line) lines.push(line)
	const rest = raw.slice(fm[0].length)
	if (!lines.some((l) => l.trim())) return bom + rest
	const close = /\r?\n(---|\.\.\.)[ \t]*(\r?\n|$)/.exec(fm[0].slice(fm[0].indexOf(fm[1]) + fm[1].length))
	return `${bom}---${eol}${lines.join(eol)}${eol}${close?.[1] ?? '---'}${close?.[2] ?? eol}${rest}`
}

export function tagsOf(text: string): string[] {
	const fm = FRONT.exec(text.replace(/^\uFEFF/, ''))
	const seen = new Map<string, string>()
	for (const t of fm ? frontTags(fm[1]) : []) if (t && !seen.has(t.toLowerCase())) seen.set(t.toLowerCase(), t)
	return [...seen.values()]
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
			.replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
			.replace(/[*_~`]+/g, '')
			.replace(/<[^>]+>/g, '')
			.trim()
		if (!line || /^([-=*_]{3,}|```.*|~~~.*|\|?[\s:|-]+\|?)$/.test(line)) continue
		out.push(line)
	}
	return out
}
