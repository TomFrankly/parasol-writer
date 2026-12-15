/**
 * The installed app's title bar takes its color from `<meta name="theme-color">`. index.html's tags
 * only know light or dark; this keeps one tag set to the chosen theme's own background, read from
 * the page at the window's top edge (what the title bar sits on: the sidebar, or the page in some
 * layouts), and updates it whenever the theme (a class on <html>) or the system's mode changes.
 *
 * With the Window Controls Overlay on (src/lib/window-controls.ts) there is no title bar to color;
 * on Windows the color is still the background of its minimize, maximize and close buttons, so it
 * keeps following the top-left: the same surface the app draws there.
 */
/** The first painted background under the window's top-left corner, walking out to <body>. */
function topColor(): string {
	const x = Math.min(8, innerWidth - 1)
	for (let el = document.elementFromPoint(x, 1); el && el !== document.documentElement; el = el.parentElement) {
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
	// The look (inset, flush) and a sidebar shown or hidden change what's at the top edge.
	new MutationObserver(soon).observe(document.body, { attributes: true, subtree: true, attributeFilter: ['data-layout', 'data-look', 'class'] })
	soon()
}
