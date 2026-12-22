/**
 * The window's size class, kept up to date (`@parasolui/ui/viewport`). The breakpoints are
 * @parasolui/tokens' (`@parasolui/tokens/viewport`), so "phone" means the same width in every app:
 *
 *   phone    one pane at a time (MasterDetail stacks), the sidebar is a drawer (SidebarDrawer)
 *   compact  side by side, the sidebar starts as a rail
 *   wide     side by side, the sidebar starts open
 *
 * A phone (`handheld`: a touch screen whose shorter side is under 500px) is one however it is held:
 * sideways it is wider than the breakpoints, and DesktopShell's `stack` and what is in it stay as
 * they are upright. It goes by the screen, not the window, whose sides change one at a time as a
 * phone turns: a frame of the wide layout then is wider than the upright screen, and iOS keeps the
 * page that wide. CSS that asks the same writes
 * `(max-width: …), (max-height: 499.98px) and (pointer: coarse)`.
 *
 * A size class sets where a layout *starts*. Once the user opens or closes the sidebar, that choice
 * wins until the size class changes:
 *
 *   let mode = $state<SidebarMode>(viewport.compact ? 'rail' : 'open')
 *   $effect(() => { mode = viewport.size === 'compact' ? 'rail' : 'open' })
 */
import { below, BREAKPOINTS, type SizeClass } from '@parasolui/tokens/viewport'

export { BREAKPOINTS, type SizeClass }

/** The query, or none where there is no window (a server render, a Node test): then it's wide. */
const query = (q: string) => (typeof matchMedia === 'function' ? matchMedia(q) : null)

/** The widest phone is 440px across, and a small tablet is over 500. */
const HANDHELD = 500

class Viewport {
	#phone = query(below(BREAKPOINTS.phone))
	#compact = query(below(BREAKPOINTS.compact))
	#touch = query('(pointer: coarse)')
	#narrow = $state(this.#phone?.matches ?? false)
	/** A phone, held either way. */
	handheld = $state(this.#isHandheld())
	/** Narrower than the compact breakpoint (true on a phone too). */
	compact = $state(this.#compact?.matches ?? false)

	constructor() {
		this.#phone?.addEventListener('change', (e) => (this.#narrow = e.matches))
		if (this.#touch) {
			const look = () => (this.handheld = this.#isHandheld())
			this.#touch.addEventListener('change', look)
			addEventListener('resize', look)
		}
		this.#compact?.addEventListener('change', (e) => (this.compact = e.matches))
	}

	#isHandheld(): boolean {
		return !!this.#touch?.matches && Math.min(screen.width, screen.height) < HANDHELD
	}

	/** Narrower than the phone breakpoint, or a phone held sideways. */
	get phone(): boolean {
		return this.#narrow || this.handheld
	}

	get size(): SizeClass {
		return this.phone ? 'phone' : this.compact ? 'compact' : 'wide'
	}
}

export const viewport = new Viewport()
