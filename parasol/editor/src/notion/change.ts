/**
 * What to send Notion when a page's text goes from `before` to `after`: one search-and-replace over
 * the blocks that differ, so the blocks nobody touched stay the same blocks in Notion (their comments
 * and links to them with them). The replaced text has to be found exactly once in the page, so it
 * takes in the blocks around it until it is. When nothing smaller will do, the whole text is replaced.
 */

/** A change to a page's text, as the body of Notion's `PATCH /v1/pages/{id}/markdown` takes it. */
export type NotionChange =
	| { type: 'update_content'; update_content: { content_updates: { old_str: string; new_str: string }[] } }
	| { type: 'replace_content'; replace_content: { new_str: string } }

/** Whether `part` is in the text more than once. */
const twice = (text: string, part: string) => text.indexOf(part, text.indexOf(part) + 1) >= 0

export function changeFor(old: string[], now: string[]): NotionChange | null {
	const before = old.join('\n\n')
	const after = now.join('\n\n')
	if (before === after) return null
	const whole: NotionChange = { type: 'replace_content', replace_content: { new_str: after } }
	let start = 0
	while (start < old.length && start < now.length && old[start] === now[start]) start++
	let end = 0
	while (end < old.length - start && end < now.length - start && old[old.length - 1 - end] === now[now.length - 1 - end]) end++
	/** The change with `more` of the blocks before and after taken in, or null when it isn't one that Notion can place. */
	const widened = (more: number): NotionChange | null => {
		const [head, tail] = [Math.max(0, start - more), Math.max(0, end - more)]
		const from = old.slice(head, old.length - tail).join('\n\n')
		const to = now.slice(head, now.length - tail).join('\n\n')
		// A block taken away goes with a neighbor, or the blank line that was around it stays.
		return from.trim() && (to || (head === 0 && tail === 0)) && !twice(before, from) ? { type: 'update_content', update_content: { content_updates: [{ old_str: from, new_str: to }] } } : null
	}
	// Text that is there once still is with more around it, so the fewest blocks are found by halving.
	let [least, most] = [0, Math.max(start, end)]
	while (least < most) {
		const half = (least + most) >> 1
		if (widened(half)) most = half
		else least = half + 1
	}
	return widened(least) ?? whole
}
