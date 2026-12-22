/**
 * What persistSource saves, and how two versions of it are put together: another tab's save with
 * this one's changes, what a closed tab left with what the store has now.
 */
import { mergeDoc, mergeList, mergeValue, sameValue, setOwn } from '@parasolui/ui/merge-values'
import type { Change, KeptCopy } from '@parasolui/ui/unsaved'
import type { Field, Value } from '../core/model'
import type { SavedSettings } from './field-settings'
import type { MemoryRow, TrashItem } from './memory.svelte'

/** What's saved: `fields` and `trash` only when every field is saved (no `only`); with `only: 'settings'`, `settings` and no rows. */
export type SavedSource = { fields?: Field[]; rows: MemoryRow[]; bodies?: Record<string, unknown>; settings?: SavedSettings; trash?: TrashItem[] }

/**
 * As it's stored. `at` and `by`: when and by which open tab it was saved. `seen`: the time of the last
 * save it has in it of each tab, so a tab can tell whether its own was seen or written over.
 * `shipped`: the ids of the properties the app's code had, so one a later version adds is told from one the person deleted.
 */
export type Stored = SavedSource & { v: number; at?: number; by?: string; seen?: Record<string, number>; shipped?: string[] }

/** One thing that changed, for a store that saves changes one by one (`SourceStore.saveChanges`). */
export type SavedChange =
	/** A row's values that changed, and the ids of those taken away. `body`: its page, only when that changed (null: taken away). A row that isn't there is new. */
	| { type: 'row'; id: string; values: Record<string, Value>; unset: string[]; body?: unknown }
	/** A row that's gone. When it's in the trash, `trash` comes with it. */
	| { type: 'remove'; id: string }
	/** Every property, in order. */
	| { type: 'fields'; fields: Field[] }
	/** Every row's id, in order. */
	| { type: 'order'; order: string[] }
	/** The whole trash, newest first. The page of a row that's in neither the rows nor the trash can go. */
	| { type: 'trash'; trash: TrashItem[] }
	/** The changed settings (`only: 'settings'`). */
	| { type: 'settings'; settings: SavedSettings }

/** A copy to keep of what lost out. */
export type Lost = Pick<KeptCopy, 'of' | 'label' | 'why' | 'value'>

export const isSaved = (v: unknown): v is SavedSource => !!v && typeof v === 'object' && Array.isArray((v as SavedSource).rows)
const own = <T>(o: Record<string, T> | undefined, key: string): T | undefined => (o && Object.hasOwn(o, key) ? o[key] : undefined)

/** A short name for a text, to tell later whether it's the same one. */
export function mark(v: unknown): string {
	const s = JSON.stringify(v ?? null)
	let [a, b] = [0xdeadbeef, 0x41c6ce57]
	for (let i = 0; i < s.length; i++) {
		const c = s.charCodeAt(i)
		a = Math.imul(a ^ c, 2654435761)
		b = Math.imul(b ^ c, 1597334677)
	}
	return `${s.length}.${(a >>> 0).toString(36)}.${(b >>> 0).toString(36)}`
}

const label = (values: Record<string, Value>, fields: Field[] | undefined) => {
	const primary = fields?.find((f) => f.primary)?.id
	const name = primary === undefined ? undefined : own(values, primary)
	return typeof name === 'string' && name ? name : undefined
}

type Whole = { id: string; values: Record<string, Value>; body: unknown }
const wholes = (s: SavedSource): Whole[] => [...new Map(s.rows.map((r) => [r.id, { id: r.id, values: r.values, body: own(s.bodies, r.id) ?? null }])).values()]

/** Cell by cell: what one of them changed, and `mine` where both did. */
function mergeCells(base: Record<string, Value>, mine: Record<string, Value>, theirs: Record<string, Value>) {
	const out: Record<string, Value> = {}
	for (const f of new Set([...Object.keys(theirs), ...Object.keys(mine)])) {
		const changed = !sameValue(own(mine, f), own(base, f)) || Object.hasOwn(mine, f) !== Object.hasOwn(base, f)
		const from = changed ? mine : theirs
		if (Object.hasOwn(from, f)) setOwn(out, f, from[f])
	}
	return out
}

/**
 * Two versions of a source that both came from `base`. Rows go cell by cell and pages block by block. A row
 * one deleted and the other changed since stays. Where both changed the same block, `mine` stays and the other page is in `lost`.
 */
export function mergeSaved(base: SavedSource, mine: SavedSource, theirs: SavedSource): { saved: SavedSource; lost: Lost[] } {
	if (mine.settings || theirs.settings) return { saved: { rows: [], settings: mergeValue(base.settings ?? {}, mine.settings ?? {}, theirs.settings ?? {}) as SavedSettings }, lost: [] }
	const lost: Lost[] = []
	const rows = mergeList(wholes(base), wholes(mine), wholes(theirs), (b, m, t) => {
		if (sameValue(m, t)) return m
		const page = mergeDoc(b?.body ?? null, m.body, t.body)
		if (page.conflict && t.body !== null) lost.push({ of: t.id, label: label(t.values, theirs.fields), why: 'changed', value: { values: t.values, body: t.body } })
		return { id: m.id, values: mergeCells(b?.values ?? {}, m.values, t.values), body: page.doc }
	})
	const here = new Set(rows.map((r) => r.id))
	const bodies: Record<string, unknown> = {}
	for (const r of rows) if (r.body !== null) setOwn(bodies, r.id, r.body)
	// Pages of rows in the trash.
	const rest = (s: SavedSource) => Object.fromEntries(Object.entries(s.bodies ?? {}).filter(([id]) => !here.has(id)))
	for (const [id, body] of Object.entries(mergeValue(rest(base), rest(mine), rest(theirs)) as object)) setOwn(bodies, id, body)
	const saved: SavedSource = { rows: rows.map(({ id, values }) => ({ id, values })), bodies }
	const fields = mine.fields && theirs.fields ? mergeList(base.fields ?? [], mine.fields, theirs.fields) : (theirs.fields ?? mine.fields)
	if (fields) saved.fields = fields
	if (mine.trash || theirs.trash) {
		const items = (s: SavedSource) => (s.trash ?? []).map((item) => ({ id: item.row.id, item }))
		saved.trash = mergeList(items(base), items(mine), items(theirs), (_, m) => m)
			.map((t) => t.item)
			.filter((t) => !here.has(t.row.id))
	}
	return { saved, lost }
}

/** What changed from `was` to `now`, thing by thing. */
export function changesOf(was: SavedSource, now: SavedSource): SavedChange[] {
	if (now.settings) return [{ type: 'settings', settings: now.settings }]
	const out: SavedChange[] = []
	const before = new Map(wholes(was).map((r) => [r.id, r]))
	const after = wholes(now)
	for (const r of after) {
		const old = before.get(r.id)
		before.delete(r.id)
		const ids = Object.keys(r.values).filter((f) => !old || !Object.hasOwn(old.values, f) || !sameValue(old.values[f], r.values[f]))
		const unset = Object.keys(old?.values ?? {}).filter((f) => !Object.hasOwn(r.values, f))
		const body = !sameValue(old?.body ?? null, r.body)
		if (old && !ids.length && !unset.length && !body) continue
		const values: Record<string, Value> = {}
		for (const f of ids) setOwn(values, f, r.values[f])
		out.push({ type: 'row', id: r.id, values, unset, ...(body ? { body: r.body } : {}) })
	}
	for (const id of before.keys()) out.push({ type: 'remove', id })
	if (now.fields && !sameValue(was.fields, now.fields)) out.push({ type: 'fields', fields: now.fields })
	const order = after.map((r) => r.id)
	if (now.fields && !sameValue(wholes(was).map((r) => r.id), order)) out.push({ type: 'order', order })
	if (now.trash && !sameValue(was.trash ?? [], now.trash)) out.push({ type: 'trash', trash: now.trash })
	return out
}

/**
 * A change the store hadn't confirmed as the page left, by id: `row:<id>`, `fields`, `order`, `settings`, `purged`.
 * `v`: the version it's in the shape of (`early` ones, made before the store answered, have it there instead:
 * their row's other values are the seed's). `by`: the tab. `laid`: the times of earlier ones it has in it.
 */
export type Left = {
	v?: number
	early?: number
	by?: string
	laid?: number[]
	/** Its values whole, the ids of those that `changed`, what those `was` before, and its page with the `mark` of the one before. */
	row?: { values: Record<string, Value>; changed?: string[]; was?: Record<string, Value>; body?: unknown; bodyWas?: string; added?: boolean } | null
	fields?: Field[]
	order?: string[]
	settings?: SavedSettings
	/** `fields` or `settings` as they were. */
	was?: unknown
	/** Rows deleted from the trash for good. */
	purged?: string[]
}
type LeftChange = Change<Left>
export const shapeOf = (c: Change) => (c.value as Left | null)?.early ?? (c.value as Left | null)?.v

/**
 * What closed tabs left, laid over what's stored. A value nobody changed since is taken, whenever that was.
 * One that did change goes by time, and the older page or row is in `lost`. A row deleted since stays deleted.
 * `anyRow`: rows it doesn't have are taken too (`only`'s values).
 */
export function layOver(stored: Stored, left: Change[], anyRow: boolean): { saved: Stored; lost: { change: Change; copy: Lost }[] } {
	const at = stored.at ?? 0
	const out: Stored = { ...stored, bodies: { ...stored.bodies } }
	const rows = new Map(stored.rows.map((r) => [r.id, r]))
	const lost: { change: Change; copy: Lost }[] = []
	let trash = stored.trash
	let order: string[] | undefined
	/** Which left change each page now here came from. */
	const from = new Map<string, LeftChange>()
	const all = [...(left as LeftChange[])].sort((a, b) => a.at - b.at)
	for (const c of all) {
		const value = c.value
		if (!value) continue
		// One a later visit had already laid under its own.
		if (all.some((l) => l !== c && l.id === c.id && l.value?.laid?.includes(c.at))) continue
		const newer = c.at > at
		// The store has an older save of the same tab, whose answer it never had: what it had last is all there is to know.
		const again = newer && !!value.by && stored.by === value.by
		if (value.fields) {
			if (value.was && !again) out.fields = newer ? mergeList(value.was as Field[], value.fields, out.fields ?? []) : mergeList(value.was as Field[], out.fields ?? [], value.fields)
			else if (newer) out.fields = value.fields
		}
		if (value.settings) {
			if (value.was && !again) out.settings = (newer ? mergeValue(value.was, value.settings, out.settings ?? {}) : mergeValue(value.was, out.settings ?? {}, value.settings)) as SavedSettings
			else if (newer) out.settings = value.settings
		}
		if (value.order && newer) order = value.order
		if (value.purged) {
			for (const id of value.purged) if (trash?.some((t) => t.row.id === id)) delete out.bodies![id]
			trash = trash?.filter((t) => !value.purged!.includes(t.row.id))
		}
		if (value.row === undefined) continue
		const id = c.id.slice('row:'.length)
		const was = rows.get(id)
		const mine = value.row
		if (mine === null) {
			if (!was) continue
			if (!anyRow) trash = [{ row: was, at: stored.rows.findIndex((r) => r.id === id), deleted: c.at }, ...(trash ?? []).filter((t) => t.row.id !== id)]
			rows.delete(id)
			continue
		}
		const copy = (why: Lost['why'], values: Record<string, Value>, body: unknown): Lost => ({ of: id, label: label(values, out.fields), why, value: { values, body: body ?? null } })
		if (!was && !mine.added && !anyRow) {
			lost.push({ change: c, copy: copy('gone', mine.values, mine.body) })
			continue
		}
		if (!was) {
			// Added here, or put back. One that went into the trash after that stays there.
			if (trash?.some((t) => t.row.id === id && t.deleted > c.at)) {
				lost.push({ change: c, copy: copy('gone', mine.values, mine.body) })
				continue
			}
			rows.set(id, { id, values: mine.values })
			if (mine.body) setOwn(out.bodies!, id, mine.body)
			continue
		}
		let beaten = false
		const values: Record<string, Value> = { ...was.values }
		for (const f of mine.changed ?? new Set([...Object.keys(was.values), ...Object.keys(mine.values)])) {
			if (sameValue(own(was.values, f), own(mine.values, f)) && Object.hasOwn(was.values, f) === Object.hasOwn(mine.values, f)) continue
			const untouched = !!mine.was && sameValue(own(was.values, f), own(mine.was, f))
			if (!newer && !untouched) beaten = true
			else if (Object.hasOwn(mine.values, f)) setOwn(values, f, mine.values[f])
			else delete values[f]
		}
		rows.set(id, { id, values })
		const page = own(out.bodies, id) ?? null
		if (mine.body !== undefined && !sameValue(page, mine.body)) {
			const untouched = mine.bodyWas === mark(page) || (!mine.bodyWas && newer)
			const ownSave = newer && (stored.by === undefined || stored.by === value.by) && !from.has(id)
			if (untouched || newer) {
				if (!untouched && !ownSave && page) lost.push({ change: from.get(id) ?? c, copy: copy('changed', was.values, page) })
				if (mine.body === null) delete out.bodies![id]
				else setOwn(out.bodies!, id, mine.body)
				from.set(id, c)
			} else beaten = true
		}
		if (beaten) lost.push({ change: c, copy: copy('changed', mine.values, mine.body) })
	}
	if (trash) out.trash = trash.filter((t) => !rows.has(t.row.id))
	out.rows = [...rows.values()]
	if (order) {
		const place = new Map(order.map((id, i) => [id, i]))
		out.rows.sort((a, b) => (place.get(a.id) ?? Infinity) - (place.get(b.id) ?? Infinity) || 0)
	}
	return { saved: out, lost }
}
