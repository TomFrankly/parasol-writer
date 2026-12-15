import { fixedFrameOf, toFixedFrame } from '@parasolui/ui/overlay'

/** A box in window pixels; width and height are optional. */
export interface WindowBox {
	left: number
	top: number
	width?: number
	height?: number
}

/**
 * An attachment for a `position: fixed` element placed from window pixels (a rect or a caret).
 * Inside an embedder's transform or containment (a demo in a frame) a fixed element is placed
 * against that frame, so the box is moved into it (fixedFrameOf): `{@attach fixedAt(() => box)}`.
 */
export function fixedAt(box: () => WindowBox) {
	return (node: HTMLElement) => {
		const b = box()
		const frame = fixedFrameOf(node.parentElement)
		const at = toFixedFrame(frame, b)
		node.style.left = `${at.left}px`
		node.style.top = `${at.top}px`
		if (b.width !== undefined) node.style.width = `${b.width / frame.scale}px`
		if (b.height !== undefined) node.style.height = `${b.height / frame.scale}px`
	}
}

/** How far a floating editor keeps from the window's edges (px). */
export const WINDOW_MARGIN = 8

/**
 * Where a box `size` big goes when it opens over `over` (both in window pixels): on the value's
 * top-left corner, moved left and up as far as it takes to stay `margin` inside the area it may
 * show in (the window, or the part of a frame the window shows; `left`/`top` default to 0), and
 * never past its left or top edge.
 */
export function placeOver(
	over: { left: number; top: number },
	size: { width: number; height: number },
	view: { left?: number; top?: number; width: number; height: number },
	margin = WINDOW_MARGIN,
): { left: number; top: number } {
	const x = view.left ?? 0
	const y = view.top ?? 0
	return {
		left: Math.max(x + margin, Math.min(over.left, x + view.width - margin - size.width)),
		top: Math.max(y + margin, Math.min(over.top, y + view.height - margin - size.height)),
	}
}

/** The part of the window a fixed element in `frame` can show in: the window, cut to the frame when it has one (a demo's frame clips what's fixed inside it). */
function showArea(frame: ReturnType<typeof fixedFrameOf>, win: Window): { left: number; top: number; width: number; height: number } {
	const w = win.document.documentElement.clientWidth
	const h = win.document.documentElement.clientHeight
	if (!frame.clips || frame.width === undefined || frame.height === undefined) return { left: 0, top: 0, width: w, height: h }
	const left = Math.max(0, frame.left)
	const top = Math.max(0, frame.top)
	const right = Math.min(w, frame.left + frame.width * frame.scale)
	const bottom = Math.min(h, frame.top + frame.height * frame.scale)
	return { left, top, width: Math.max(0, right - left), height: Math.max(0, bottom - top) }
}

/**
 * An attachment for an editor that opens over the value it edits (a cell's or a property's picker):
 * `position: fixed` on its parent's box, so the scrolling or clipped pane it opens in never cuts it
 * off, and moved back inside the window (or the frame it's fixed in) where it would cross an edge (placeOver). It sets
 * `--dv-over-width` to the box's width, for a picker at least as wide as the value, and follows
 * the box as the page scrolls or the window or the editor changes size.
 */
export function floatOver(node: HTMLElement) {
	const box = node.parentElement
	if (!box) return
	const win = node.ownerDocument.defaultView ?? window
	const place = () => {
		const r = box.getBoundingClientRect()
		const frame = fixedFrameOf(box)
		const width = `${r.width / frame.scale}px`
		if (node.style.getPropertyValue('--dv-over-width') !== width) node.style.setProperty('--dv-over-width', width)
		const size = { width: node.offsetWidth * frame.scale, height: node.offsetHeight * frame.scale }
		const at = toFixedFrame(frame, placeOver(r, size, showArea(frame, win)))
		// Only a real move is written, so a size change it makes can't call it again.
		if (node.style.left !== `${at.left}px`) node.style.left = `${at.left}px`
		if (node.style.top !== `${at.top}px`) node.style.top = `${at.top}px`
	}
	place()
	const sized = new ResizeObserver(place)
	sized.observe(node)
	win.addEventListener('scroll', place, { capture: true, passive: true })
	win.addEventListener('resize', place)
	return () => {
		sized.disconnect()
		win.removeEventListener('scroll', place, { capture: true })
		win.removeEventListener('resize', place)
	}
}
