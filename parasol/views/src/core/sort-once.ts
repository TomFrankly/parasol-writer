/**
 * Sort once: puts rows in an order a sort gives, as their own order (the source's), instead of
 * sorting the view. Each set of rows is sorted into the places its rows already hold, so rows
 * outside the sets (another group, another parent's sub-items, rows a filter hides) don't move.
 * Pure: the view model writes the order (ViewModel.sortOnce).
 */
export function sortIntoPlace(order: string[], sets: string[][], compare: (a: string, b: string) => number): string[] {
	const out = [...order]
	const at = new Map(order.map((r, i) => [r, i]))
	for (const set of sets) {
		const rows = set.filter((r) => at.has(r))
		const slots = rows.map((r) => at.get(r)!).sort((a, b) => a - b)
		const sorted = [...rows].sort(compare)
		slots.forEach((slot, i) => (out[slot] = sorted[i]))
	}
	return out
}
