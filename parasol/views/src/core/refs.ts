/**
 * Ref fields: a value that points at something else in the app, by a global id string such as
 * `system:sound` or `thing:abc/sub` (the part before the first colon is its kind). The views
 * don't know what the ids mean; the app sets a resolver that names them and can open them.
 * Without one, a ref shows its id.
 */

import type { Field, IconCellValue, Value } from './model'
import type { KindDefs } from './kinds'

/**
 * What a ref points at, as the resolver sees it now. `gone`: the thing was deleted or can't be found.
 * `icon`: its own icon (a row's page icon: an icon value or a string such as "lucide:house" or "🚀"),
 * drawn before its name in a chip.
 */
export type RefInfo = { name: string; kind: string; gone?: boolean; icon?: IconCellValue | string | null }

/**
 * A preview of what a ref points at, for the card that shows when the pointer rests on it (hover
 * peek): its name, what kind of thing it is, a few of its values and the start of its text.
 */
export type RefPeek = {
	/** The thing's name; the ref's own name when left out. */
	title?: string
	/** What it is, in a word or two ("Project", "Task · Done"). */
	kind?: string
	/** A few of its values, name and value as text, in order (show three or four). */
	lines?: { name: string; value: string }[]
	/** The start of its text, a sentence or two. */
	text?: string
}

/** A thing a ref can point at, for a picker (`search`). */
export type RefHit = { id: string; name: string; kind: string }

/** How a picker shows one kind of thing: its name ("Project"), an icon, and whether it can make new ones (`create`). */
export type RefKindInfo = { label: string; icon?: string; canCreate?: boolean }

export interface RefResolver {
	/** Names an id. Called while views draw, so keep it quick (a map lookup). */
	resolve(id: string): RefInfo | null
	/** Opens the thing (selects it in the app, opens its panel). */
	open?(id: string): void
	/**
	 * Things whose name matches `query`, best first, for a picker, and to find the one a typed, pasted
	 * or imported name means (`parseRef`). However few it hands back, list every thing named exactly
	 * `query` (in any case) first: a second one of that name, left out, would link to the wrong one.
	 * `kinds` limits it to a field's kinds (`Field.refKinds`); an empty query may list everything, or nothing.
	 */
	search?(query: string, kinds?: readonly string[]): RefHit[]
	/**
	 * Every thing a view grouped by a ref offers as a group, rows in it or not (a board gets a column
	 * for each): the ids of these kinds (`Field.refKinds`; every kind when none are given). A ref
	 * filter's picker lists them too (else what `search('')` lists). The empty ones follow the view's own rule for empty groups
	 * (GroupRule.hideEmpty) and its scope. Left out: only the groups rows fall in.
	 */
	groupList?(kinds?: readonly string[]): string[]
	/** How a picker names a kind, and whether it can create one. */
	kindInfo?(kind: string): RefKindInfo | null
	/**
	 * The kinds a person can add a Reference property to from a view's add menus ("Reference to
	 * Project"), each named by `kindInfo`. Left out, or empty, the menus offer no Reference: the app
	 * adds its references itself.
	 */
	linkable?(): string[]
	/** Makes a new thing of this kind with this name; its id, or null when it couldn't. */
	create?(kind: string, name: string): Promise<string | null>
	/**
	 * A preview of the thing, for the card a ref shows when the pointer rests on it (hover peek).
	 * Called when the card opens, not while views draw. Left out (or null), no card.
	 */
	peek?(id: string): RefPeek | null
	/**
	 * The rows of one kind, for a filter through a relation (FilterRule.through: tasks where
	 * Project → Status is Active): their fields, and each row's values by its id without the kind
	 * (`cell('12', 'status')` for `project:12`), null for a row that doesn't exist: a ref to a missing
	 * row never passes, as in core/sql. Left out, or null for a kind, no such rule applies.
	 */
	related?(kind: string): RelatedRows | null
}

/** One kind's rows as a filter through a relation reads them. */
export type RelatedRows = { fields: Field[]; kinds?: KindDefs; cell?(row: string, field: string): { value: Value } | null }

let resolver: RefResolver | null = null

/** Sets the app's resolver (one per app); null takes it away. */
export const setRefResolver = (r: RefResolver | null): void => void (resolver = r)
export const refResolver = (): RefResolver | null => resolver

let limit = 100

/**
 * How many refs one value shows on a page (or in a wrapped table cell) before a "Show N more"
 * button draws the rest: a record with thousands of relations draws this many chips, not all of
 * them. `Infinity` draws every one. 100 by default.
 */
export const setRefLimit = (n: number): void => void (limit = Math.max(1, n))
export const refLimit = (): number => limit
/** On one line (a table cell, a card) no more chips than this are drawn: no cell is wide enough to show them. */
export const LINE_REFS = 100

/** The kind part of an id: `system` for `system:sound`. */
export const refKind = (id: string) => (id.includes(':') ? id.slice(0, id.indexOf(':')) : '')
/** Looks like an id (`kind:rest`, no spaces). */
export const isRefId = (text: string) => /^[a-z][\w-]*:\S+$/i.test(text)

/** What a ref shows: the resolver's answer, else the id itself (not marked gone: there's no one to ask). */
export function refInfo(id: string): RefInfo {
	return resolver?.resolve(id) ?? { name: id, kind: refKind(id), gone: resolver ? true : undefined }
}

/** Opens a ref through the resolver; false when it can't be opened. */
export function openRef(id: string): boolean {
	if (!resolver?.open || refInfo(id).gone) return false
	resolver.open(id)
	return true
}

/**
 * Text as a ref id, or undefined when it doesn't say which thing: an id the app knows; else the one
 * thing named just so; else the one thing of that name in any case. Never a near match, nor one of
 * several with the name. An id whose thing is gone, or not loaded, is kept when its kind is one of
 * `kinds` or one the resolver has a `kindInfo` for. `kinds` limits ids and names alike.
 */
export function parseRef(text: string, kinds?: readonly string[]): string | undefined {
	const t = text.trim()
	const fits = (id: string) => !kinds?.length || kinds.includes(refKind(id))
	const id = isRefId(t) && fits(t)
	if (!t || (id && (!resolver || resolver.resolve(t)))) return t || undefined
	const named = new Map((resolver?.search?.(t, kinds) ?? []).filter((h) => fits(h.id) && h.name.trim().toLowerCase() === t.toLowerCase()).map((h) => [h.id, h.name.trim()]))
	const same = [...named].filter(([, name]) => name === t)
	const found = same.length ? same : [...named]
	if (found.length) return found.length === 1 ? found[0][0] : undefined
	return id && (kinds?.length || resolver?.kindInfo?.(refKind(t))) ? t : undefined
}
