/**
 * A phone's home screen: what it says and decides that needs no workspace (the date line, the
 * greeting, a capture's name, how long ago a note changed, a note's opening words, which folder
 * captures go to, and whether a visit starts on Home or on the note that was open).
 */

/** "Sunday, December 20". */
export const dayLine = (at: Date): string => at.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })

/** The greeting for the hour of the day. */
export const greeting = (at: Date): string => (at.getHours() < 5 ? 'Good evening' : at.getHours() < 12 ? 'Good morning' : at.getHours() < 18 ? 'Good afternoon' : 'Good evening')

const NAMES = { note: 'New Note', recording: 'Recording', photo: 'Photo', scan: 'Scan' } as const
export type CaptureKind = keyof typeof NAMES

/** A capture's name when none is typed: what it is and the day ("New Note, Dec 21"). */
export const captureTitle = (kind: CaptureKind, at: Date): string => `${NAMES[kind]}, ${at.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`

/** How long ago, as a list says it: "Just now", "5m ago", "2h ago", "Yesterday", "Dec 17", "Dec 17, 2025". */
export function ago(when: string | number | null | undefined, now: Date): string {
	const at = when == null ? NaN : new Date(when).getTime()
	if (!Number.isFinite(at)) return ''
	const minutes = Math.floor((now.getTime() - at) / 60000)
	if (minutes < 1) return 'Just now'
	if (minutes < 60) return `${minutes}m ago`
	const then = new Date(at)
	const days = Math.round((new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() - new Date(then.getFullYear(), then.getMonth(), then.getDate()).getTime()) / 86400000)
	if (days === 0) return `${Math.floor(minutes / 60)}h ago`
	if (days === 1) return 'Yesterday'
	return then.toLocaleDateString('en-US', { month: 'short', day: 'numeric', ...(then.getFullYear() !== now.getFullYear() && { year: 'numeric' }) })
}

type DocNode = { type?: string; text?: string; content?: DocNode[] }

/** Every block's text of a note's document, in order (a recording says "Recording", a picture "Image"). */
export function blockTexts(doc: unknown, most = Infinity): string[] {
	const out: string[] = []
	const text = (n: DocNode): string => (typeof n.text === 'string' ? n.text : (n.content ?? []).map(text).join(''))
	for (const block of (doc as DocNode | null)?.content ?? []) {
		if (out.length >= most) break
		const said = block.type === 'audio' ? 'Recording' : block.type === 'image' || block.type === 'picture' ? 'Image' : text(block).replace(/\s+/g, ' ').trim()
		if (said) out.push(said)
	}
	return out
}

/** A note's opening words: its first line of text, cut to `most` characters. */
export function firstLine(doc: unknown, most = 140): string {
	const line = blockTexts(doc, 1)[0] ?? ''
	return line.length > most ? `${line.slice(0, most - 1).trimEnd()}…` : line
}

/** The folder captures go to: the one picked if it's still there, else Inbox, else the first folder. */
export function captureFolder(picked: string | null | undefined, folders: { id: string; title: string }[]): string | null {
	if (picked && folders.some((f) => f.id === picked)) return picked
	return (folders.find((f) => f.title.trim().toLowerCase() === 'inbox') ?? folders[0])?.id ?? null
}

/** A visit within this long of the last one goes back to the note that was open. */
export const BACK_TO_NOTE_MS = 5 * 60 * 1000

/** Where a visit starts: the note that was open when the app was left under five minutes ago, else Home. */
export const startsOn = (leftAt: number | null | undefined, hasNote: boolean, now: number): 'note' | 'home' => (hasNote && typeof leftAt === 'number' && now >= leftAt && now - leftAt < BACK_TO_NOTE_MS ? 'note' : 'home')

export type Found = { key: string; title: string; line: string; when: string | null }

/**
 * The notes that have every word of `query` in their name or text, a name's match first, then the
 * newest. `line` is the stretch of text around the first word found.
 */
export function searchNotes(notes: { key: string; title: string; text: string[]; when: string | null }[], query: string): Found[] {
	const words = query.toLowerCase().split(/\s+/).filter(Boolean)
	if (!words.length) return []
	const hits: (Found & { named: boolean })[] = []
	for (const n of notes) {
		const title = n.title.toLowerCase()
		const body = n.text.join('\n')
		const low = body.toLowerCase()
		if (!words.every((w) => title.includes(w) || low.includes(w))) continue
		const at = Math.min(...words.map((w) => low.indexOf(w)).filter((i) => i >= 0), Infinity)
		let line = n.text[0] ?? ''
		if (Number.isFinite(at)) {
			const from = Math.max(0, low.lastIndexOf('\n', at) + 1, at - 40)
			const to = low.indexOf('\n', at)
			line = `${from > 0 && low[from - 1] !== '\n' ? '…' : ''}${body.slice(from, to < 0 ? undefined : to).slice(0, 140)}`
		}
		hits.push({ key: n.key, title: n.title, line, when: n.when, named: words.every((w) => title.includes(w)) })
	}
	return hits.sort((a, b) => Number(b.named) - Number(a.named) || (b.when ?? '').localeCompare(a.when ?? '')).map(({ named: _, ...hit }) => hit)
}
