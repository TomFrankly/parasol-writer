/** Where the main area was before the Sidebar changed width: its edges in window pixels. */
export type Edges = { left: number; right: number }

/**
 * The main area follows the Sidebar's edge as the Sidebar opens or collapses. Its content is laid
 * out once at its new size and stays put: what sits against its far edge (an end pane, a toolbar's
 * last button) never moves. Only its near edge moves, a clip following the Sidebar's visible edge.
 * When the main area gets narrower it keeps its old near edge for the motion's length (a negative
 * start margin paid back by as much start padding, so its content's box doesn't change), so no
 * window shows between the two. The card's edge layer (look.css `::after`) is scaled from the far
 * edge to stay on the clip. Paint and compositing only; one layout at each end.
 *
 * Returns a stop that ends the motion at once and puts the main area back.
 */
export function followSidebar(main: HTMLElement, was: Edges, options: { duration: number; easing: string }): () => void {
	const none = () => {}
	const now = main.getBoundingClientRect()
	const style = getComputedStyle(main)
	const rtl = style.direction === 'rtl'
	// Window pixels to the main area's own (an embedder may scale the shell).
	const k = main.offsetWidth ? now.width / main.offsetWidth : 1
	// > 0: the near edge moved toward the far one (the Sidebar opened).
	const moved = (rtl ? was.right - now.right : now.left - was.left) / k
	if (Math.abs(moved) < 0.5 || !k) return none
	const put = [main.style.marginInlineStart, main.style.paddingInlineStart] as const
	if (moved > 0) {
		main.style.marginInlineStart = `${parseFloat(style.marginInlineStart) - moved}px`
		main.style.paddingInlineStart = `${parseFloat(style.paddingInlineStart) + moved}px`
	}
	const wide = main.offsetWidth
	const from = moved > 0 ? 0 : -moved
	const to = moved > 0 ? moved : 0
	// The card's own corners, so the clip keeps them (Inset's far corners are square).
	const corners = [style.borderTopLeftRadius, style.borderTopRightRadius, style.borderBottomRightRadius, style.borderBottomLeftRadius]
	const round = `round ${corners.map((c) => c || '0px').join(' ')}`
	const clip = (x: number) => (rtl ? `inset(0 ${x}px 0 0 ${round})` : `inset(0 0 0 ${x}px ${round})`)
	const origin = rtl ? 'left center' : 'right center'
	const timing = { duration: options.duration, easing: options.easing }
	const motions = [
		main.animate([{ clipPath: clip(from) }, { clipPath: clip(to) }], timing),
		main.animate(
			[
				{ scale: `${(wide - from) / wide} 1`, transformOrigin: origin },
				{ scale: `${(wide - to) / wide} 1`, transformOrigin: origin },
			],
			{ ...timing, pseudoElement: '::after' },
		),
	]
	let done = false
	const stop = () => {
		if (done) return
		done = true
		for (const m of motions) m.cancel()
		main.style.marginInlineStart = put[0]
		main.style.paddingInlineStart = put[1]
	}
	motions[0]!.finished.then(stop, stop)
	return stop
}
