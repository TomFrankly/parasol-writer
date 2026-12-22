/** Putting two versions of a value together, when both were made from the same earlier one. */

type Obj = Record<string, unknown>
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v)

/** The same value, whatever order an object's keys are in. A key that's undefined isn't there. */
export function same(a: unknown, b: unknown): boolean {
	if (a === b) return true
	if (Array.isArray(a)) return Array.isArray(b) && a.length === b.length && a.every((x, i) => same(x, b[i]))
	if (!isObj(a) || !isObj(b)) return false
	for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) if (!same(a[k], b[k])) return false
	return true
}

/** A list of things that each have an id: properties, options, views. */
const byId = (v: unknown): Map<string, Obj> | null => {
	if (!Array.isArray(v) || !v.every((x) => isObj(x) && typeof x.id === 'string')) return null
	const map = new Map(v.map((x) => [x.id as string, x as Obj]))
	return map.size === v.length ? map : null
}
/** A list of words, each there once: a note's tags. */
const words = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === 'string') && new Set(v).size === v.length

/** An order both sides' lists agree to: `first`'s, and what only `then` has after what it follows there. */
function order(first: string[], then: string[]): string[] {
	const out = [...first]
	then.forEach((id, i) => {
		if (!out.includes(id)) out.splice(i ? out.indexOf(then[i - 1]) + 1 : 0, 0, id)
	})
	return out
}

/**
 * `mine` and `theirs`, both made from `base`: what only one side changed is that side's, part by part.
 * Where both changed the same part, `mine` wins. Something deleted on one side and changed on the other stays.
 */
export function merge3(base: unknown, mine: unknown, theirs: unknown): unknown {
	if (same(mine, theirs) || same(base, theirs)) return mine
	if (same(base, mine)) return theirs
	const [m, t] = [byId(mine), byId(theirs)]
	if (m?.size || t?.size) {
		if (!m || !t) return mine
		const b = byId(base) ?? new Map<string, Obj>()
		const moved = !same([...m.keys()].filter((id) => b.has(id)), [...b.keys()].filter((id) => m.has(id)))
		const ids = moved ? order([...m.keys()], [...t.keys()]) : order([...t.keys()], [...m.keys()])
		return ids.flatMap((id) => {
			const [was, x, y] = [b.get(id), m.get(id), t.get(id)]
			if (x && y) return [merge3(was, x, y)]
			// One side doesn't have it: it was deleted there, unless it's new here or changed since.
			const only = (x ?? y)!
			return was && same(was, only) ? [] : [only]
		})
	}
	if (words(mine) && words(theirs) && (base == null || words(base))) {
		const was = new Set((base as string[] | null) ?? [])
		return order(mine, theirs).filter((w) => (was.has(w) ? mine.includes(w) && theirs.includes(w) : true))
	}
	if (isObj(mine) && isObj(theirs)) {
		const b = isObj(base) ? base : {}
		const out: Obj = {}
		for (const k of new Set([...Object.keys(mine), ...Object.keys(theirs)])) {
			const v = merge3(b[k], mine[k], theirs[k])
			if (v !== undefined) out[k] = v
		}
		return out
	}
	return mine
}
