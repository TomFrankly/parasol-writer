/**
 * The installed app's title bar, two ways (styles: src/window-controls.css).
 *
 * Window Controls Overlay. The manifest asks for `window-controls-overlay`, so Chrome and Edge on
 * a desktop give an installed Writer a chevron in its title bar. Collapsed, the app draws the whole
 * window and the window's own buttons float over its top edge: macOS's traffic lights at the left,
 * Windows' minimize, maximize and close at the right. Then `<html data-wco>` is on, and the panes'
 * top rows (the sidebar's header, the notes list's, the tab and page bars, the side pane's) become
 * the title bar: each is `--pw-wco-row-h` tall so its buttons sit level with the lights, its empty
 * part drags the window, and a row the window's buttons reach gets room for them
 * (`--pw-wco-row-start`, `--pw-wco-row-end`, worked out here from where each row is). A row those
 * buttons cover all of (the sidebar's narrow rail) is `data-wco-row="covered"` and drops under them.
 *
 * The strip the buttons leave free is `navigator.windowControlsOverlay.getTitlebarAreaRect()`,
 * the same as CSS's `env(titlebar-area-*)`. The rect goes on <html> as `--pw-wco-rect-*`, which
 * the stylesheet uses only where env() has no value, so a test that stubs
 * `navigator.windowControlsOverlay` (Playwright can't turn on the real overlay) gets the same
 * layout as the real thing.
 *
 * Installed with the title bar shown, `<html data-installed>` is on while
 * `(display-mode: standalone)` matches. The stylesheet draws a line under the title bar then, in the
 * flush layout, where nothing else marks the edge. It is an attribute, not only the media query, so
 * a test can turn it on by answering that query from a stubbed `matchMedia` (Chromium can't
 * emulate `display-mode`).
 */

type Overlay = EventTarget & { visible: boolean; getTitlebarAreaRect(): DOMRect }

/** The panes' top rows, any of which can be the title bar. */
export const TOP_ROWS = ['.parasol-sidebar-head', '.parasol-list-header', '.parasol-dgroup-bar', '.dv-bar', '.pw-pane-bar'].join(', ')

const px = (n: number) => `${Math.round(n)}px`

export function followWindowControls(root: HTMLElement = document.documentElement) {
	const standalone = matchMedia('(display-mode: standalone)')
	const installed = () => root.toggleAttribute('data-installed', standalone.matches)
	standalone.addEventListener('change', installed)
	installed()

	const overlay = (navigator as Navigator & { windowControlsOverlay?: Overlay }).windowControlsOverlay
	if (!overlay) return
	let area: DOMRect | null = null
	let frame = 0
	const marked = new Set<HTMLElement>()
	const sizes = new ResizeObserver(() => soon())

	function unmark(el: HTMLElement) {
		el.removeAttribute('data-wco-row')
		el.style.removeProperty('--pw-wco-row-start')
		el.style.removeProperty('--pw-wco-row-end')
		sizes.unobserve(el)
		marked.delete(el)
	}

	/** Each top row: is it in the title bar's band, and how much of it do the window's buttons take? */
	function rows() {
		frame = 0
		const seen = new Set<HTMLElement>()
		if (area) {
			const right = area.x + area.width
			const bottom = area.y + area.height
			for (const el of document.querySelectorAll<HTMLElement>(TOP_ROWS)) {
				// Its place without what this adds (padding doesn't move a box, only fills it).
				const r = el.getBoundingClientRect()
				if (r.width < 1 || r.top >= bottom) continue
				seen.add(el)
				const start = Math.max(0, area.x - r.left)
				const end = Math.max(0, r.right - right)
				const room = r.width - start - end
				// Too little left for a button (28px) beside the window's own: its contents go under them.
				const covered = room < 40
				el.setAttribute('data-wco-row', covered ? 'covered' : [start > 0 && 'start', end > 0 && 'end'].filter(Boolean).join(' '))
				if (start > 0) el.style.setProperty('--pw-wco-row-start', px(start))
				else el.style.removeProperty('--pw-wco-row-start')
				if (end > 0) el.style.setProperty('--pw-wco-row-end', px(end))
				else el.style.removeProperty('--pw-wco-row-end')
				if (!marked.has(el)) (marked.add(el), sizes.observe(el))
			}
		}
		for (const el of [...marked]) if (!seen.has(el)) unmark(el)
	}
	function soon() {
		frame ||= requestAnimationFrame(rows)
	}

	// Panes open and close, the sidebar folds to a rail, tabs come and go: rows move.
	const changes = new MutationObserver(soon)
	function update() {
		const on = overlay!.visible
		root.toggleAttribute('data-wco', on)
		area = on ? overlay!.getTitlebarAreaRect() : null
		if (area) {
			root.style.setProperty('--pw-wco-rect-x', px(area.x))
			root.style.setProperty('--pw-wco-rect-y', px(area.y))
			root.style.setProperty('--pw-wco-rect-width', px(area.width))
			root.style.setProperty('--pw-wco-rect-height', px(area.height))
			changes.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-mode', 'data-open', 'data-peek', 'class'] })
		} else {
			for (const p of ['x', 'y', 'width', 'height']) root.style.removeProperty(`--pw-wco-rect-${p}`)
			changes.disconnect()
		}
		soon()
	}
	overlay.addEventListener('geometrychange', update)
	addEventListener('resize', soon)
	update()
}
