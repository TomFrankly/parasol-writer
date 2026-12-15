/**
 * Untyped data (JSON from an API, a file, an app's own record) as the rows of a details list, each
 * drawn as what it is: a list of short names
 * or a lone slug (`grass`, `special-attack`) as tags, a web address as a link, a number with the
 * locale's separators (or the property's own format), true and false as Yes and No, and the rest as
 * text, long text starting cut to a few lines. Properties the caller declares come first, in its
 * order and with its labels; the rest of the data follows, ids and empty values left out.
 * ItemDialog draws a row's untyped data this way (ViewHost's `rowData`), through DetailValue.
 *
 *   details({ types: ['grass', 'poison'], url: 'https://…', base_xp: 64, legendary: false })
 *   // → Types: tags Grass, Poison · Url: link · Base xp: 64 · Legendary: No
 */
import type { Hue } from '@parasolui/tokens/hues'
import { TAG_HUES, hueOf } from '../core/hue-of'
import { humanize } from '@parasolui/ui/text'
import { webHref } from '@parasolui/ui/value'

export type DetailTag = { label: string; hue: Hue }
export type Detail =
	| { key: string; label: string; kind: 'tags'; tags: DetailTag[] }
	| { key: string; label: string; kind: 'link'; href: string }
	| { key: string; label: string; kind: 'text'; text: string; long: boolean; num: boolean }

/** A property the caller knows about: its label, and its own way of writing a value. */
export type DetailProperty = { id: string; label: string; format?: (v: unknown) => string | undefined }

/** Values longer than this start cut to a few lines (DetailValue's Show all). */
export const LONG = 140
export { hueOf } from '../core/hue-of'

/** A slug from data: lowercase words joined by - or _, short enough to be a name. */
export const isSlug = (v: string) => v.length <= 24 && /^[a-z0-9]+(?:[-_][a-z0-9]+)*$/.test(v) && /[a-z]/.test(v)
/** A short name in a list, which reads as a tag. */
const isName = (v: unknown): v is string | number => (typeof v === 'string' && v.length > 0 && v.length <= 32) || typeof v === 'number'
const tag = (v: string | number): DetailTag => {
	const label = typeof v === 'string' && isSlug(v) ? humanize(v) : String(v)
	return { label, hue: hueOf(label) }
}

/** Tags side by side never share a colour or sit next to each other on the wheel: one that would steps round it until it's clear. */
export function apart(tags: DetailTag[]): DetailTag[] {
	const n = TAG_HUES.length
	const used: number[] = []
	const near = (i: number) => used.some((u) => Math.min((i - u + n) % n, (u - i + n) % n) <= 1)
	return tags.map((t) => {
		let i = TAG_HUES.indexOf(t.hue)
		// A step of 4 visits every hue (15 of them, none shared with 4) and lands far from where it started.
		for (let k = 0; near(i) && k < n; k++) i = (i + 4) % n
		used.push(i)
		return { ...t, hue: TAG_HUES[i] }
	})
}

/** A raw key as a label: `base_experience` → "Base experience", `heldItem` → "Held item". */
export const keyLabel = (k: string) =>
	k
		.replace(/([a-z0-9])([A-Z])/g, '$1 $2')
		.replace(/[_-]+/g, ' ')
		.trim()
		.toLowerCase()
		.replace(/^\p{L}/u, (c) => c.toUpperCase())

/** Keys that are a record's identity, not something to read: `id`, `_id`, `uuid`. */
const ID_KEYS = new Set(['id', '_id', 'uuid'])

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** One value as a detail, or nothing when it's empty. */
export function detail(key: string, label: string, v: unknown, p?: DetailProperty): Detail | undefined {
	if (v == null || v === '' || (Array.isArray(v) && !v.length)) return undefined
	if (Array.isArray(v) && v.length <= 12 && v.every(isName)) return { key, label, kind: 'tags', tags: apart(v.map(tag)) }
	// A web address, through the link guard (rule 75): only http(s) becomes a link.
	if (typeof v === 'string' && /^https?:\/\/\S+$/i.test(v.trim())) {
		const href = webHref(v.trim())
		if (href) return { key, label, kind: 'link', href }
	}
	if (typeof v === 'string' && isSlug(v)) return { key, label, kind: 'tags', tags: [tag(v)] }
	let text: string | undefined
	if (p?.format) {
		// A property's own format can start with its label, for a line under a title ("Cost 30").
		text = p.format(v)?.replace(new RegExp(`^${escape(p.label)}\\s+`), '')
	}
	text ??= Array.isArray(v)
		? v.map((x) => (x && typeof x === 'object' ? JSON.stringify(x) : String(x))).join(', ')
		: typeof v === 'boolean'
			? v
				? 'Yes'
				: 'No'
			: typeof v === 'number'
				? v.toLocaleString()
				: typeof v === 'object'
					? JSON.stringify(v)
					: String(v)
	if (!text) return undefined
	return { key, label, kind: 'text', text, long: text.length > LONG, num: typeof v === 'number' }
}

/**
 * An object's data as details: the declared properties first, then the rest. Empty values, ids
 * and the keys in `hide` (the ones a view already shows as typed properties, say) are left out.
 */
export function details(raw: unknown, { properties = [], hide = [] }: { properties?: DetailProperty[]; hide?: Iterable<string> } = {}): Detail[] {
	if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return []
	const data = raw as Record<string, unknown>
	const hidden = new Set(hide)
	const skip = (k: string) => hidden.has(k) || ID_KEYS.has(k.toLowerCase())
	const out: Detail[] = []
	const done = new Set<string>()
	for (const p of properties) {
		done.add(p.id)
		if (skip(p.id)) continue
		const d = detail(p.id, p.label, data[p.id], p)
		if (d) out.push(d)
	}
	for (const [k, v] of Object.entries(data)) {
		if (done.has(k) || skip(k)) continue
		const d = detail(k, keyLabel(k), v)
		if (d) out.push(d)
	}
	return out
}
