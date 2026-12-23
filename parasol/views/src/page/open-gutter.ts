/**
 * While everything on a page fits, its scroll has no scrollbar, but the gutter kept for one
 * (`scrollbar-gutter: stable`) is still a strip nothing can draw in: a cover stops short of the
 * pane's end edge with blank page beside it. This marks the scroll `data-gutter-open` while its
 * content fits, and PageShell's CSS then keeps the same room as padding, which the cover can bleed
 * into. The column's width is the same both ways, so nothing moves as a page starts to scroll.
 *
 *   <div class="dv-scroll" {@attach gutterVariable()} {@attach openGutter}>
 */
export function openGutter(el: HTMLElement) {
	const set = () => el.toggleAttribute('data-gutter-open', el.scrollHeight <= el.clientHeight)
	const sizes = new ResizeObserver(set)
	const watch = () => {
		sizes.disconnect()
		sizes.observe(el)
		for (const child of el.children) sizes.observe(child)
	}
	watch()
	set()
	// A cover or a tab's body added or taken away.
	const children = new MutationObserver(watch)
	children.observe(el, { childList: true })
	return () => {
		sizes.disconnect()
		children.disconnect()
		el.removeAttribute('data-gutter-open')
	}
}
