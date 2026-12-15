/**
 * A board with sub-groups (ViewConfig.subgroup), as plain data: where each of its grid rows sits,
 * and where an arrow key goes. Subgroups.svelte draws it; Board.svelte reads the row count.
 */
import type { Subgroup } from '../core/query'
import { lineStep } from '../parts/line-step'

/**
 * The board's grid rows, numbered as it is read: the column heads' row first, then each sub-group's
 * heading and, while it is open, each open column's cards, its Load more and its New. `heading` is
 * a sub-group's heading row; `first` the row of the first card in a sub-group's column (by sub-group
 * key, then group key).
 */
export function subgroupRows(subgroups: readonly Subgroup[], canAdd: boolean): { heading: Map<string, number>; first: Map<string, Map<string, number>>; count: number } {
	const heading = new Map<string, number>()
	const first = new Map<string, Map<string, number>>()
	let n = 2
	for (const s of subgroups) {
		heading.set(s.key, n++)
		if (s.collapsed) continue
		const cols = new Map<string, number>()
		first.set(s.key, cols)
		for (const g of s.groups) {
			if (g.collapsed) continue
			cols.set(g.key, n)
			n += g.rows.length + (g.more ? 1 : 0) + (canAdd ? 1 : 0)
		}
	}
	return { heading, first, count: n - 1 }
}

/**
 * Where an arrow key goes from a card, the board's own keys kept: ← → to the card beside it in the
 * next column of its sub-group (folded and empty columns skipped), ↓ ↑ down and up its column. At
 * the end of a sub-group's column, ↓ ↑ go on into the same column of the next sub-group that has
 * cards there (folded ones skipped), and stop at the board's last. Undefined when the card isn't drawn.
 */
export function subgroupArrow(subgroups: readonly Subgroup[], from: string, key: string): string | undefined {
	const open = subgroups.filter((s) => !s.collapsed)
	const lines = open.map((s) => s.groups.map((g) => (g.collapsed ? [] : g.rows)))
	const at = lines.findIndex((cols) => cols.some((c) => c.includes(from)))
	if (at < 0) return undefined
	if (key === 'ArrowRight' || key === 'ArrowLeft') return lineStep(lines[at], from, key === 'ArrowRight' ? 1 : -1)
	const by = key === 'ArrowDown' ? 1 : -1
	const col = lines[at].findIndex((c) => c.includes(from))
	const cards = lines[at][col]
	const to = cards.indexOf(from) + by
	if (to >= 0 && to < cards.length) return cards[to]
	for (let s = at + by; s >= 0 && s < lines.length; s += by) {
		const next = lines[s][col]
		if (next?.length) return by > 0 ? next[0] : next[next.length - 1]
	}
	return from
}
