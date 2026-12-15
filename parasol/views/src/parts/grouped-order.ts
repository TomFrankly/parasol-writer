import type { RowGroup } from '../core'
import { placeInGroup } from '../core/group-places'

/**
 * A grouped table's or list's items by place, for RowWindow's `positional` while its rows come in
 * parts: each group's heading, its rows (none while it's folded), then the lines after them (Load
 * more, New). Only the groups are walked, and an item is worked out when it's drawn, so a part
 * costs the groups and what's on the screen, never every row.
 */
export class GroupedOrder {
	/** How many items there are. */
	readonly count: number
	/** Each group's heading's place: its rows follow it. */
	readonly #heads: number[]
	#byKey: Map<string, number> | null = null

	constructor(
		readonly groups: readonly RowGroup[],
		/** How many lines follow a group's rows. */
		readonly after: (g: RowGroup) => number = () => 0,
	) {
		let n = 0
		this.#heads = groups.map((g) => {
			const at = n
			n += 1 + rowsOf(g).length + after(g)
			return at
		})
		this.count = n
	}

	/** Group k's heading's place. */
	head(k: number): number {
		return this.#heads[k]
	}

	/** Which group has this key, -1 when none. */
	group(key: string): number {
		this.#byKey ??= new Map(this.groups.map((g, k) => [g.key, k]))
		return this.#byKey.get(key) ?? -1
	}

	/** What's at place i: group k's heading (j = -1), its row j, or a line after its rows (j from its rows' count up). */
	at(i: number): { k: number; j: number } {
		const h = this.#heads
		let lo = 0
		let hi = h.length - 1
		while (lo < hi) {
			const mid = (lo + hi + 1) >> 1
			if (h[mid] <= i) lo = mid
			else hi = mid - 1
		}
		return { k: lo, j: i - h[lo] - 1 }
	}

	/** Where row `id` shows in group k, -1 when it isn't there. At once, not a look through the group (placeInGroup). */
	rowIn(k: number, id: string): number {
		const g = this.groups[k]
		const j = g && !g.collapsed ? placeInGroup(g.rows, id) : -1
		return j < 0 ? -1 : this.#heads[k] + 1 + j
	}

	/** The group row `id` first shows in, -1 when it shows in none. */
	firstGroupOf(id: string): number {
		for (let k = 0; k < this.groups.length; k++) if (this.rowIn(k, id) >= 0) return k
		return -1
	}

	/** The items another height than a row: each heading, and the lines after a group's rows. */
	odd(head: number, line: (g: RowGroup, j: number) => number): [number, number][] {
		const out: [number, number][] = []
		this.groups.forEach((g, k) => {
			const at = this.#heads[k]
			out.push([at, head])
			const n = rowsOf(g).length
			for (let j = 0; j < this.after(g); j++) out.push([at + 1 + n + j, line(g, j)])
		})
		return out
	}
}

/** The rows a group shows: none while it's folded. */
export const rowsOf = (g: RowGroup): readonly string[] => (g.collapsed ? [] : g.rows)
