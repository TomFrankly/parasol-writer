/**
 * Which group's heading is held under a view's header as its rows scroll past (flourish
 * 101), and how far the next heading has pushed it up. A layout whose groups are sections (List,
 * Gallery) gets this from CSS sticky alone; the table draws its rows and headings flat and windowed
 * (a long group's own heading isn't drawn once it's far above), so it holds a copy, placed by this.
 *
 * `drawn` is what's drawn, in order: each heading (`head`) and row with its group's key and where
 * its top and bottom are; `line` is where the header ends, `h` the held heading's height.
 */
export type Drawn = { key: string; head: boolean; top: number; bottom: number }

export function stuckGroup(drawn: Drawn[], line: number, h: number): { key: string; shift: number } | null {
	const at = drawn.find((d) => d.bottom > line)
	if (!at) return null
	// Its own heading shows whole where it is: nothing to hold.
	if (at.head && at.top >= line - 0.5) return null
	const next = drawn.find((d) => d.head && d.key !== at.key && d.top > line)
	return { key: at.key, shift: next ? Math.min(0, next.top - line - h) : 0 }
}

/** Reads `drawn` from the elements under `body`: headings carry `data-group-head`, rows `data-group`. */
export function readDrawn(body: HTMLElement): Drawn[] {
	return [...body.querySelectorAll<HTMLElement>('[data-group-head], [data-row-id][data-group]')].map((el) => {
		const r = el.getBoundingClientRect()
		const head = el.dataset.groupHead !== undefined
		return { key: (head ? el.dataset.groupHead : el.dataset.group) ?? '', head, top: r.top, bottom: r.bottom }
	})
}
