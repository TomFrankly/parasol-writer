/**
 * Links between notes, as Obsidian keeps them: `@` and `[[` both open the editor's menu of notes,
 * and the note picked goes in as a chip that the Markdown keeps as a wiki link, `[[Note Name]]`
 * (`[[Note Name|shown name]]` when the chip shows another name, `[[Note Name#Heading]]` for a
 * heading). A wiki link already in a note reads as the same chip. A click on the chip opens its note.
 *
 * A link's target is the note's name when no other note in its folder tree has that name, else its
 * path from the top of the folder without `.md` (Obsidian's "shortest path when possible"); it is
 * found the same way back: the path first, then the name, nearest the note it's in.
 *
 * Ordinary links to a note or an attachment beside it (`[Report](attachments/report.pdf)`, a
 * dropped PDF) open in Writer's own tabs (⌘-click, Alt+Enter), not the browser's.
 */
import type { Extension, LinkOpener, MentionHit, MentionInfo, MentionSource } from '@parasolui/editor'
import { idOf, splitId, type Note } from '../workspace/workspace.svelte'

export type NoteLinksHost = {
	notes: () => readonly Note[]
	/** The note being edited (links are read from where it is). */
	from: () => string | null
	openNote: (id: string, newTab: boolean) => void
	/** Opens a file (not a note) by id in a tab; false when there's no such file. */
	openFile: (id: string, newTab: boolean) => Promise<boolean>
}

const NOTE_EXT = /\.(md|markdown|mdx|txt)$/i
const stripExt = (p: string) => p.replace(NOTE_EXT, '')
const baseOf = (p: string) => p.slice(p.lastIndexOf('/') + 1)
const dirOf = (p: string) => (p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '')
const lower = (s: string) => s.toLowerCase()

/** A link's target split into the note it names and the heading after `#`. */
export function splitTarget(target: string): { note: string; heading: string } {
	const at = target.indexOf('#')
	return at < 0 ? { note: target.trim(), heading: '' } : { note: target.slice(0, at).trim(), heading: target.slice(at + 1).trim() }
}

/** The note a link's target names, among `notes`, read from the note `fromId`. */
export function resolveTarget(target: string, notes: readonly Note[], fromId: string | null): Note | null {
	const { note } = splitTarget(target)
	if (!note) return null
	const from = fromId ? notes.find((n) => n.id === fromId) : undefined
	const root = from?.root ?? (fromId ? splitId(fromId).root : null)
	const pool = root ? notes.filter((n) => n.root === root) : notes
	const want = lower(stripExt(note).replace(/^\.?\//, ''))
	// A path from the top of the folder.
	const exact = pool.find((n) => lower(stripExt(n.path)) === want)
	if (exact) return exact
	// A path from the note's own folder (`../Ideas/Plan`).
	if (from) {
		const parts = dirOf(from.path) ? dirOf(from.path).split('/') : []
		for (const p of want.split('/')) {
			if (p === '..') parts.pop()
			else if (p && p !== '.') parts.push(p)
		}
		const rel = parts.join('/')
		const near = pool.find((n) => lower(stripExt(n.path)) === rel)
		if (near) return near
	}
	// The name, or the end of a path: the nearest one to the note it's in, then the shortest path.
	const named = pool.filter((n) => lower(stripExt(n.path)).endsWith(`/${want}`) || lower(stripExt(baseOf(n.path))) === want)
	if (!named.length) return null
	const here = from ? dirOf(from.path) : ''
	return [...named].sort((a, b) => Number(dirOf(b.path) === here) - Number(dirOf(a.path) === here) || a.path.split('/').length - b.path.split('/').length || a.path.localeCompare(b.path))[0]
}

/** The target a new link to `n` is written with: its name, or its path when the name isn't unique. */
export function targetOf(n: Note, notes: readonly Note[]): string {
	const name = stripExt(baseOf(n.path))
	const same = notes.filter((m) => m.root === n.root && lower(stripExt(baseOf(m.path))) === lower(name))
	return same.length > 1 ? stripExt(n.path) : name
}

/** What a chip for `target` shows when its note has its own name: the name, and the heading. */
export const shownName = (target: string) => {
	const { note, heading } = splitTarget(target)
	const name = stripExt(baseOf(note))
	return heading ? `${name} › ${heading}` : name
}

const WIKI = /^\[\[([^[\]|\n]+?)(?:\|([^[\]\n]+?))?\]\]/

/** `[[Target]]` and `[[Target|Name]]` read as note chips, and chips are written back the same way. */
export const wikiLinks: Extension = {
	name: 'wiki-links',
	markdown: {
		inline: [
			{
				name: 'wiki-link',
				start: '[',
				// Before a mention's `[@…](mention:…)` (10) and a link's (0).
				priority: 20,
				parse(s, i, md) {
					// `![[…]]` is an embed in Obsidian: left as text.
					if (s[i - 1] === '!') return null
					const m = WIKI.exec(s.slice(i))
					if (!m || !md.schema.nodes.mention) return null
					const target = m[1].trim()
					return { nodes: [md.schema.nodes.mention.create({ id: target, label: m[2]?.trim() || shownName(target) }, null, md.marks)], length: m[0].length }
				},
			},
		],
		write: {
			mention(node) {
				const target = String(node.attrs.id)
				const label = String(node.attrs.label || '')
				return label && label !== shownName(target) ? `[[${target}|${label}]]` : `[[${target}]]`
			},
		},
	},
}

/** The editor's mention source for notes, and its opener for links to notes and attachments. */
export function noteLinks(host: NoteLinksHost): { mentions: MentionSource; linkOpener: LinkOpener } {
	const mentions: MentionSource = {
		// Dates have no Markdown here: `@` lists notes, as `[[` does.
		dates: false,
		search(query): MentionHit[] {
			const notes = host.notes()
			const fromId = host.from()
			const root = fromId ? splitId(fromId).root : null
			const q = lower(query.trim())
			const pool = notes.filter((n) => (!root || n.root === root) && n.id !== fromId)
			const scored = pool
				.map((n) => {
					const t = lower(n.title)
					const score = !q ? 1 : t.startsWith(q) ? 3 : t.split(/[\s\-_]+/).some((w) => w.startsWith(q)) ? 2 : t.includes(q) || lower(n.path).includes(q) ? 1 : 0
					return { n, score }
				})
				.filter((x) => x.score > 0)
				.sort((a, b) => b.score - a.score || b.n.modified - a.n.modified)
			return scored.slice(0, 30).map(({ n }) => {
				const target = targetOf(n, notes)
				return { id: target, label: shownName(target), group: 'Notes', icon: 'lucide:file-text', hint: dirOf(n.path) || undefined }
			})
		},
		get(id): MentionInfo | null {
			const n = resolveTarget(id, host.notes(), host.from())
			if (!n) return null
			const { heading } = splitTarget(id)
			return { label: heading ? `${n.title} › ${heading}` : n.title, icon: 'lucide:file-text', tip: stripExt(n.path) }
		},
		missing: (id, made) => ({ label: made || shownName(id), icon: 'lucide:file-question', tip: 'No note with this name' }),
		open(id) {
			const n = resolveTarget(id, host.notes(), host.from())
			if (n) host.openNote(n.id, false)
		},
	}

	/** A relative link's file id, from the note it's in; null for a web address or a site path. */
	const local = (href: string): string | null => {
		const fromId = host.from()
		if (!fromId || /^([a-z][a-z0-9+.-]*:|\/|#)/i.test(href)) return null
		let rel: string
		try {
			rel = decodeURI(href.split(/[?#]/)[0])
		} catch {
			rel = href
		}
		const { root, path } = splitId(fromId)
		const parts = dirOf(path) ? dirOf(path).split('/') : []
		for (const p of rel.split('/')) {
			if (p === '..') parts.pop()
			else if (p && p !== '.') parts.push(p)
		}
		return parts.length ? idOf(root, parts.join('/')) : null
	}
	const linkOpener: LinkOpener = {
		canOpen: (href) => !!local(href),
		open(href, how) {
			const id = local(href)
			if (!id) return
			const note = host.notes().find((n) => n.id === id)
			if (note) return host.openNote(note.id, how.newTab)
			void host.openFile(id, how.newTab)
		},
	}
	return { mentions, linkOpener }
}
