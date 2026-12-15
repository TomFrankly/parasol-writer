/**
 * Rule 58's test, for any repo's toolbars: sweep a bar from wide to narrow and back, and
 * at each width check that it is still one line, nothing in it is cut off and nothing overlaps
 * its neighbour. It drives Playwright but imports nothing, so a repo without Parasol UI can copy it.
 *
 *   import { sweepBar } from '@parasolui/checks/bar-sweep'
 *   const { bad, seen } = await sweepBar(page, { bar: page.getByTestId('toolbar'), host: page.getByTestId('pane') })
 *   expect(bad, seen.join(' ')).toEqual([])
 *
 * `host` is what gets resized (the bar's pane, or the bar itself): its inline width is set to each
 * width in turn. `parts` picks the bar's parts (default: its children, and their children when a
 * child is only a group); `step` reads the bar's form for the log (fitBar bars set `data-step`).
 */

/**
 * @param {any} page Playwright Page
 * @param {{ bar: any, host: any, from?: number, to?: number, by?: number, parts?: string, maxHeight?: number }} opts
 * @returns {Promise<{ bad: string[], seen: string[] }>}
 */
export async function sweepBar(page, { bar, host, from = 1220, to = 320, by = 20, parts = ':scope > *', maxHeight }) {
	const widths = []
	for (let w = from; w >= to; w -= by) widths.push(w)
	// Back up again: a bar must also step back to its larger forms.
	widths.push(Math.round((from + to) / 2), from)
	const tall = maxHeight ?? (await bar.evaluate((el) => el.getBoundingClientRect().height)) + 1
	const seen = []
	const bad = []
	for (const w of widths) {
		await host.evaluate((el, width) => {
			el.style.flex = 'none'
			el.style.width = `${width}px`
		}, w)
		// Bars refit when the browser reports their new size, before the next paint.
		await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
		const f = await bar.evaluate((el, sel) => {
			const visible = (p) => getComputedStyle(p).visibility !== 'hidden' && p.getClientRects().length > 0
			const groups = [...el.querySelectorAll(sel)].filter(visible)
			// A part that only groups others (no box of its own worth checking) is read through to its children.
			const leaves = groups.flatMap((p) => (getComputedStyle(p).display === 'contents' ? [...p.children].filter(visible) : [p]))
			const box = el.getBoundingClientRect()
			const rects = leaves.map((p) => p.getBoundingClientRect()).sort((a, b) => a.left - b.left)
			let overlap = 0
			for (let i = 1; i < rects.length; i++) overlap = Math.max(overlap, rects[i - 1].right - rects[i].left)
			return {
				width: Math.round(box.width),
				height: Math.round(box.height),
				spill: Math.round(Math.max(0, ...rects.map((r) => r.right - box.right), ...rects.map((r) => box.left - r.left))),
				overlap: Math.round(overlap),
				step: el.getAttribute('data-step'),
			}
		}, parts)
		seen.push(`${f.width}${f.step === null ? '' : '/' + f.step}${f.overlap > 0 ? '!' + f.overlap : ''}`)
		if (f.spill > 0 || f.overlap > 0 || f.height > tall) bad.push(`${w}px: spill ${f.spill}, overlap ${f.overlap}, height ${f.height}`)
	}
	return { bad, seen }
}
