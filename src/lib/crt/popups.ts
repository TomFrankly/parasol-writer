/**
 * The menus, bars and tooltips the page opens, on the glass with it. The kit draws them outside the page
 * (in the shell's layer, at its root or in the body), so this watches those places, takes the ones this
 * page opened, and gives each `data-crt-popup`: the terminal's look (screen.css), and no picture of its own,
 * as the painter draws it. What the app's own buttons open (the note's menu, CRT Mode Options) stays as it is.
 *
 * They move with the page under the pointer (monitor.ts), and are kept on the glass, which the kit, placing
 * them in the window, doesn't know of. All of it is undone when the mode goes off.
 */
const FLOATING = '[data-bits-floating-content-wrapper], .pm-float'
/** Drawn from the margin while dragging over blocks: it follows the pointer, wherever that is. */
const DRAGGED = '.pm-select-box'
const EDGE = 8
const GAP = 6

type Point = { x: number; y: number }
type Popup = {
	/** The page's shift when the kit last placed it: its anchor was measured there. */
	base: Point
	/** What brings it onto the glass. */
	nudge: Point
	/** Its place as the kit wrote it, to tell a new one from other changes of its style. */
	placed: string
}

const placeOf = ({ style }: HTMLElement) => `${style.left}|${style.top}|${style.right}|${style.bottom}|${style.transform}`

export class Popups {
	readonly all = new Map<HTMLElement, Popup>()
	#shift: Point = { x: 0, y: 0 }
	/** Whether the last press or key was in the page, or in something it opened. */
	#pressed = false
	#hovered = false
	#added: MutationObserver
	#styled: MutationObserver
	#sized: ResizeObserver

	constructor(
		readonly scroll: HTMLElement,
		readonly options: {
			/** The variables of screen.css, which popups are too far from the page to inherit. */
			vars: () => Record<string, string>
			phosphor: () => string
			/** 'tube' when the painter draws them, 'flat' without a tube. */
			drawn: 'tube' | 'flat'
			opened: (el: HTMLElement) => void
			changed: () => void
		},
		signal: AbortSignal,
	) {
		const note = (run: (here: boolean) => void) => (e: Event) => run(e.target instanceof Node && this.has(e.target))
		for (const kind of ['pointerdown', 'contextmenu', 'keydown']) document.addEventListener(kind, note((here) => (this.#pressed = here)), { capture: true, passive: true, signal })
		for (const kind of ['pointerover', 'focusin']) document.addEventListener(kind, note((here) => (this.#hovered = here)), { capture: true, passive: true, signal })

		this.#styled = new MutationObserver((changes) => {
			for (const el of new Set(changes.map((c) => c.target as HTMLElement))) this.#restyled(el)
		})
		this.#sized = new ResizeObserver((sizes) => {
			for (const { target } of sizes) this.#fit(target as HTMLElement)
		})
		this.#added = new MutationObserver((changes) => {
			for (const { addedNodes } of changes) for (const node of addedNodes) if (node instanceof HTMLElement) this.#take(node)
			for (const el of this.all.keys()) if (!el.isConnected) this.#drop(el)
		})
		const root = scroll.closest('.parasol-desktop')
		for (const place of new Set([document.body, root, ...document.querySelectorAll('.parasol-desktop-layer, [data-parasol-floating-layer]')])) if (place) this.#added.observe(place, { childList: true })
	}

	/** Whether something is in the page, or in a popup of it. */
	has(node: Node): boolean {
		return this.scroll.contains(node) || [...this.all.keys()].some((el) => el.contains(node))
	}

	/** What opened a popup and points at it. */
	#opener(el: HTMLElement): Element | null {
		const id = el.matches('.pm-float') ? el.id : el.firstElementChild?.id
		return id ? document.querySelector(`[aria-controls~="${CSS.escape(id)}"]`) : null
	}

	#take(el: HTMLElement) {
		if (this.all.has(el) || !el.matches(`${FLOATING}, ${DRAGGED}`)) return
		const opener = this.#opener(el)
		const ours = opener ? this.has(opener) : el.querySelector('[role="tooltip"]') ? this.#hovered : this.#pressed
		if (!ours) return
		this.all.set(el, { base: { ...this.#shift }, nudge: { x: 0, y: 0 }, placed: placeOf(el) })
		el.dataset.crtPopup = this.options.drawn
		this.#dress(el)
		this.options.opened(el)
		this.#styled.observe(el, { attributes: true, attributeFilter: ['style'] })
		this.#sized.observe(el)
		this.#fit(el)
	}

	#drop(el: HTMLElement) {
		this.all.delete(el)
		this.#sized.unobserve(el)
		this.options.changed()
	}

	#dress(el: HTMLElement) {
		el.dataset.crtPhosphor = this.options.phosphor()
		for (const [name, value] of Object.entries(this.options.vars())) el.style.setProperty(name, value)
		this.#move(el)
	}

	#move(el: HTMLElement) {
		const { base, nudge } = this.all.get(el)!
		el.style.translate = `${this.#shift.x - base.x + nudge.x}px ${this.#shift.y - base.y + nudge.y}px`
	}

	/** The kit wrote its style: its place may be new, and what was set here may be gone. */
	#restyled(el: HTMLElement) {
		const popup = this.all.get(el)
		if (!popup) return
		const placed = placeOf(el)
		const moved = placed !== popup.placed
		if (moved) {
			popup.placed = placed
			popup.base = { ...this.#shift }
		}
		if (!el.style.getPropertyValue('--crt-text')) this.#dress(el)
		if (moved) this.#fit(el)
	}

	/** Keeps it on the glass: over what opened it when there's no room below, else as far in as it needs. */
	#fit(el: HTMLElement) {
		const popup = this.all.get(el)
		if (!popup) return
		popup.nudge = { x: 0, y: 0 }
		this.#move(el)
		// Bits UI keeps a menu off the page while it measures it.
		if (el.matches(FLOATING) && !el.style.transform.includes('-200%')) {
			const glass = this.scroll.getBoundingClientRect()
			const box = el.getBoundingClientRect()
			// A panel that hangs from a bar counts, what a list scrolls to doesn't.
			const hangs = getComputedStyle(el).overflowY === 'visible'
			const [w, h] = hangs ? [Math.max(box.width, el.scrollWidth), Math.max(box.height, el.scrollHeight)] : [box.width, box.height]
			const within = (at: number, size: number, from: number, to: number) => Math.max(from + EDGE, Math.min(at, to - EDGE - size))
			let top = box.top
			if (top + h > glass.bottom - EDGE) {
				const from = this.#anchor(el)
				if (from && from.top - GAP - h >= glass.top + EDGE) top = from.top - GAP - h
			}
			popup.nudge = { x: within(box.left, w, glass.left, glass.right) - box.left, y: within(top, h, glass.top, glass.bottom) - box.top }
			this.#move(el)
		}
		this.options.changed()
	}

	#anchor(el: HTMLElement): DOMRect | null {
		const opener = this.#opener(el)
		// The editor's own lists belong to the caret; a submenu is beside its row.
		if (!el.matches('.pm-float')) return opener && opener.getAttribute('role') !== 'menuitem' ? opener.getBoundingClientRect() : null
		const selection = document.getSelection()
		const box = selection?.rangeCount ? selection.getRangeAt(0).getBoundingClientRect() : null
		return box?.height ? box : null
	}

	/** The page moved under the pointer, by this much from its own place. */
	shift(x: number, y: number) {
		this.#shift = { x, y }
		for (const el of this.all.keys()) this.#move(el)
	}

	/** The settings or the glass changed. */
	update() {
		for (const el of this.all.keys()) {
			this.#dress(el)
			this.#fit(el)
		}
	}

	dispose() {
		this.#added.disconnect()
		this.#styled.disconnect()
		this.#sized.disconnect()
		for (const el of this.all.keys()) {
			delete el.dataset.crtPopup
			delete el.dataset.crtPhosphor
			el.style.translate = ''
			for (const name of Object.keys(this.options.vars())) el.style.removeProperty(name)
		}
		this.all.clear()
	}
}
