/**
 * The installed app's title bar takes its color from `<meta name="theme-color">`. index.html's tags
 * only know light or dark; this keeps one tag set to the chosen theme's own background, read from
 * the page at the window's top edge (what the title bar sits on: the sidebar, or the page in some
 * layouts), and updates it whenever the theme (a class on <html>) or the system's mode changes.
 *
 * With the Window Controls Overlay on (src/lib/window-controls.ts) there is no title bar, but the
 * browser still paints this color behind its own buttons: a box round macOS's traffic lights, and
 * one round the browser's ⋯ menu at the top right (Windows' minimize, maximize and close). One color
 * fills both, and the page can't make them see-through. Both sit on the app's own title strip, which
 * runs across the window: its color, read just inside the strip the overlay leaves free.
 */
type Overlay = { visible: boolean; getTitlebarAreaRect(): DOMRect }

/** The overlay's rectangle (null when it's off). */
function overlayRect(): DOMRect | null {
	const overlay = (navigator as Navigator & { windowControlsOverlay?: Overlay }).windowControlsOverlay
	return overlay?.visible ? overlay.getTitlebarAreaRect() : null
}

/** Where to read the color: with the overlay on, the title strip just left of the browser's ⋯; without it, the top-left. */
function samplePoint(): [number, number] {
	const r = overlayRect()
	if (!r) return [Math.min(8, innerWidth - 1), 1]
	return [Math.max(0, Math.min(innerWidth - 1, r.x + r.width - 2)), Math.max(1, r.y + 1)]
}

let canvas: CanvasRenderingContext2D | null = null
/** A CSS color as straight RGBA bytes (any syntax the browser knows: oklch, color-mix…). */
function rgba(color: string, under?: string): Uint8ClampedArray {
	canvas ??= Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true })
	if (!canvas) return new Uint8ClampedArray([0, 0, 0, 0])
	canvas.clearRect(0, 0, 1, 1)
	for (const c of under ? [under, color] : [color]) {
		canvas.fillStyle = c
		canvas.fillRect(0, 0, 1, 1)
	}
	return canvas.getImageData(0, 0, 1, 1).data
}

/**
 * The color the eye sees at that point: every layer's background down to the first solid one,
 * blended. A dialog's scrim over the panes then dims the color as it dims the panes, rather than
 * turning the browser's boxes black (the scrim's own color, which the browser would paint solid).
 */
function topColor(): string {
	const [x, y] = samplePoint()
	const layers: string[] = []
	for (const el of document.elementsFromPoint(x, y)) {
		if (el === document.documentElement) break
		const bg = getComputedStyle(el).backgroundColor
		if (!bg || rgba(bg)[3] === 0) continue
		layers.push(bg)
		if (rgba(bg)[3] === 255) break
	}
	const solid = layers.length && rgba(layers[layers.length - 1])[3] === 255 ? layers.pop()! : getComputedStyle(document.body).backgroundColor
	let [r, g, b] = rgba(solid)
	for (const c of layers.reverse()) [r, g, b] = rgba(c, `rgb(${r}, ${g}, ${b})`)
	return `rgb(${r}, ${g}, ${b})`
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
	// The look (inset, flush), a sidebar or side pane shown or hidden, change what's at the top edge.
	new MutationObserver(soon).observe(document.body, { attributes: true, subtree: true, attributeFilter: ['data-layout', 'data-look', 'class', 'data-open'] })
	// A dialog (the command palette, Settings) opens with a scrim, under <body> or in the shell's
	// layer for popups (DesktopShell's), which may only be drawn after this runs.
	const dialogs = new MutationObserver(soon)
	dialogs.observe(document.body, { childList: true })
	// Looked for until it's there (the shell stays for the app's life), so typing isn't watched.
	const finding = new MutationObserver(() => findLayer())
	const findLayer = () => {
		const layer = document.querySelector('.parasol-desktop-layer')
		if (!layer) return
		dialogs.observe(layer, { childList: true })
		finding.disconnect()
	}
	finding.observe(document.body, { childList: true, subtree: true })
	findLayer()
	addEventListener('resize', soon)
	soon()
}
