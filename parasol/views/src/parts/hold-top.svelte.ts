import { untrack } from 'svelte'
import type { RowWindow } from '@parasolui/ui/list'
import type { ViewModel } from '../view-model.svelte'

/**
 * While rows come in parts (DataSource `loading`), a part sorted in above the screen would push
 * the rows on it down, a part at a time: the row at the top of the screen is put back where it
 * was after each. `under` is how much of the top the layout covers (a sticky header), so the row
 * held is the first one seen, not one behind the header: a part sorted in just after a hidden row
 * would push every row seen down. Scrolled to the very top, new rows above show. Call as a layout
 * is made.
 */
export function holdTopWhileFilling(model: () => ViewModel, win: Pick<RowWindow<{ key: string }>, 'scrollTop' | 'topKey' | 'toKey'>, under: () => number = () => 0) {
	let top: { key: string; into: number } | null = null
	// Before the new order is drawn: back to the row that was at the top.
	$effect.pre(() => {
		void model().order
		const t = top
		if (t) untrack(() => win.toKey(t.key, t.into))
	})
	// After each scroll and each part: the row at the top now.
	$effect(() => {
		void win.scrollTop
		const vm = model()
		void vm.order
		top = vm.filling ? untrack(() => win.topKey(under())) : null
	})
}

/**
 * How far past the screen a layout draws while rows come in parts (px), in place of the window's
 * overscan (600). Each part redraws the rows drawn, those past the screen as much as those on it:
 * scrolled down a sorted table, the 600 px past it were most of what each part cost to paint.
 */
const FILLING_OVERSCAN = 200
/**
 * What a frame of letting the rest out may cost once the rows are in (ms), what any frame costs
 * there included: under a long task (50 ms), with room.
 */
const LET_OUT_MS = 30
/**
 * What a step may add to a frame where the frame alone costs about LET_OUT_MS or more (a slow CPU),
 * in ms: a board's cards cost far more a px than a table's rows, and a fixed least step in px was
 * 50 to 70 ms of new cards a frame there.
 */
const LET_OUT_SPARE = 12
/** The first step (px past the screen on each side), before what a px costs is known, and the least one. */
const LET_OUT_FIRST = 40
const LET_OUT_LEAST = 8
/** How many times the last step the next may be. */
const LET_OUT_GROWTH = 4

/**
 * For RowWindow's `windowed` and `overscanNow`: while rows come in parts, only the items near the
 * screen, FILLING_OVERSCAN past it, whatever their count, as each part would otherwise draw and
 * repaint every item of a short layout (a search's first matches) and every row far past the screen.
 * Once they're all in, the layout draws the rest a step a frame until it draws what it would have
 * (its overscan, or every item of a short layout), not all of it in one long frame. A frame there
 * costs something before it draws a row (the layout's style, layout and paint, which grow with what
 * it draws), so the steps are sized from two things timed: a frame with no step (the one after the
 * frame the rows' last classes leave in), and then each step's frame past it, per px. Each step
 * then costs about LET_OUT_MS with that frame; where a frame alone costs that much (a slow CPU),
 * LET_OUT_SPARE past it. What a px costs is all the steps' cost over all their px, as one step may
 * cross no card's edge and the next several. A fixed number of items a frame was 100 ms and more
 * on a slow CPU, and sizing by the whole frame alone took the least step forever there. `easing()` says the rest are being let out.
 * Call as a layout is made, before its window.
 */
export function windowWhileFilling(model: () => ViewModel, win: () => Pick<RowWindow<{ key: string }>, 'range' | 'count' | 'threshold' | 'overscan'>): { windowed: () => boolean; overscan: () => number | null; easing: () => boolean } {
	let easing = $state(false)
	let margin = $state(FILLING_OVERSCAN)
	$effect(() => {
		if (model().filling) {
			easing = true
			margin = FILLING_OVERSCAN
			return
		}
		if (!untrack(() => easing)) return
		const w = win()
		let frame = 0
		let frames = 0
		let last = 0
		let step = 0
		/** What a frame costs with no step in it (ms), and each px a step adds to it, once timed. */
		let fixed: number | null = null
		let perPx: number | null = null
		/** The steps' px and what they added to their frames past `fixed` (ms), all of them: one step can cross no card's edge, the next several. */
		let px = 0
		let added = 0
		const go = (now: number) => {
			const spent = now - last
			last = now
			frames++
			// The first frame's own drawing is the loading classes leaving: not timed. The next has no step: what any frame costs.
			if (frames <= 2) {
				frame = requestAnimationFrame(go)
				return
			}
			if (fixed === null) fixed = spent
			else {
				px += 2 * step
				added += Math.max(0, spent - fixed)
				perPx = Math.max(0.001, added / px)
			}
			const r = w.range
			const at = untrack(() => margin)
			if ((r.start === 0 && r.end >= w.count) || (w.count > w.threshold && at >= w.overscan)) {
				easing = false
				return
			}
			step = perPx === null ? LET_OUT_FIRST : Math.max(LET_OUT_LEAST, Math.min(LET_OUT_GROWTH * step, Math.max(LET_OUT_MS - fixed, LET_OUT_SPARE) / (2 * perPx)))
			margin = Math.min(at + step, w.count > w.threshold ? w.overscan : Infinity)
			step = Math.max(1, margin - at)
			frame = requestAnimationFrame(go)
		}
		frame = requestAnimationFrame(go)
		return () => cancelAnimationFrame(frame)
	})
	return {
		windowed: () => model().filling || easing,
		overscan: () => (model().filling || easing ? margin : null),
		easing: () => !model().filling && easing,
	}
}
