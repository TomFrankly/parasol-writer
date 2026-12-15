/**
 * Reading a field over every row at once, for the query (sort, filter, search, group) and the
 * summaries: a source's column (DataSource.column) when it has one, else a `cell` per row, and what
 * the views work out from a column kept with it while it's the same array:
 *
 * - `dictOf`: the column's distinct values, and which one each row has (a slot per row). A filter
 *   tests, a search formats and a sort compares each distinct value once, however many rows share it.
 * - `positionsOf`: each row's place in the source's rows, to read a column for some rows.
 * - `lowerTextOf`: the distinct values as lowercased text, for a search, kept while the field's
 *   settings stay the same (`settingsKey`).
 */
import type { DataSource, Field, Value } from './model'
import { formatValue } from './types'

/** Every row's value of a field, in `source.rows`' order. */
export function columnOf(source: DataSource, field: string): readonly Value[] {
	return source.column?.(field) ?? source.rows.map((r) => source.cell(r, field).value)
}

/**
 * Arrays made by adding to the end of another (`grown`): the new one, and the one it grew from,
 * held weakly. Held strongly, each array would keep every one before it, a whole load's worth of
 * copies, and the collector would walk the chain one link at a time.
 */
const bases = new WeakMap<readonly unknown[], WeakRef<readonly unknown[]>>()
/**
 * Says that `after` is `before` with items added at its end, nothing else changed (rows coming in
 * parts): what's kept for `before` (each id's place, a column's distinct values, a sort's ranks) is
 * carried over and added to, costing the new items rather than the whole array. Returns `after`.
 *
 * For a source filling in parts (DataSource `loading`): its `rows`, and each `column`, a new array
 * per part, each made this way from the one before.
 *
 *   const rows = grown(this.rows, [...this.rows, ...part.map((r) => r.id)])
 *
 * Nothing checks it: `after` must start with `before`'s items, in place, and neither array may be
 * changed in place afterwards (make a new one, not `grown`, for any other change).
 */
export function grown<T>(before: readonly T[], after: readonly T[]): readonly T[] {
	if (after !== before && after.length >= before.length) bases.set(after, new WeakRef(before))
	return after
}
/** Whether `after` was made by adding to the end of another (`grown`). */
export const isGrown = (after: readonly unknown[]): boolean => bases.has(after)
/** The array `after` grew from (`grown`), if it was made that way and is still about. */
export const grownFrom = <T>(after: readonly T[]): readonly T[] | undefined => bases.get(after)?.deref() as readonly T[] | undefined
/** What `after` grew from (`grown`), if it was made that way and `kept` holds something for it. */
function grewFrom<K extends readonly unknown[], V>(after: K, kept: WeakMap<K, V>): { before: K; was: V } | null {
	const before = bases.get(after)?.deref() as K | undefined
	const was = before && kept.get(before)
	return before && was ? { before, was } : null
}

const positions = new WeakMap<readonly string[], Map<string, number>>()
/** Each id's place in `rows` (the first, should one repeat), made once per array. */
export function positionsOf(rows: readonly string[]): Map<string, number> {
	let at = positions.get(rows)
	if (at) return at
	const from = grewFrom(rows, positions)
	if (from) {
		// Taken over, not copied: the array it grew from is read again from scratch if it's ever asked for.
		at = from.was
		positions.delete(from.before)
		for (let i = from.before.length; i < rows.length; i++) if (!at.has(rows[i])) at.set(rows[i], i)
	} else {
		at = new Map()
		for (let i = rows.length - 1; i >= 0; i--) at.set(rows[i], i)
	}
	positions.set(rows, at)
	return at
}

/**
 * A column's distinct values (`distinct`) and each row's among them (`slot[i]`). A grown column's
 * dict keeps the values in their slots and adds new ones after, so what was worked out per slot (a
 * search's lowercased text) still holds; the dict it grew from (dictGrewFrom) shares its
 * `distinct`, which can run on past the values its own slots use.
 */
export type Dict = { slot: Int32Array; distinct: Value[] }

/** Equal values (they're JSON: text, numbers, lists of ids) get one key. */
export const valueKey = (v: Value): unknown =>
	v !== null && typeof v === 'object' ? (Array.isArray(v) && v.every((x) => typeof x === 'string') ? `a${v.join('\u0000')}` : `j${JSON.stringify(v)}`) : v

const dicts = new WeakMap<readonly Value[], Dict>()
/** A grown column's dict and the one it grew from, held weakly (as `bases`). */
const dictBases = new WeakMap<Dict, WeakRef<Dict>>()
/**
 * The dict `d` grew from: its distinct values are the start of `d`'s, in the same slots, so what
 * was worked out per slot for it (lowercased text, ranks, a search's matches) holds for `d` too.
 */
export const dictGrewFrom = (d: Dict): Dict | undefined => dictBases.get(d)?.deref()
/** Each dict's lookups from a value to its slot, so a column that grew (`grown`) adds to them. */
const lookups = new WeakMap<Dict, { prim: Map<unknown, number>; obj: Map<unknown, number> }>()
/** The column's distinct values, made once per column array (a grown one adds its new values to the one it grew from). */
export function dictOf(values: readonly Value[]): Dict {
	let d = dicts.get(values)
	if (d) return d
	const n = values.length
	const slot = new Int32Array(n)
	const from = grewFrom(values, dicts)
	const look = from && lookups.get(from.was)
	// Taken over, not copied (a copy a part costs the whole column); one dict grows from another, as the lookups go with it.
	const distinct: Value[] = look ? from.was.distinct : []
	const prim = look ? look.prim : new Map<unknown, number>()
	const obj = look ? look.obj : new Map<unknown, number>()
	let i = 0
	if (look) {
		slot.set(from.was.slot)
		i = from.was.slot.length
		lookups.delete(from.was)
	}
	for (; i < n; i++) {
		const v = values[i]
		let s: number | undefined
		if (v !== null && typeof v === 'object') {
			const k = valueKey(v)
			s = obj.get(k)
			if (s === undefined) obj.set(k, (s = distinct.push(v) - 1))
		} else {
			s = prim.get(v)
			if (s === undefined) prim.set(v, (s = distinct.push(v) - 1))
		}
		slot[i] = s
	}
	dicts.set(values, (d = { slot, distinct }))
	lookups.set(d, { prim, obj })
	if (look) dictBases.set(d, new WeakRef(from.was))
	return d
}

/**
 * What a field's values read as and sort by depends on, besides the values: its settings (options,
 * formats, unit), as one string. Null for a ref, whose text is the names a resolver gives, and an
 * app's kind, whose format is its own: neither can be kept with the column.
 */
export function settingsKey(f: Field): string | null {
	return f.type === 'ref' || f.kind !== undefined ? null : JSON.stringify(f)
}

const lowered = new WeakMap<Dict, { key: string; text: string[] }>()
/**
 * The distinct values as a search reads them, lowercased. Kept with the column while the field's
 * settings stay the same (`settingsKey`, which a view reading this in a derived wakes for); worked
 * out afresh for a ref or a kind, whose text can change with nothing here changing.
 */
export function lowerTextOf(d: Dict, f: Field, source: DataSource): (s: number) => string {
	const key = settingsKey(f)
	let kept = key === null ? undefined : lowered.get(d)
	if (!kept && key !== null) {
		// A grown column's text so far is the same, slot for slot: shared, and the new slots added as asked for.
		const was = dictGrewFrom(d)
		const prev = was && lowered.get(was)
		if (prev && prev.key === key) lowered.set(d, (kept = prev))
	}
	if (!kept || kept.key !== key) {
		kept = { key: key ?? '', text: new Array<string>(d.distinct.length) }
		if (key !== null) lowered.set(d, kept)
	}
	const out = kept.text
	return (s) => {
		let t = out[s]
		if (t === undefined) out[s] = t = formatValue(d.distinct[s], f, source.kinds).toLowerCase()
		return t
	}
}

/** Several rows' values of a field (for a summary of a group): from the column when the source has one. */
export function valuesFor(source: DataSource, rows: readonly string[], field: string): Value[] {
	if (!source.column) return rows.map((r) => source.cell(r, field).value)
	const col = source.column(field)
	const at = positionsOf(source.rows)
	return rows.map((r) => {
		const i = at.get(r)
		return i === undefined ? source.cell(r, field).value : col[i]
	})
}
