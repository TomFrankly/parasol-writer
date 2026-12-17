/**
 * Focus mode's bar for PageShell: the bar
 * over the page slides away and back, and the text never moves.
 *
 * Entering: in one frame the bar leaves the flow where it stands (`data-focus-lifted` on the page),
 * the scroll area grows into its room, and the scroll gets exactly that room as top padding
 * (`--dv-focus-room`), so every line is where it was (measured, and corrected if anything is off).
 * Only then, next frame, does the bar slide up out of sight (`data-focus-hidden`, a transform).
 * Leaving: the bar slides back in first, then returns to the flow in one frame, the text again
 * kept where it was. The slide takes longer for a taller bar: 250 ms for a 46 px bar, 1.5 ms more
 * per px over that, 400 ms at most, and none under reduced motion (the OS's or the app's).
 *
 * While focused, the bar comes back when the pointer is within 24 px of the page's top and stays
 * while it is within 112 px, and it stays while it's hovered, holds focus, or
 * one of its menus or popovers is open (its trigger says so with aria-expanded or data-state,
 * wherever the menu itself is drawn; a pane's toggle with aria-expanded isn't a menu). It never comes back while a block is being dragged.
 *
 * Touch has no pointer to bring near the top, so there it works as a phone browser's own bars do:
 * scrolling up brings the bar back and scrolling down sends it away again, and a tap within 44 px
 * of the top brings it back on a page too short to scroll. The last pointer used decides which.
 *
 * Other parts may come and go with it (`with`: the table of contents rail outside Focus mode); they
 * hold it shown the same way.
 *
 * A bar above the page, outside it (`lead`: its pane's tab bar), goes with it as one block: it leaves
 * the flow too (the page moves up under it, and the text's room is both bars'), and both slide up by
 * the same distance, so they stay joined. Its parent clips it while it's away.
 *
 * The bar may grow or shrink while it's out of the flow (a second bar under it comes or goes, as
 * a shown section's path does): its room, slide time and the text's place follow it.
 *
 * Something else may change the layout as Focus turns on or off (an app folds its sidebar, so the
 * column rewraps): the line nearest 40% down the scroll is kept where it was for a few frames
 * after each switch, until it has been still for three, or the reader scrolls.
 */
import { motionReduced } from '@parasolui/ui/motion'
import { endGutter } from '@parasolui/ui/scroll-area'

/** The reveal bands, px from the page's top. */
export const REVEAL_PX = 24
export const PERSIST_PX = 112
/** On touch: a tap this near the page's top brings the bar back, and a scroll this far turns it. */
export const TOUCH_REVEAL_PX = 44
export const TOUCH_SCROLL_PX = 8

/** How long the bar takes to slide, for a bar `height` px tall: 250 ms at 46 px, +1.5 ms a px, 400 ms at most. */
export function slideDuration(height: number, reduced = false): number {
	if (reduced) return 0
	return Math.round(Math.min(400, 250 + Math.max(0, height - 46) * 1.5))
}

/** The class the editor's block drag puts on the body while it runs (block-handles/drag.ts). */
const DRAGGING = 'drag-drop-active'
/**
 * A control in the bar whose menu or popover is open now. Only a popup's trigger (aria-haspopup):
 * a toggle that says a pane beside the page is open (aria-expanded alone) doesn't hold the bar.
 */
const OPEN_MENU = '[aria-haspopup]:not([aria-haspopup="false"])[aria-expanded="true"], [data-state="open"]'

const nextFrame = (f: () => void): number => (typeof requestAnimationFrame === 'function' ? requestAnimationFrame(f) : (setTimeout(f, 16) as unknown as number))
const cancelFrame = (id: number) => (typeof cancelAnimationFrame === 'function' ? cancelAnimationFrame(id) : clearTimeout(id))

/**
 * Keeps a line of a scroll area where it is on screen across a layout change: `mark()` picks the
 * line nearest `at` (a share of the scroll's height) and notes its top; `restore()` scrolls so it's
 * back there. `follow()` restores each frame until the line has stayed put for three frames (at
 * most `frames` frames), or the reader scrolls.
 */
export class ReadingPosition {
	private line: Element | null = null
	private top = 0
	private frame = 0
	private stop: (() => void) | null = null

	constructor(
		private scroll: HTMLElement,
		private at = 0.4,
	) {}

	/** The lines to choose from: the editor's blocks, else the scroll's own children. */
	private lines(): Element[] {
		const doc = this.scroll.querySelector('.ProseMirror')
		const blocks = doc ? [...doc.children] : []
		const title = this.scroll.querySelector('.dv-title-field')
		return title ? [title, ...blocks] : blocks.length ? blocks : [...this.scroll.children]
	}

	/** Picks the line at the mark and notes where it is. */
	mark() {
		const box = this.scroll.getBoundingClientRect()
		const y = box.top + box.height * this.at
		const lines = this.lines()
		// In page order: the last one starting above the mark (a binary search; a page has thousands).
		let lo = 0
		let hi = lines.length - 1
		let found = lines.length ? 0 : -1
		while (lo <= hi) {
			const mid = (lo + hi) >> 1
			if (lines[mid].getBoundingClientRect().top <= y) {
				found = mid
				lo = mid + 1
			} else hi = mid - 1
		}
		this.line = found >= 0 ? lines[found] : null
		this.top = this.line ? this.line.getBoundingClientRect().top : 0
	}

	/** Scrolls so the line is where it was; how far it had moved (screen px). */
	restore(): number {
		const line = this.line
		if (!line?.isConnected) return 0
		const moved = line.getBoundingClientRect().top - this.top
		if (Math.abs(moved) < 0.5) return 0
		// Screen px to the scroll's own (a zoomed or scaled page).
		const scale = this.scroll.offsetHeight ? this.scroll.getBoundingClientRect().height / this.scroll.offsetHeight : 1
		this.scroll.scrollTop += moved / (scale || 1)
		return moved
	}

	/** Whether it is still putting the line back (the scroll it makes then isn't the reader's). */
	get following() {
		return this.frame !== 0
	}

	/** Restores every frame until the line stays put for three, `frames` at most, or the reader scrolls. */
	follow(frames = 20) {
		this.cancel()
		let left = frames
		let still = 0
		const off = () => this.cancel()
		const win = this.scroll.ownerDocument.defaultView
		this.scroll.addEventListener('wheel', off, { passive: true })
		this.scroll.addEventListener('touchmove', off, { passive: true })
		win?.addEventListener('keydown', off, true)
		this.stop = () => {
			this.scroll.removeEventListener('wheel', off)
			this.scroll.removeEventListener('touchmove', off)
			win?.removeEventListener('keydown', off, true)
		}
		const step = () => {
			this.frame = 0
			still = Math.abs(this.restore()) < 0.5 ? still + 1 : 0
			if (still >= 3 || --left <= 0) return this.cancel()
			this.frame = nextFrame(step)
		}
		this.frame = nextFrame(step)
	}

	cancel() {
		if (this.frame) cancelFrame(this.frame)
		this.frame = 0
		this.stop?.()
		this.stop = null
	}
}

export type FocusBarsParts = {
	/** The page: it carries the attributes and the variables. */
	page: HTMLElement
	/** The bar over the page. */
	bar: HTMLElement
	/** The page's scroll. */
	scroll: HTMLElement
	/**
	 * What else comes and goes with the bar (the page's table of contents rail, which hides with it
	 * outside Focus mode): pointing at it or focus in it keeps the bar shown, as the bar's own do.
	 * Read each time, so a part that comes and goes is followed.
	 */
	with?: () => (HTMLElement | null | undefined)[]
	/** A bar just above the page, outside it (its pane's tab bar), that slides with the bar, joined to it. Read as Focus turns on. */
	lead?: () => HTMLElement | null | undefined
}

export class FocusBars {
	private on = false
	/** The bar is out of the flow (from entering until it has slid back in after leaving). */
	private lifted = false
	private shown = true
	private duration = 0
	private leaving = 0
	private frame = 0
	private lastY: number | null = null
	/** The last pointer was a finger: the scroll, not the pointer's place, shows the bar. */
	private touch = false
	/** On touch, whether the reader has called the bar back (scrolled up, or tapped the top). */
	private pulled = false
	private lastTop = 0
	private menus: MutationObserver | null = null
	private drags: MutationObserver | null = null
	private sizes: ResizeObserver | null = null
	private position: ReadingPosition
	/** The lead bar while it's out of the flow, and its parent's overflow before it was clipped. */
	private leadEl: HTMLElement | null = null
	private leadClip = ''
	private roomPx = 0

	constructor(private parts: FocusBarsParts) {
		this.position = new ReadingPosition(parts.scroll)
	}

	/** Focus mode on or off. */
	set(on: boolean) {
		if (on === this.on) return
		this.on = on
		if (on) this.enter()
		else this.leave()
	}

	/** Whether the bar is out of sight now (for tests). */
	get hidden() {
		return this.lifted && !this.shown
	}

	destroy() {
		this.position.cancel()
		if (this.frame) cancelFrame(this.frame)
		clearTimeout(this.leaving)
		if (this.lifted) this.drop(false)
	}

	private enter() {
		const { page, bar, scroll } = this.parts
		clearTimeout(this.leaving)
		this.leaving = 0
		this.position.mark()
		if (!this.lifted) {
			this.liftLead()
			this.room(this.height())
			page.style.setProperty('--dv-focus-scrollbar', `${endGutter(scroll)}px`)
			page.setAttribute('data-focus-lifted', '')
			this.lifted = true
			// Out of the flow, the scroll grew by the bar's room and is padded by as much: put right anything that still moved.
			this.position.restore()
			this.listen(true)
		}
		this.position.follow()
		this.pulled = false
		this.lastTop = scroll.scrollTop
		// Next frame (the bar painted where it stood), it slides away, unless the pointer or the focus keeps it.
		this.shown = true
		this.paint()
		if (this.frame) cancelFrame(this.frame)
		this.frame = nextFrame(() => {
			this.frame = 0
			this.shown = false
			this.paint()
			this.sync()
		})
	}

	private leave() {
		if (this.frame) cancelFrame(this.frame)
		this.frame = 0
		if (!this.lifted) return
		this.position.mark()
		this.position.follow(20 + Math.ceil(this.duration / 16))
		// Slide back in, then return to the flow.
		this.shown = true
		this.paint()
		const done = () => {
			this.leaving = 0
			if (!this.on) this.drop(true)
		}
		if (this.duration) this.leaving = window.setTimeout(done, this.duration + 30)
		else done()
	}

	/** The bars' height together: the page's, and the lead's while it's lifted. */
	private height() {
		return this.parts.bar.offsetHeight + (this.leadEl?.offsetHeight ?? 0)
	}

	/** The lead bar out of the flow: the page moves up under it, and it sits over the page's top. */
	private liftLead() {
		const lead = this.parts.lead?.()
		if (!lead || !lead.offsetHeight) return
		const { page } = this.parts
		this.leadEl = lead
		const h = lead.offsetHeight
		page.style.setProperty('--dv-focus-lead', `${h}px`)
		lead.style.marginBottom = `${-h}px`
		lead.style.zIndex = '7'
		// It slides over the text: a see-through bar takes the page's fill.
		const fill = getComputedStyle(lead).backgroundColor
		// (Computed: `transparent`, or a color whose alpha is 0.)
		if (fill === 'transparent' || /,\s*0\)$/.test(fill)) lead.style.background = 'var(--parasol-pane-fill, var(--background))'
		const parent = lead.parentElement
		if (parent) {
			this.leadClip = parent.style.overflow
			parent.style.overflow = 'clip'
		}
	}

	private dropLead() {
		const lead = this.leadEl
		if (!lead) return
		this.leadEl = null
		for (const v of ['margin-bottom', 'z-index', 'transition', 'transform', 'background']) lead.style.removeProperty(v)
		if (lead.parentElement) lead.parentElement.style.overflow = this.leadClip
		this.parts.page.style.removeProperty('--dv-focus-lead')
	}

	/** The bar's room over the text, and its slide time for that height. */
	private room(height: number) {
		const { page } = this.parts
		this.duration = slideDuration(height, motionReduced(page.ownerDocument))
		page.style.setProperty('--dv-focus-room', `${height}px`)
		page.style.setProperty('--dv-focus-slide', `${this.duration}ms`)
		// The lead is outside the page, so it doesn't see the page's variables: it gets the values.
		this.roomPx = height
		if (this.leadEl) this.leadEl.style.transition = `transform ${this.duration}ms ease`
	}

	/** The bar grew or shrank while out of the flow: its room follows, the text kept where it is. */
	private resized = () => {
		if (!this.lifted) return
		const height = this.height()
		if (`${height}px` === this.parts.page.style.getPropertyValue('--dv-focus-room')) return
		this.position.mark()
		if (this.leadEl) {
			const h = this.leadEl.offsetHeight
			this.parts.page.style.setProperty('--dv-focus-lead', `${h}px`)
			this.leadEl.style.marginBottom = `${-h}px`
		}
		this.room(height)
		this.paint()
		this.position.restore()
	}

	/** The bar back in the flow, the text kept where it is. */
	private drop(keep: boolean) {
		const { page } = this.parts
		if (keep) this.position.mark()
		this.listen(false)
		this.dropLead()
		page.removeAttribute('data-focus-lifted')
		page.removeAttribute('data-focus-hidden')
		for (const v of ['--dv-focus-room', '--dv-focus-slide', '--dv-focus-scrollbar']) page.style.removeProperty(v)
		this.lifted = false
		this.shown = true
		if (keep) this.position.restore()
	}

	private paint() {
		const hidden = this.lifted && !this.shown
		this.parts.page.toggleAttribute('data-focus-hidden', hidden)
		// The lead goes up as far as the page's bar does, so the two move as one.
		if (this.leadEl) this.leadEl.style.transform = hidden ? `translateY(${-this.roomPx}px)` : ''
	}

	/** Whether something keeps the bar shown: the pointer on it (or on what comes with it), the focus in it, or one of its menus open. */
	private held(): boolean {
		const { bar } = this.parts
		const doc = bar.ownerDocument
		const parts = [bar, this.leadEl, ...(this.parts.with?.() ?? [])].filter((x): x is HTMLElement => !!x)
		return parts.some((el) => el.matches(':hover') || el.contains(doc.activeElement) || !!el.querySelector(OPEN_MENU))
	}

	private sync() {
		if (!this.on || !this.lifted || this.leaving) return
		const { page } = this.parts
		const doc = page.ownerDocument
		let next: boolean
		if (doc.body.classList.contains(DRAGGING)) next = false
		else if (this.held()) next = true
		else if (this.touch) next = this.pulled
		else if (this.lastY === null) next = false
		else {
			const box = page.getBoundingClientRect()
			const scale = page.offsetHeight ? box.height / page.offsetHeight : 1
			const y = this.lastY - box.top
			next = y >= 0 && y <= (this.shown ? PERSIST_PX : REVEAL_PX) * scale
		}
		if (next === this.shown) return
		this.shown = next
		this.paint()
	}

	private onPointer = (e: PointerEvent) => {
		// A finger's place says nothing (it's on the text); a mouse or pen moving takes over again.
		if (e.pointerType === 'touch') return
		this.touch = false
		this.lastY = e.clientY
		this.sync()
	}
	private onDown = (e: PointerEvent) => {
		if (e.pointerType !== 'touch') return
		this.touch = true
		const { page } = this.parts
		const box = page.getBoundingClientRect()
		const scale = page.offsetHeight ? box.height / page.offsetHeight : 1
		const y = e.clientY - box.top
		if (y >= 0 && y <= TOUCH_REVEAL_PX * scale) this.pulled = true
		this.sync()
	}
	private onScroll = () => {
		const top = this.parts.scroll.scrollTop
		const moved = top - this.lastTop
		if (Math.abs(moved) < TOUCH_SCROLL_PX) return
		this.lastTop = top
		if (!this.touch || this.position.following) return
		this.pulled = moved < 0
		this.sync()
	}
	private onLeave = () => {
		this.lastY = null
		this.sync()
	}
	private onFocus = () => queueMicrotask(() => this.sync())

	private listen(on: boolean) {
		const { page, bar } = this.parts
		const doc = page.ownerDocument
		const method = on ? 'addEventListener' : 'removeEventListener'
		// The whole document: a menu drawn outside the page still moves the pointer.
		doc[method]('pointermove', this.onPointer as EventListener, { passive: true } as AddEventListenerOptions)
		doc.documentElement[method]('pointerleave', this.onLeave)
		doc[method]('pointerdown', this.onDown as EventListener, { passive: true, capture: true } as AddEventListenerOptions)
		this.parts.scroll[method]('scroll', this.onScroll, { passive: true } as AddEventListenerOptions)
		page[method]('focusin', this.onFocus)
		page[method]('focusout', this.onFocus)
		this.menus?.disconnect()
		this.menus = null
		this.sizes?.disconnect()
		this.sizes = null
		if (on && typeof ResizeObserver === 'function') {
			this.sizes = new ResizeObserver(this.resized)
			this.sizes.observe(bar)
			if (this.leadEl) this.sizes.observe(this.leadEl)
		}
		if (on && typeof MutationObserver === 'function') {
			// A menu opened or closed from the bar: its trigger's aria-expanded / data-state changed.
			this.menus = new MutationObserver(() => this.sync())
			this.menus.observe(bar, { subtree: true, attributes: true, attributeFilter: ['aria-expanded', 'data-state'] })
			if (this.leadEl) this.menus.observe(this.leadEl, { subtree: true, attributes: true, attributeFilter: ['aria-expanded', 'data-state'] })
			this.drags = new MutationObserver(() => this.sync())
			this.drags.observe(doc.body, { attributes: true, attributeFilter: ['class'] })
		} else {
			this.drags?.disconnect()
			this.drags = null
		}
	}
}

