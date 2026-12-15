/**
 * Sub-items (Notion's "Sub-items"): rows nested under a parent row through a property that holds
 * each row's parent, as the view's `subitems` setting asks (ViewConfig.subitems). runQuery calls it
 * after filters, sorting and grouping; a view without `subitems` is untouched.
 *
 * How a view shows them (Notion's "Show sub-items as"):
 * - `nested` (the default): a sub-item sits under its parent, behind a toggle before the title;
 * - `flattened`: every row at the top level, as without sub-items;
 * - `hidden`: parents only, sub-items left out.
 *
 * Filters: a row shows when it passes the view's filters. Nested and not grouped, a shown row whose
 * parent doesn't pass shows under that parent all the same, the parent (and its own parents) greyed
 * (`dim`), as Notion does.
 *
 * Groups (Notion's rule): a sub-item whose parent shows sits under it, in the parent's group, and
 * nowhere else; no parent is brought into a second group. A sub-item whose parent the filters leave
 * out shows on its own, in its own group.
 *
 * Every step walks the rows once, so nesting costs in proportion to the row count. Pure.
 */
import type { QueryResult, RowGroup } from './query'
import type { ViewKind } from './view'

export type SubitemDisplay = 'nested' | 'flattened' | 'hidden'

/** A view's sub-items: the property that holds each row's parent (a reference to a row of the same source), and how they show. */
export type SubitemsConfig = {
	field: string
	/** How a table or list shows sub-items (unset: nested). */
	display?: SubitemDisplay
	/**
	 * How a board or gallery shows them on its cards (unset: each sub-item its own card, unless
	 * `display` hides them). `nested`: a parent's card shows how many it has; pressing the count
	 * shows them as cards after it.
	 */
	onCards?: SubitemDisplay
}

/** How many sub-items a parent has: those that show under it when it's open, and all of them in the view (a filter or the search can leave some out). */
export type SubitemCount = { shown: number; total: number }

/**
 * How a layout shows a view's sub-items. A table and a list nest; a board and a gallery show each as
 * its own card unless the view says (`onCards`); a calendar and a graph never nest (a calendar
 * places rows on their dates, a graph by its arrows), so they only show them or leave them out.
 */
export function subitemDisplay(cfg: SubitemsConfig, kind: ViewKind): SubitemDisplay {
	if (kind === 'table' || kind === 'list') return cfg.display ?? 'nested'
	const cards = cfg.onCards ?? (cfg.display === 'hidden' ? 'hidden' : 'flattened')
	return cards === 'nested' && kind !== 'board' && kind !== 'gallery' ? 'flattened' : cards
}

/**
 * The row a parent value points at: its first id, as it is when that is a row (`isRow`), else
 * without the `kind:` a reference puts before it. A row id may hold colons itself (`task:1`). Null
 * when it names no row.
 */
export function parentId(v: unknown, isRow: (id: string) => boolean): string | null {
	const first = Array.isArray(v) ? v[0] : v
	if (typeof first !== 'string' || !first) return null
	if (isRow(first)) return first
	const i = first.indexOf(':')
	const rest = i < 0 ? '' : first.slice(i + 1)
	return rest && isRow(rest) ? rest : null
}

/** What nesting needs to know beyond the result itself (runQuery fills it in). */
export type Nesting = {
	display: SubitemDisplay
	/** A row's parent row, or null (parentId). Asked often: keep it a lookup. */
	parentOf: (row: string) => string | null
	/** Parents whose sub-items show. */
	open: (row: string) => boolean
	/** The rows that passed the filters and the search, sorted, each once (before grouping). */
	matched: string[]
	/** The rows the view holds before the reader's filter and search: what a parent's sub-items are counted from. */
	inView: string[]
	/** Whether a parent the filters leave out is shown, greyed, above a sub-item that passes: a table or list that isn't grouped. */
	parents: boolean
	/** Whether a group left with no rows of its own (all of them sit under parents elsewhere) still shows, as the view's empty groups do. */
	keepEmpty: boolean
}

/** A query result with its rows (and each group's) nested, flattened or with sub-items left out. */
export function nestResult(r: QueryResult, n: Nesting): QueryResult {
	if (n.display === 'flattened') return r
	const { parentOf } = n
	const emptied = (was: RowGroup, rows: string[]) => !rows.length && was.rows.length > 0 && !n.keepEmpty

	if (n.display === 'hidden') {
		const top = (row: string) => {
			const p = parentOf(row)
			return !p || p === row
		}
		if (!r.groups) return { ...r, rows: r.rows.filter(top) }
		const groups = r.groups.flatMap((g) => {
			const rows = g.rows.filter(top)
			return emptied(g, rows) ? [] : [{ ...g, rows }]
		})
		return { ...r, groups, rows: groups.flatMap((g) => g.rows) }
	}

	const depth: Record<string, number> = {}
	const subitems: Record<string, SubitemCount> = {}
	const dim: Record<string, true> = {}

	// The rows to nest: those that matched and, when the view shows them, the parents the filters
	// left out, each just before its first sub-item that matched.
	let list = n.matched
	const have = new Set(list)
	if (n.parents) {
		const inView = new Set(n.inView)
		const out: string[] = []
		for (const row of list) {
			let p = parentOf(row)
			if (p && p !== row && !have.has(p) && inView.has(p)) {
				const chain: string[] = []
				const seen = new Set([row])
				for (; p && !have.has(p) && !seen.has(p) && inView.has(p); p = parentOf(p)) {
					chain.push(p)
					seen.add(p)
				}
				for (let i = chain.length - 1; i >= 0; i--) {
					have.add(chain[i])
					dim[chain[i]] = true
					out.push(chain[i])
				}
			}
			out.push(row)
		}
		list = out
	}

	/** The parent a row sits under here: one that shows too. */
	const under = (row: string) => {
		const p = parentOf(row)
		return p && p !== row && have.has(p) ? p : null
	}
	const children = new Map<string, string[]>()
	for (const row of list) {
		const p = under(row)
		if (!p) continue
		const kids = children.get(p)
		if (kids) kids.push(row)
		else children.set(p, [row])
	}

	// Top-level rows: those with no parent here. A row that is its own ancestor is under no such row,
	// so the first of its loop (in the view's order) goes to the top level too, and the rest under it.
	const top = new Set<string>()
	const placed = new Set<string>()
	const place = (from: string) => {
		const stack = [from]
		while (stack.length) {
			const row = stack.pop()!
			if (placed.has(row)) continue
			placed.add(row)
			const kids = children.get(row)
			if (kids) for (const k of kids) if (!placed.has(k)) stack.push(k)
		}
	}
	for (const row of list) {
		if (under(row)) continue
		top.add(row)
		place(row)
	}
	if (placed.size < list.length) {
		for (const row of list) {
			if (placed.has(row)) continue
			top.add(row)
			place(row)
		}
	}

	// A parent's count: its sub-items that show under it, and all it has in the view.
	const totals = new Map<string, number>()
	for (const row of n.inView) {
		const p = parentOf(row)
		if (p && p !== row) totals.set(p, (totals.get(p) ?? 0) + 1)
	}
	for (const row of list) {
		const kids = children.get(row)
		const shown = kids ? kids.reduce((a, k) => a + (top.has(k) ? 0 : 1), 0) : 0
		const total = Math.max(totals.get(row) ?? 0, shown)
		if (total) subitems[row] = { shown, total }
	}

	/** Top-level rows with what's under them: `rows` as drawn (closed parents keep theirs back), `all` with every sub-item and no greyed parent. */
	const lay = (tops: string[]) => {
		const rows: string[] = []
		const all: string[] = []
		const ids: string[] = []
		const depths: number[] = []
		const shows: boolean[] = []
		for (const t of tops) {
			ids.push(t)
			depths.push(0)
			shows.push(true)
			while (ids.length) {
				const row = ids.pop()!
				const d = depths.pop()!
				const show = shows.pop()!
				if (d) depth[row] = d
				if (show) rows.push(row)
				if (!dim[row]) all.push(row)
				const kids = children.get(row)
				if (!kids) continue
				const opened = show && (dim[row] || n.open(row))
				for (let i = kids.length - 1; i >= 0; i--) {
					if (top.has(kids[i])) continue
					ids.push(kids[i])
					depths.push(d + 1)
					shows.push(opened)
				}
			}
		}
		// The two differ when a parent is closed (its sub-items aren't drawn) or greyed (it isn't counted).
		const same = rows.length === all.length && rows.every((row) => !dim[row])
		return { rows, all: same ? undefined : all }
	}

	if (!r.groups) {
		const { rows, all } = lay(list.filter((row) => top.has(row)))
		return { ...r, rows, ...(all ? { all } : {}), depth, subitems, dim }
	}
	const groups = r.groups.flatMap((g): RowGroup[] => {
		const { rows, all } = lay(g.rows.filter((row) => top.has(row)))
		if (emptied(g, rows)) return []
		return [{ ...g, rows, ...(all ? { all, total: all.length } : {}) }]
	})
	const whole = groups.some((g) => g.all) ? { all: groups.flatMap((g) => g.all ?? g.rows) } : {}
	return { ...r, groups, rows: groups.flatMap((g) => g.rows), ...whole, depth, subitems, dim }
}
