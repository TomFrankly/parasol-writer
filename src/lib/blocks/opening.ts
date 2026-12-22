/**
 * A note's opening: its first few blocks, cut short, with its first picture. It's kept beside the
 * note's text, so a list, a card or Home shows how a note starts without reading the whole of it.
 */
type J = { type?: string; attrs?: Record<string, unknown>; text?: string; content?: J[]; [key: string]: unknown }

const BLOCKS = 8
const CHARS = 600
/** A value longer than this (a picture kept inside the note) is left out, and the opening says so (`isCut`). */
const LONG = 4000

/** The opening of an editor document, or null for none. `whole` keeps its pictures' own bytes. */
export function openingOf(doc: unknown, whole = false): unknown {
	const top = (doc as J | null)?.content
	if (!Array.isArray(top)) return null
	let left = CHARS
	let cut = false
	const copy = (n: J): J => {
		const out: J = { ...n }
		if (typeof n.text === 'string') {
			out.text = n.text.slice(0, Math.max(1, left))
			left -= out.text.length
		}
		if (n.attrs && !whole) {
			out.attrs = Object.fromEntries(Object.entries(n.attrs).map(([k, v]) => (typeof v === 'string' && v.length > LONG ? ((cut = true), [k, '']) : [k, v])))
		}
		if (n.content) {
			out.content = []
			for (const c of n.content) {
				if (left <= 0 && out.content.length) break
				out.content.push(copy(c))
			}
		}
		return out
	}
	const content: J[] = []
	for (const block of top) {
		if (content.length >= BLOCKS || left <= 0) break
		content.push(copy(block))
	}
	const picture = (n: J): J | null => {
		if (n.type === 'image' && n.attrs?.src) return n
		for (const c of n.content ?? []) {
			const hit = picture(c)
			if (hit) return hit
		}
		return null
	}
	// Its first picture, for a card's cover, when that comes later in the note.
	if (!top.slice(0, content.length).some(picture)) {
		const later = picture({ content: top.slice(content.length) })
		if (later) content.push(copy(later))
	}
	return { type: 'doc', ...((cut as boolean) ? { attrs: { cut: true } } : {}), content }
}

/** Whether an opening left a picture's bytes out. */
export const isCut = (opening: unknown): boolean => !!(opening as J | null)?.attrs?.cut
