/**
 * The installed app's title bar takes its color from `<meta name="theme-color">`. index.html's tags
 * only know light or dark; this keeps one tag set to the chosen theme's own background, read from
 * the page at the window's top edge (what the title bar sits on: the sidebar, or the page in some
 * layouts), and updates it whenever the theme (a class on <html>) or the system's mode changes.
 *
 * With the Window Controls Overlay on (src/lib/window-controls.ts) there is no title bar, but the
 * browser still paints this color behind its own buttons: a box round macOS's traffic lights, and
 * one round the browser's ⋯ menu at the top right (Windows' minimize, maximize and close). One color
 * fills both, so it is the panes' surface at the top right, just left of the ⋯ (the side pane's, or
 * the page's with the side pane shut): the ⋯ then sits on the pane it covers, and the lights on the
 * same surface as the notes list beside them, not the sidebar's.
 */
type Overlay = { visible: boolean; getTitlebarAreaRect(): DOMRect }

/** Where to read the color: the top-left, or with the overlay on, just left of the browser's ⋯. */
function samplePoint(): [number, number] {
	const overlay = (navigator as Navigator & { windowControlsOverlay?: Overlay }).windowControlsOverlay
	if (overlay?.visible) {
		const r = overlay.getTitlebarAreaRect()
		return [Math.max(0, Math.min(innerWidth - 1, r.x + r.width - 2)), Math.max(1, r.y + 1)]
	}
	return [Math.min(8, innerWidth - 1), 1]
}

/** The first painted background under that point, walking out to <body>. */
function topColor(): string {
	const [x, y] = samplePoint()
	for (let el = document.elementFromPoint(x, y); el && el !== document.documentElement; el = el.parentElement) {
		const bg = getComputedStyle(el).backgroundColor
		if (bg && !/^(transparent|rgba\(.*,\s*0\))$/.test(bg)) return bg
	}
	return getComputedStyle(document.body).backgroundColor
}

export function followThemeColor(root: HTMLElement = document.documentElement) {
	const metas = [...document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')]
	const meta = metas[0] ?? Object.assign(document.createElement('meta'), { name: 'theme-color' })
	for (const m of metas.slice(1)) m.remove()
	meta.removeAttribute('media')
	if (!meta.isConnected) document.head.append(meta)
	const paint = () => {
		const color = topColor()
		if (color && meta.content !== color) meta.content = color
	}
	// After the theme's stylesheet applies (a theme's file can load a moment after its class goes on).
	let wait: ReturnType<typeof setTimeout> | undefined
	const soon = () => {
		clearTimeout(wait)
		wait = setTimeout(() => requestAnimationFrame(() => (paint(), setTimeout(paint, 300))), 100)
	}
	new MutationObserver(soon).observe(root, { attributes: true, attributeFilter: ['class', 'style', 'data-wco', 'data-parasol-layout'] })
	matchMedia('(prefers-color-scheme: dark)').addEventListener('change', soon)
	// The look (inset, flush), a sidebar or side pane shown or hidden, and the overlay's rows
	// (window-controls.ts marks them) change what's at the top edge.
	new MutationObserver(soon).observe(document.body, { attributes: true, subtree: true, attributeFilter: ['data-layout', 'data-look', 'class', 'data-open', 'data-wco-row'] })
	addEventListener('resize', soon)
	soon()
}
