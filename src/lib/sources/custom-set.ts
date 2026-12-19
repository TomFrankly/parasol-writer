/**
 * A custom set: a list of pictures at a link, which a person adds in Settings › Sources. The link
 * answers JSON, an array or `{ "items": [...] }`. Each entry is a picture's address, or
 * `{ "label": "Pikachu", "src": "https://…/25.png", "thumb": "…", "group": "Kanto", "tags": ["electric"] }`
 * (`name` or `title` for the label, `url` or `image` for the address; all but the address optional).
 *
 * An icon set's pictures become page icons; a picture set's become covers and backgrounds. Nothing
 * about a set is in the app: its name and link are kept with the workspace's settings.
 */
import { nameLabel, type IconGroup, type IconItem, type IconSource } from '@parasolui/ui/icon-value'
import { localPages, once, searchNames } from '@parasolui/ui/source-browser'
import { defineSource, PAGE, type Source, type SourceItem } from '@parasolui/sources'

/** `url` is the set's link; a set added from a file has '' there and holds its `entries` itself, so it is kept with the workspace. */
export type CustomSet = { id: string; name: string; url: string; pixelArt?: boolean; entries?: SetEntry[] }
export type SetEntry = { label: string; src: string; thumb?: string; group?: string; tags: string[] }

/** The most entries read from one set. */
export const SET_MAX = 5000

const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '')

/** An https address, resolved against the set's own; anything else gives none. */
function address(v: unknown, base: string): string | undefined {
	const s = text(v)
	if (!s) return undefined
	try {
		const u = new URL(s, base)
		return u.protocol === 'https:' ? u.href : undefined
	} catch {
		return undefined
	}
}

/** "…/sprites/25.png" → "25". */
const fileLabel = (src: string) => nameLabel(decodeURIComponent(new URL(src).pathname.split('/').pop() ?? '').replace(/\.[a-z0-9]+$/i, '')) || 'Untitled'

/** The entries of a set's JSON, with what can't be used left out. */
export function setEntries(data: unknown, base: string): SetEntry[] {
	const list = Array.isArray(data) ? data : Array.isArray((data as { items?: unknown } | null)?.items) ? (data as { items: unknown[] }).items : []
	const out: SetEntry[] = []
	for (const raw of list) {
		if (out.length >= SET_MAX) break
		const o = (typeof raw === 'string' ? { src: raw } : raw) as Record<string, unknown> | null
		if (!o || typeof o !== 'object') continue
		const src = address(o.src ?? o.url ?? o.image, base)
		if (!src) continue
		const tags = Array.isArray(o.tags) ? o.tags.map(text).filter(Boolean).slice(0, 20) : []
		out.push({ label: (text(o.label) || text(o.name) || text(o.title) || fileLabel(src)).slice(0, 120), src, thumb: address(o.thumb, base), group: text(o.group).slice(0, 80) || undefined, tags })
	}
	return out
}

/** Whether `url` can be a set's link: https, or http on this computer (a set you serve yourself). */
export function setLink(url: string): URL | null {
	try {
		const u = new URL(url.trim())
		if (u.protocol === 'https:' || (u.protocol === 'http:' && (u.hostname === 'localhost' || u.hostname === '127.0.0.1'))) return u
	} catch {
		/* not an address */
	}
	return null
}

/** The entries of a set's file: as a link's, but every address must be whole (a file has no address of its own to read them against). */
export function fileEntries(data: unknown): SetEntry[] {
	const NOWHERE = 'https://file.invalid/'
	const at = (u: string | undefined) => !!u && new URL(u).host !== 'file.invalid'
	return setEntries(data, NOWHERE)
		.filter((e) => at(e.src))
		.map((e) => (e.thumb && !at(e.thumb) ? { ...e, thumb: undefined } : e))
}

/** Whether a set can be used: it holds its entries, or has a link. */
export const usable = (set: CustomSet) => Array.isArray(set.entries) || !!setLink(set.url)

async function read(set: CustomSet, signal?: AbortSignal): Promise<SetEntry[]> {
	if (Array.isArray(set.entries)) return set.entries
	const link = setLink(set.url)
	if (!link) throw new Error(`${set.name}’s link isn’t a web address.`)
	let res: Response
	try {
		res = await fetch(link, { signal, credentials: 'omit' })
	} catch {
		throw new Error(`${set.name} couldn’t be reached.`)
	}
	if (!res.ok) throw new Error(`${set.name} answered ${res.status}.`)
	let data: unknown
	try {
		data = await res.json()
	} catch {
		throw new Error(`${set.name}’s link didn’t answer with a list this app can read.`)
	}
	return setEntries(data, link.href)
}

/** A custom set as a source of page icons. */
export function customIconSet(set: CustomSet): IconSource {
	let all: (SetEntry & { name: string })[] = []
	const item = (e: SetEntry): IconItem => ({ value: { type: 'picture', src: e.src, title: e.label }, label: e.label })
	return {
		id: `set-${set.id}`,
		name: set.name,
		icon: 'lucide:images',
		local: true,
		pixelArt: set.pixelArt,
		owns: (key) => all.some((e) => key.includes(e.src)),
		load: once(async (signal) => {
			all = (await read(set, signal)).map((e) => ({ ...e, name: e.label }))
		}),
		search: localPages((query) => {
			const found = searchNames(all, query)
			if (query || !found.some((e) => e.group)) return found.length ? [{ id: `set-${set.id}`, items: found.map(item) }] : []
			const groups = new Map<string, IconItem[]>()
			for (const e of found) {
				const g = e.group ?? 'Other'
				if (!groups.has(g)) groups.set(g, [])
				groups.get(g)!.push(item(e))
			}
			return [...groups].map(([label, items]): IconGroup => ({ id: `set-${set.id}-${label}`, label, items }))
		}),
	}
}

/** A custom set as a source of pictures (covers, Paper Backgrounds). */
export function customPictureSet(set: CustomSet): Source {
	let all: Promise<(SetEntry & { name: string })[]> | null = null
	const list = (signal?: AbortSignal) => (all ??= read(set, signal).then((l) => l.map((e) => ({ ...e, name: e.label }))).catch((e) => ((all = null), Promise.reject(e))))
	const item = (e: SetEntry): SourceItem => ({ key: e.src, title: e.label, subtitle: e.group, image: e.src, thumb: e.thumb ?? e.src })
	return defineSource({
		id: `set-${set.id}`,
		name: set.name,
		icon: 'lucide:images',
		group: 'Your Sets',
		gives: ['pictures'],
		hosts: [setLink(set.url)?.host ?? 'file.invalid'],
		noun: 'picture',
		browse: true,
		local: true,
		async search(q, page, { signal }) {
			const found = searchNames(await list(signal), q.text)
			return { items: found.slice(page * PAGE, (page + 1) * PAGE).map(item), more: found.length > (page + 1) * PAGE, total: found.length }
		},
		async get(key, { signal }) {
			const e = (await list(signal)).find((x) => x.src === key)
			return e ? item(e) : null
		},
	})
}
