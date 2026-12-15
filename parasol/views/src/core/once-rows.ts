import { onceIn } from './group-places'

/**
 * Grouped rows (a QueryResult's `rows`) known to show each row once: grouped by a property whose
 * every value falls in one group at most (a choice, not a multi-choice). Then a view's rows and its
 * calculations take them as they are, where a row in two groups would otherwise need every row
 * looked through to count it once, on each part of rows coming in parts.
 */
export const onceRows = new WeakSet<readonly string[]>()

/** The rows, each once: as they are when known to be (`onceRows`), else with repeats left out. */
export const eachOnce = (rows: string[]): string[] => (onceRows.has(rows) ? rows : [...new Set(rows)])

/**
 * Every row of grouped rows (a QueryResult's), each once where it first shows: from what grouping
 * noted when it can be (a pass over numbers, kept per list of groups), else with repeats left out.
 */
export const eachRowOnce = (r: { rows: string[]; all?: string[]; groups: { rows: string[]; all?: string[]; collapsed?: boolean }[] }): string[] => {
	if (!r.all) return onceRows.has(r.rows) ? r.rows : (onceIn(r.groups, false) ?? eachOnce(r.rows))
	if (onceRows.has(r.all)) return r.all
	// Groups cut short (a load limit) keep every row in `all`: each once from what grouping noted of those.
	return onceIn(r.groups.map((g) => ({ rows: g.all ?? g.rows })), false) ?? eachOnce(r.all)
}
