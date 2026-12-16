/**
 * A note's tags, read from its text the way Obsidian and Bear write them: `tags:` in the front
 * matter (a YAML list, a [flow, list] or a comma string) and `#tag` in the body, outside code.
 * Nested tags keep their slash ("travel/2026"). Tags compare case-insensitively.
 */
/** A note's front matter: the YAML between its opening `---` lines. */
export const FRONT = /^﻿?---[ \t]*\r?\n([\s\S]*?)\r?\n(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/
const INLINE = /(?:^|[\s(])#([\p{L}\p{N}_\-/]*[\p{L}_\-/][\p{L}\p{N}_\-/]*)/gu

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

/** The body with code blocks, inline code, links' URLs and HTML blanked (the same length, so
 * positions still match the text), so "#" in them isn't a tag. */
function prose(body: string): string {
	const blank = (m: string) => m.replace(/[^\n]/g, ' ')
	return body
		.replace(/^(```|~~~)[\s\S]*?^\1[^\n]*$/gm, blank)
		.replace(/`[^`\n]*`/g, blank)
		.replace(/\]\([^)]*\)/g, (m) => `]${blank(m.slice(1))}`)
		.replace(/<[^>]+>/g, blank)
}

/** Where each `#tag` is in a piece of prose: the `#`'s offset, the end, and the tag without its `#`. */
export function tagSpans(text: string): { from: number; to: number; tag: string }[] {
	const out: { from: number; to: number; tag: string }[] = []
	for (const m of text.matchAll(INLINE)) {
		const tag = m[1].replace(/\/+$/, '')
		if (!tag || /^\d+$/.test(tag)) continue
		const from = m.index! + m[0].indexOf('#')
		out.push({ from, to: from + 1 + tag.length, tag })
	}
	return out
}

/** The `#tags` in a note's body (not its front matter). */
export function bodyTags(text: string): string[] {
	const fm = FRONT.exec(text)
	const body = fm ? text.slice(fm[0].length) : text
	return tagSpans(prose(body)).map((s) => s.tag)
}

/** The tags in a note's front matter (`tags:`), not its body. */
export function headerTags(text: string): string[] {
	const fm = FRONT.exec(text.replace(/^\uFEFF/, ''))
	return fm ? frontTags(fm[1]) : []
}

/** The body with each `#tag` not in `keep` (compared case-insensitively) taken out, with a space beside it. */
function withoutBodyTags(body: string, keep: Set<string>): string {
	const gone = tagSpans(prose(body)).filter((s) => !keep.has(s.tag.toLowerCase()))
	let out = body
	for (const s of gone.reverse()) {
		let from = s.from
		let to = s.to
		if (out[to] === ' ' || out[to] === '\t') to++
		else if (from > 0 && (out[from - 1] === ' ' || out[from - 1] === '\t')) from--
		out = out.slice(0, from) + out.slice(to)
	}
	return out
}

/**
 * The note's text with its tags set to `tags`: the front matter's `tags:` is rewritten (made, or
 * dropped when it's left empty), as Obsidian writes it. A `#tag` in the body stays where it is, so
 * it isn't repeated in the front matter; taking it off the list takes it out of the body too.
 */
export function withTags(text: string, tags: string[]): string {
	const bom = text.startsWith('\uFEFF') ? '\uFEFF' : ''
	let raw = text.slice(bom.length)
	const keep = new Set(tags.map((t) => t.trim().replace(/^#/, '').toLowerCase()))
	const fm0 = FRONT.exec(raw)
	const head = fm0 ? fm0[0] : ''
	const stripped = withoutBodyTags(raw.slice(head.length), keep)
	raw = head + stripped
	const eol = raw.includes('\r\n') ? '\r\n' : '\n'
	const inline = new Set(bodyTags(raw).map((t) => t.toLowerCase()))
	const seen = new Set<string>()
	const front = tags
		.map((t) => t.trim().replace(/^#/, ''))
		.filter((t) => t && !inline.has(t.toLowerCase()) && !seen.has(t.toLowerCase()) && seen.add(t.toLowerCase()))
	const line = front.length ? `tags: [${front.join(', ')}]` : null
	const fm = FRONT.exec(raw)
	if (!fm) return line ? `${bom}---${eol}${line}${eol}---${eol}${raw}` : bom + raw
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
	const fm = FRONT.exec(text)
	const found = fm ? frontTags(fm[1]) : []
	const body = fm ? text.slice(fm[0].length) : text
	for (const m of prose(body).matchAll(INLINE)) found.push(m[1].replace(/\/+$/, ''))
	const seen = new Map<string, string>()
	for (const t of found) if (t && !/^\d+$/.test(t) && !seen.has(t.toLowerCase())) seen.set(t.toLowerCase(), t)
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
