/**
 * The scrollbar's room on a scroller's end side, in pixels. With `scrollbar-gutter: stable both-edges`
 * the room between the scroller's border and its content is split equally between the two sides, so
 * only half of it is the scrollbar's; otherwise it all is.
 * For laying something over the scroller that stops short of its scrollbar (a contents rail, a fade).
 */
export function endGutter(el: HTMLElement): number {
	const style = getComputedStyle(el)
	const room = el.offsetWidth - el.clientWidth - (parseFloat(style.borderLeftWidth) || 0) - (parseFloat(style.borderRightWidth) || 0)
	return Math.max(0, /both-edges/.test(style.scrollbarGutter ?? '') ? room / 2 : room)
}

/**
 * An attachment that keeps `name` (a CSS variable, `--parasol-end-gutter` by default) on a scroller
 * (or on `target`, an element round it, when the scroller's own `style` is set from markup, which
 * would overwrite it) set to its scrollbar's room, `endGutter(el)` in pixels: the width of a classic scrollbar's gutter,
 * 0 with overlay scrollbars. A centered scroll (PageShell's) keeps the gutter on its end side only
 * (`scrollbar-gutter: stable`) and pads its start side by this much, so its column sits in the middle
 * of the pane, while a full-bleed child (a cover) takes the padding back with a negative margin and
 * reaches the scroller's start edge. Both-edges room can't do that: nothing draws in a gutter.
 */
export function gutterVariable(name = '--parasol-end-gutter', target?: HTMLElement | null) {
	return (el: HTMLElement) => {
		const on = target ?? el
		let last = ''
		const set = () => {
			const px = `${endGutter(el)}px`
			if (px !== last) on.style.setProperty(name, (last = px))
		}
		set()
		// Its content box narrows or widens whenever the gutter does (a resize, or the system's
		// scrollbar style changing); setting the same value again changes nothing, so it settles.
		const ro = new ResizeObserver(set)
		ro.observe(el)
		return () => {
			ro.disconnect()
			on.style.removeProperty(name)
		}
	}
}
