/**
 * Finding notes by what's in them: every word typed must be in the note's title, tags or text.
 * Title matches rank first, then tags, then the text; ties go to the latest edit. Runs on the
 * plain text the workspace keeps in memory, so a search is one pass over strings, no disk.
 */

export type Searchable = { id: string; title: string; tags: string[]; modified: number }

export type Found<N extends Searchable> = {
	note: N
	/** Where the first word was found. */
	where: 'title' | 'tags' | 'text'
	/** The line around the first match in the text (or the opening line), trimmed to about `around` characters. */
	excerpt: string
}

/** The words of a query, lower-cased; quotes keep a phrase together. */
export function queryWords(query: string): string[] {
	const out: string[] = []
	for (const m of query.toLowerCase().matchAll(/"([^"]+)"|(\S+)/g)) {
		const w = (m[1] ?? m[2] ?? '').trim()
		if (w) out.push(w)
	}
	return out
}

/** A stretch of `line` around `at`, cut at word edges, with … where it was cut. */
export function around(line: string, at: number, size = 160): string {
	if (line.length <= size) return line
	let from = Math.max(0, at - Math.floor(size / 3))
	let to = Math.min(line.length, from + size)
	from = Math.max(0, to - size)
	if (from > 0) from = line.indexOf(' ', from) + 1 || from
	if (to < line.length) to = line.lastIndexOf(' ', to) > from ? line.lastIndexOf(' ', to) : to
	return `${from > 0 ? '…' : ''}${line.slice(from, to)}${to < line.length ? '…' : ''}`
}

export function searchNotes<N extends Searchable>(notes: readonly N[], linesOf: (id: string) => string[], query: string, limit = 50): Found<N>[] {
	const words = queryWords(query)
	if (!words.length) return []
	const hits: { found: Found<N>; score: number; modified: number }[] = []
	for (const note of notes) {
		const title = note.title.toLowerCase()
		const tags = note.tags.join(' ').toLowerCase()
		const lines = linesOf(note.id)
		let text: string | null = null
		let score = 0
		let ok = true
		for (const w of words) {
			if (title.includes(w)) score += title.startsWith(w) ? 12 : 10
			else if (tags.includes(w)) score += 6
			else if ((text ??= lines.join('\n').toLowerCase()).includes(w)) score += 1
			else {
				ok = false
				break
			}
		}
		if (!ok) continue
		if (title === query.trim().toLowerCase()) score += 20
		const first = words[0]!
		const where = title.includes(first) ? 'title' : tags.includes(first) ? 'tags' : 'text'
		// The excerpt: the first line holding a typed word, else the opening line.
		let excerpt = around(lines[0] ?? '', 0)
		for (const line of lines) {
			const lower = line.toLowerCase()
			const w = words.find((x) => lower.includes(x))
			if (w) {
				excerpt = around(line, lower.indexOf(w))
				break
			}
		}
		hits.push({ found: { note, where, excerpt }, score, modified: note.modified })
	}
	hits.sort((a, b) => b.score - a.score || b.modified - a.modified)
	return hits.slice(0, limit).map((h) => h.found)
}
