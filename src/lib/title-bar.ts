/**
 * The installed app's title bar takes its color from `<meta name="theme-color">`. index.html's tags
 * only know light or dark; this keeps one tag set to the chosen theme's own background, read from
 * the page, and updates it whenever the theme (a class on <html>) or the system's mode changes.
 */
export function followThemeColor(root: HTMLElement = document.documentElement) {
	const metas = [...document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')]
	const meta = metas[0] ?? Object.assign(document.createElement('meta'), { name: 'theme-color' })
	for (const m of metas.slice(1)) m.remove()
	meta.removeAttribute('media')
	if (!meta.isConnected) document.head.append(meta)
	const paint = () => {
		const color = getComputedStyle(document.body).backgroundColor
		if (color && meta.content !== color) meta.content = color
	}
	// After the theme's stylesheet applies (a theme's file can load a moment after its class goes on).
	const soon = () => requestAnimationFrame(() => (paint(), setTimeout(paint, 300)))
	new MutationObserver(soon).observe(root, { attributes: true, attributeFilter: ['class', 'style'] })
	matchMedia('(prefers-color-scheme: dark)').addEventListener('change', soon)
	soon()
}
