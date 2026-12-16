/**
 * The installed app's title bar, two ways (styles: src/window-controls.css).
 *
 * Window Controls Overlay. The manifest asks for `window-controls-overlay`, so Chrome and Edge on
 * a desktop give an installed Writer a chevron in its title bar. Collapsed, the app draws the whole
 * window and the window's own buttons float over its top edge: macOS's traffic lights at the left,
 * Windows' minimize, maximize and close (and the browser's ⋯) at the right. Then `<html data-wco>`
 * is on, and the app draws its own title strip across the window's top (DesktopShell's `titleBar`,
 * over every pane): as tall as the overlay's strip, with room at its ends for the window's buttons
 * and the search field in its middle, as Slack and VS Code do. The panes start under it, laid out as
 * in a browser tab, so none of them has to make room for the window's buttons.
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

const px = (n: number) => `${Math.round(n)}px`

export function followWindowControls(root: HTMLElement = document.documentElement) {
	const standalone = matchMedia('(display-mode: standalone)')
	const installed = () => root.toggleAttribute('data-installed', standalone.matches)
	standalone.addEventListener('change', installed)
	installed()

	const overlay = (navigator as Navigator & { windowControlsOverlay?: Overlay }).windowControlsOverlay
	if (!overlay) return
	function update() {
		const on = overlay!.visible
		root.toggleAttribute('data-wco', on)
		const area = on ? overlay!.getTitlebarAreaRect() : null
		if (area) {
			root.style.setProperty('--pw-wco-rect-x', px(area.x))
			root.style.setProperty('--pw-wco-rect-y', px(area.y))
			root.style.setProperty('--pw-wco-rect-width', px(area.width))
			root.style.setProperty('--pw-wco-rect-height', px(area.height))
		} else {
			for (const p of ['x', 'y', 'width', 'height']) root.style.removeProperty(`--pw-wco-rect-${p}`)
		}
	}
	overlay.addEventListener('geometrychange', update)
	update()
}
