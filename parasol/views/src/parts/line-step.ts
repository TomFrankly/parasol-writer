/** Arrow keys on items laid out in lines, as plain data so any layout can use it. */

/**
 * The item on the line after (1) or before (-1) the one `from` is on, nearest its place along the
 * line (`place`, its index by default), skipping empty lines: the card below in a gallery (lines are
 * rows of cards), the next column on a board (lines are columns), the same weekday next week in a
 * calendar month (lines are weeks, the place a day). `from` itself on the first or last line, as
 * Finder stays put; undefined when `from` is on no line.
 */
export function lineStep<T>(lines: readonly (readonly T[])[], from: T, by: 1 | -1, place: (item: T, i: number) => number = (_, i) => i): T | undefined {
	const at = lines.findIndex((l) => l.includes(from))
	if (at < 0) return undefined
	const p = place(from, lines[at].indexOf(from))
	for (let l = at + by; l >= 0 && l < lines.length; l += by) {
		if (!lines[l].length) continue
		let best = lines[l][0]
		let gap = Infinity
		// The nearest; on a tie the earlier one.
		lines[l].forEach((x, i) => {
			const d = Math.abs(place(x, i) - p)
			if (d < gap) [best, gap] = [x, d]
		})
		return best
	}
	return from
}
