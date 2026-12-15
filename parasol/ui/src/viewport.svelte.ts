/**
 * The window's size class, kept up to date (`@parasolui/ui/viewport`). The breakpoints are
 * @parasolui/tokens' (`@parasolui/tokens/viewport`), so "phone" means the same width in every app:
 *
 *   phone    one pane at a time (MasterDetail stacks), the sidebar is a drawer (SidebarDrawer)
 *   compact  side by side, the sidebar starts as a rail
 *   wide     side by side, the sidebar starts open
 *
 * A size class sets where a layout *starts*. Once the user opens or closes the sidebar, that choice
 * wins until the size class changes:
 *
 *   let mode = $state<SidebarMode>(viewport.compact ? 'rail' : 'open')
 *   $effect(() => { mode = viewport.size === 'compact' ? 'rail' : 'open' })
 */
import { below, BREAKPOINTS, type SizeClass } from '@parasolui/tokens/viewport'

export { BREAKPOINTS, type SizeClass }

class Viewport {
	#phone = matchMedia(below(BREAKPOINTS.phone))
	#compact = matchMedia(below(BREAKPOINTS.compact))
	/** Narrower than the phone breakpoint. */
	phone = $state(this.#phone.matches)
	/** Narrower than the compact breakpoint (true on a phone too). */
	compact = $state(this.#compact.matches)

	constructor() {
		this.#phone.addEventListener('change', (e) => (this.phone = e.matches))
		this.#compact.addEventListener('change', (e) => (this.compact = e.matches))
	}

	get size(): SizeClass {
		return this.phone ? 'phone' : this.compact ? 'compact' : 'wide'
	}
}

export const viewport = new Viewport()
