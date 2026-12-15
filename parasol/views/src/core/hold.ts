/**
 * Rows held in place while they're edited (ViewHost's `holdRows`): a view sorted, filtered
 * or grouped by what you're changing doesn't move the row or drop it until the edit is done, as in
 * Notion and Google Sheets. `pinRows` puts each held row back where it was in `was` (the result when
 * its edit began), in the same groups, next to the same neighbours, whatever the fresh result says;
 * every other row is where the fresh result puts it.
 */
import { allRows, type QueryResult, type RowGroup } from './query'

/**
 * `fresh` with each row of `held` where it was in `was`: in the same place in the same lists (each
 * group, a board's sub-groups), shown even if the filter now leaves it out, and in no list it wasn't
 * in. A held row `was` doesn't have (one made since) is left where `fresh` puts it.
 */
export function pinRows(fresh: QueryResult, was: QueryResult, held: ReadonlySet<string>): QueryResult {
	const known = new Set(allRows(was))
	const pin = new Set([...held].filter((id) => known.has(id)))
	if (!pin.size) return fresh
	// The rows the fresh result left out that come back as held: they don't count as filtered out.
	const shownNow = new Set(allRows(fresh))
	const back = [...pin].filter((id) => !shownNow.has(id)).length
	const out: QueryResult = { ...fresh, filteredOut: Math.max(0, fresh.filteredOut - back) }
	if (fresh.groups && was.groups) {
		const groups = pinGroups(fresh.groups, was.groups, pin)
		out.groups = groups
		out.rows = groups.flatMap((g) => g.rows)
		if (fresh.all) out.all = groups.flatMap(allRows)
		if (fresh.subgroups && was.subgroups) {
			const before = new Map(was.subgroups.map((s) => [s.key, s.groups] as const))
			out.subgroups = fresh.subgroups.map((s) => {
				const w = before.get(s.key)
				return w ? { ...s, groups: pinGroups(s.groups, w, pin) } : { ...s, groups: s.groups.map((g) => drop(g, pin)) }
			})
		}
	} else if (!fresh.groups && !was.groups) {
		out.rows = pinList(fresh.rows, was.rows, pin)
		if (fresh.all) out.all = pinList(fresh.all, was.all ?? was.rows, pin)
	} else return fresh
	if (was.depth) {
		const depth = { ...fresh.depth }
		for (const id of pin) if (was.depth[id] !== undefined) depth[id] = was.depth[id]
		out.depth = depth
	}
	return out
}

/** A group without the held rows (they belong where they were). */
function drop(g: RowGroup, pin: ReadonlySet<string>): RowGroup {
	if (!g.rows.some((r) => pin.has(r)) && !g.all?.some((r) => pin.has(r))) return g
	const all = g.all?.filter((r) => !pin.has(r))
	return { ...g, rows: g.rows.filter((r) => !pin.has(r)), ...(all ? { all, total: all.length } : {}) }
}

function pinGroups(fresh: RowGroup[], was: RowGroup[], pin: ReadonlySet<string>): RowGroup[] {
	const before = new Map(was.map((g) => [g.key, g] as const))
	const out = fresh.map((g) => {
		const w = before.get(g.key)
		if (!w) return drop(g, pin)
		const rows = pinList(g.rows, w.rows, pin)
		const all = g.all ? pinList(g.all, w.all ?? w.rows, pin) : undefined
		return rows === g.rows && all === g.all ? g : { ...g, rows, ...(all ? { all, total: all.length } : {}) }
	})
	// A group the fresh result no longer has (emptied by the edit) stays, with its held rows, where it was.
	const have = new Set(fresh.map((g) => g.key))
	was.forEach((w, i) => {
		if (have.has(w.key)) return
		const rows = w.rows.filter((r) => pin.has(r))
		if (!rows.length) return
		const all = w.all?.filter((r) => pin.has(r))
		const prev = was.slice(0, i).findLast((x) => have.has(x.key))
		const at = prev ? out.findIndex((g) => g.key === prev.key) + 1 : 0
		out.splice(at, 0, { ...w, rows, ...(all ? { all, total: all.length } : {}) })
		have.add(w.key)
	})
	return out
}

/**
 * `fresh` with each pinned row of `was` back at the place it had there (its index), so it stays where
 * it is on screen while the rows around it come and go; a list now too short takes it at its end.
 */
export function pinList(fresh: string[], was: string[], pin: ReadonlySet<string>): string[] {
	if (!was.some((r) => pin.has(r)) && !fresh.some((r) => pin.has(r))) return fresh
	const out = fresh.filter((r) => !pin.has(r))
	// In `was`'s order, so each one's index counts the pinned rows above it.
	was.forEach((id, i) => {
		if (pin.has(id)) out.splice(Math.min(i, out.length), 0, id)
	})
	// Nothing moved: keep the fresh list (the same array, so nothing redraws).
	return out.length === fresh.length && out.every((r, i) => r === fresh[i]) ? fresh : out
}
