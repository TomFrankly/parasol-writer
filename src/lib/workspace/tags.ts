/**
 * A note's tags, read from its text the way Obsidian and Bear write them: `tags:` in the front
 * matter (a YAML list, a [flow, list] or a comma string) and `#tag` in the body, outside code.
 * Nested tags keep their slash ("travel/2026"). Tags compare case-insensitively.
 */
const FRONT = /^﻿?---[ \t]*\r?\n([\s\S]*?)\r?\n(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/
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

/** The body with code blocks, inline code and links' URLs blanked, so "#" in them isn't a tag. */
function prose(body: string): string {
	return body
		.replace(/^(```|~~~)[\s\S]*?^\1[^\n]*$/gm, '')
		.replace(/`[^`\n]*`/g, '')
		.replace(/\]\([^)]*\)/g, ']')
		.replace(/<[^>]+>/g, '')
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
	const fm = FRONT.exec(text)
	const body = fm ? text.slice(fm[0].length) : text
	let out = ''
	for (const raw of body.split(/\r?\n/)) {
		const line = raw
			.replace(/^\s{0,3}(#{1,6}\s+|>\s?|[-*+]\s+(\[[ xX]\]\s+)?|\d+[.)]\s+)/, '')
			.replace(/!?\[\[([^\]|]*)(\|[^\]]*)?\]\]/g, '$1')
			.replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
			.replace(/[*_~`]+/g, '')
			.replace(/<[^>]+>/g, '')
			.trim()
		if (!line || /^([-=*_]{3,}|```.*|~~~.*)$/.test(line)) continue
		out = out ? `${out} ${line}` : line
		if (out.length >= max) break
	}
	return out.slice(0, max)
}
