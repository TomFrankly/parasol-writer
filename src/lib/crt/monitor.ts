/**
 * CRT Mode on one note: a canvas with the glass and the case, a chin with its controls, and the page's
 * own scroll over the glass, where it can't be seen. The browser still sends the page every key, click,
 * drag and composition; the painter draws what is there and the tube shows that.
 *
 * The glass bends the picture, so what is drawn under the pointer isn't what is there in the page. The
 * page moves with the pointer by just that difference, so hit testing, selection and cursors land on what
 * is seen, and nothing in the editor has to know.
 *
 * The menus and bars the page opens are drawn elsewhere in the document; popups.ts brings them along.
 *
 * The function keys under the page, and the settings F10 opens, are elements of the glass's own, beside the scroll.
 *
 * It changes nothing of the page's but its data attributes and the scroll's place, and puts them back.
 */
import './case.css'
import './screen.css'
import { Ambiance } from './phosphoric/screen/ambiance'
import { inked, measure, type Plan, print } from './phosphoric/tube/case'
import { Clicks } from './phosphoric/tube/clicks'
import { controls } from './phosphoric/tube/controls'
import type { CrtKey, CrtSettings } from './crt-settings.svelte'
import { dashFor } from './phosphoric/screen/dash'
import { faceOf, stackOf } from './phosphoric/screen/faces'
import { bow, bulge, pictureSize } from './phosphoric/tube/geometry'
import { Tube } from './phosphoric/tube/gl'
import { KeySounds } from './phosphoric/screen/keys'
import { type Phosphor, SCENES } from './phosphoric/tube/knobs'
import { Painter } from './phosphoric/screen/painter'
import { Popups } from './popups'
import { byRows } from './phosphoric/screen/rows'

/** `fade` is how many milliseconds light lasts, until it is a third as bright, with Trail all the way up. */
const COATINGS: Record<Phosphor, { color: number[]; fade: number }> = {
	amber: { color: [1, 0.62, 0.13], fade: 150 },
	green: { color: [0.26, 1, 0.42], fade: 190 },
	blue: { color: [0.2, 0.62, 1], fade: 90 },
	white: { color: [0.86, 0.94, 1], fade: 90 },
	color: { color: [1, 1, 1], fade: 50 },
}
/** While the page scrolls, old lines would smear over new ones, so their light goes this much sooner. */
const SCROLLING = 0.12
/** Warming up: a bright line that opens into the picture. Going off: the same, backwards and quicker. */
const WARM = 900
const COOL = 380
const ease = (t: number) => 1 - (1 - t) ** 3
const part = (t: number, from: number, to: number) => Math.min(1, Math.max(0, (t - from) / (to - from)))

/**
 * Notes which block is at the top of the page, and how much of it is past, so the page can be laid out anew
 * with it in the same place. What it gives puts that back, each time it's called, unless the page has been
 * scrolled since the last time.
 */
function held(scroll: HTMLElement): () => void {
	const top = () => scroll.getBoundingClientRect().top
	const block = scroll.scrollTop > 0 ? [...scroll.querySelectorAll('.ProseMirror > *, .cm-line')].find((el) => el.getBoundingClientRect().bottom > top() + 1) : undefined
	if (!block) return () => {}
	const was = block.getBoundingClientRect()
	const gap = was.top - top()
	let at: number | null = null
	return () => {
		if (!block.isConnected || (at !== null && Math.abs(scroll.scrollTop - at) > 1)) return
		const now = block.getBoundingClientRect()
		// Between blocks, the gap is kept as it was; inside one, the share of it.
		scroll.scrollTop += now.top - top() - (gap < 0 && was.height ? (gap / was.height) * now.height : gap)
		at = scroll.scrollTop
	}
}

export type CrtMonitor = {
	/** Reads the settings again. */
	update(): void
	dispose(): void
}

type Options = {
	/** The power switch was pressed, and the picture has gone. */
	off: () => void
	/** The function keys. */
	keys: CrtKey[]
	/** The first picture opens as a tube warms up. Not when the monitor only moves to another page. */
	warm: boolean
	/** Puts the settings on the glass, in the element given, and gives what takes them away. */
	panel: (el: HTMLElement, close: () => void) => () => void
}

/** `host` has the note's page (a PageShell) somewhere inside it. `settings` is read as it is on every frame. */
export function crtMonitor(host: HTMLElement, settings: CrtSettings, { off, keys: appKeys, warm, panel: drawPanel }: Options): CrtMonitor | null {
	const page = host.querySelector<HTMLElement>('.dv-page')
	const scroll = page?.querySelector<HTMLElement>(':scope > .dv-scroll')
	if (!page || !scroll) return null
	const ends = new AbortController()
	const { signal } = ends
	const still = window.matchMedia('(prefers-reduced-motion: reduce)')

	const shell = document.createElement('div')
	shell.className = 'crt-monitor'
	const canvas = document.createElement('canvas')
	canvas.className = 'tube'
	canvas.setAttribute('aria-hidden', 'true')
	shell.append(canvas)
	let tube: Tube | null = null
	try {
		tube = new Tube(canvas)
	} catch (e) {
		// Without WebGL2 the page is still a terminal: it shows as it is, with no glass over it.
		console.warn('The CRT can’t be drawn, so the page shows without it.', e)
	}

	let on = true
	let gone = false
	const write = () => page.querySelector<HTMLElement>('.ProseMirror, .cm-content')?.focus({ preventScroll: true })
	const clicks = new Clicks()
	const keyboard = new KeySounds()
	const room = new Ambiance()
	const power = () => {
		if (!on) return
		on = false
		switched = performance.now()
		clicks.power(false, settings.clicks)
		panel.power(false)
		plot()
		closePanel()
		scroll.inert = keyRow.inert = true
		hear()
		for (const player of scroll.querySelectorAll<HTMLMediaElement>('video, audio')) player.pause()
		setTimeout(off, still.matches || !tube ? 0 : COOL + 60)
	}
	const panel = controls(settings, {
		change: (part) => (Object.assign(settings, part), update()),
		power,
		pressed: () => on && clicks.button(settings.clicks),
		done: () => write(),
	})
	for (const el of panel.element.querySelectorAll('button, [tabindex]')) el.classList.add('parasol-focus')
	shell.append(panel.element)

	const keep = held(scroll)
	// The page's own scroll goes over the glass: it keeps its place in the document, so the editor in it isn't disturbed.
	page.dataset.crt = tube ? 'tube' : 'flat'
	scroll.dataset.crtScreen = ''
	scroll.before(shell)

	// The function keys, at the foot of the glass, and the settings over the page. Both are in the page, beside its scroll.
	const keyRow = Object.assign(document.createElement('div'), { className: 'crt-keys' })
	keyRow.dataset.crtGlass = page.dataset.crt
	keyRow.setAttribute('role', 'toolbar')
	keyRow.ariaLabel = 'Function keys'
	let shut: (() => void) | null = null
	const settingsBox = Object.assign(document.createElement('div'), { className: 'crt-panel' })
	settingsBox.dataset.crtGlass = page.dataset.crt
	function closePanel() {
		if (!shut) return
		shut()
		shut = null
		settingsBox.remove()
		write()
	}
	const togglePanel = () => {
		if (shut) return closePanel()
		keyRow.after(settingsBox)
		painter.over(settingsBox)
		shut = drawPanel(settingsBox, closePanel)
	}
	const keys: CrtKey[] = [...appKeys, { key: 'F10', label: 'Settings', run: togglePanel }]
	for (const { key, label, run } of keys) {
		if (!label) continue
		const button = Object.assign(document.createElement('button'), { type: 'button', ariaLabel: label })
		button.append(Object.assign(document.createElement('b'), { textContent: key }), Object.assign(document.createElement('span'), { textContent: label }))
		button.setAttribute('aria-keyshortcuts', key)
		button.onclick = run
		keyRow.append(button)
	}
	// The caret stays in the page.
	keyRow.addEventListener('mousedown', (e) => e.preventDefault())
	scroll.after(keyRow)
	/** In the page or what it opened, the keys and the settings on the glass among them. */
	const mine = (node: Node) => popups.has(node) || keyRow.contains(node) || settingsBox.contains(node)
	const press = (e: KeyboardEvent) => {
		if (!on || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return
		const found = keys.find((k) => k.key === e.key)
		// With nothing focused, the first monitor in the window has them.
		if (!found || !(e.target === document.body ? document.querySelector('[data-crt]') === page : mine(e.target as Node))) return
		e.preventDefault()
		if (!e.repeat) found.run()
	}
	document.addEventListener('keydown', press, { capture: true, signal })

	/** The picture: the page, and the keys under it. */
	const area = () => {
		const { left, top, right, bottom } = scroll.getBoundingClientRect()
		return new DOMRect(left, top, right - left, Math.max(bottom, keyRow.getBoundingClientRect().bottom) - top)
	}
	const painter = new Painter(scroll, signal, area)
	painter.over(keyRow)
	/** Where the glass's picture is and how its text is set (screen.css). On the pane for the page, and on each popup. */
	const vars: Record<string, string> = {}
	const popups = new Popups(scroll, { vars: () => vars, phosphor: () => settings.phosphor, drawn: tube ? 'tube' : 'flat', opened: (el) => painter.over(el), changed: () => painter.redraw() }, signal)
	const set = (name: string, value: string) => {
		vars[name] = value
		host.style.setProperty(name, value)
	}
	const shift = (x: number, y: number) => {
		for (const el of [scroll, keyRow, settingsBox]) el.style.translate = x || y ? `${x}px ${y}px` : ''
		popups.shift(x, y)
	}
	let glass = { x: 0, y: 0, w: 1, h: 1 }
	let picture = { w: 1, h: 1 }
	let dpr = 1
	let plan: Plan
	const plot = () => (plan = measure(panel.element, settings, on))
	const ink = () => tube?.ink(print(panel.element, dpr))
	let last = 0
	let busy = 0
	/** When the tube was last switched. The warm-up starts with the first picture. */
	let switched = Infinity

	function layout() {
		const w = shell.clientWidth
		const h = shell.clientHeight
		if (!w || !h) return
		dpr = Math.min(window.devicePixelRatio || 1, 2)
		const [cw, ch] = [Math.round(w * dpr), Math.round(h * dpr)]
		if (canvas.width !== cw || canvas.height !== ch) Object.assign(canvas, { width: cw, height: ch })
		const small = w < 640
		const chin = h < 380 || !settings.controls ? 0 : small ? 62 : 84
		shell.toggleAttribute('data-chinless', !chin)
		shell.style.setProperty('--chin', `${chin}px`)
		const side = small ? 26 : 40
		glass = { x: side, y: side, w: Math.max(80, w - side * 2), h: Math.max(80, h - side - (chin ? chin + side * 0.62 : side)) }
		size()
		plot()
		ink()
		// Drawn at the next frame, even with nothing new on the page.
		last = 0
	}
	function size() {
		picture = pictureSize(glass, tube ? settings.curve : 0)
		const at = { x: shell.offsetLeft + glass.x + (glass.w - picture.w) / 2, y: shell.offsetTop + glass.y + (glass.h - picture.h) / 2 }
		for (const [name, value] of Object.entries({ x: at.x, y: at.y, w: picture.w, h: picture.h })) set(`--crt-${name}`, `${value}px`)
		popups.update()
	}

	/** Lines the page up with what is drawn at a point of the window. */
	function line(e: PointerEvent): void {
		if (!tube) return
		const from = shell.getBoundingClientRect()
		const [x, y] = [e.clientX - from.left, e.clientY - from.top]
		const p = { x: ((x - glass.x) / glass.w) * 2 - 1, y: ((y - glass.y) / glass.h) * 2 - 1 }
		const out = Math.abs(p.x) > 1.04 || Math.abs(p.y) > 1.04
		if (out) {
			shift(0, 0)
			return
		}
		const q = bulge(p, settings.curve)
		shift(x - glass.x - glass.w / 2 - (q.x * picture.w) / 2, y - glass.y - glass.h / 2 - (q.y * picture.h) / 2)
	}
	for (const kind of ['pointermove', 'pointerdown'] as const) {
		// With a menu open, the pointer may be on the menu or on what closes it, which aren't in the page.
		document.addEventListener(kind, (e) => (popups.all.size || page.contains(e.target as Node)) && line(e), { capture: true, passive: true, signal })
	}
	// A press on the case leaves the keyboard with the page.
	canvas.addEventListener('mousedown', (e) => e.preventDefault(), { signal })
	panel.element.addEventListener('pointerenter', () => void clicks.load(), { once: true, signal })

	const sound = (e: KeyboardEvent) => {
		if (!on || !mine(e.target as Node) || settings.board === 'off' || (e.type === 'keydown' && e.repeat)) return
		keyboard.play(settings.board, settings.volume, e.code, e.type === 'keydown')
	}
	for (const kind of ['keydown', 'keyup'] as const) document.addEventListener(kind, sound, { capture: true, passive: true, signal })
	const hear = () => room.set({ lights: settings.ambiance && !gone && on ? settings.lights : 0, monitor: settings.ambiance && !gone && on ? settings.hum : 0 })
	const unrow = byRows(() => settings.rows)(scroll)

	/** The typeface and size the text is in. */
	let drawn = ''
	const text = (back: () => void) => {
		const face = faceOf(settings.face, '')
		const size = settings.size * face.scale
		const now = `${face.id} ${size}`
		if (now === drawn) return
		drawn = now
		const font = `${size}px ${stackOf(face)}`
		const cell = () => {
			const ctx = document.createElement('canvas').getContext('2d')!
			ctx.font = font
			set('--crt-cell', `${ctx.measureText('0').width}px`)
			painter.redraw()
		}
		set('--crt-face', stackOf(face))
		set('--crt-text', `${size}px`)
		set('--row-px', `${Math.round(settings.size * 1.2)}px`)
		cell()
		void document.fonts.load(font).then(async () => {
			const dash = await dashFor(face.family, stackOf(face)).catch(() => '')
			if (gone || now !== drawn) return
			if (dash) set('--crt-face', `"${dash}", ${stackOf(face)}`)
			cell()
			back()
		}, () => {})
	}
	/** `back` puts the page where it was: every setting can change how long its lines are. */
	function update(back = held(scroll!)) {
		if (gone) return
		page!.dataset.crtPhosphor = settings.phosphor
		keyRow.hidden = !settings.keys
		page!.toggleAttribute('data-crt-keys', settings.keys)
		text(back)
		panel.show()
		layout()
		hear()
		if (settings.board !== 'off') void keyboard.load(settings.board)
		back()
	}

	/** The picture's opening across and down, and how much it flashes. */
	function raster(now: number): number[] {
		if (still.matches) return on ? [1, 1, 0] : [0, 0, 0]
		if (on) {
			const t = part(now, switched, switched + WARM)
			return [ease(part(t, 0.05, 0.3)), Math.max(0.004, ease(part(t, 0.28, 0.75))) * (t > 0.02 ? 1 : 0), 0.9 * part(t, 0.05, 0.2) * (1 - ease(part(t, 0.25, 1)))]
		}
		const t = part(now, switched, switched + COOL)
		return [1 - ease(part(t, 0.45, 1)), Math.max(0.004, 1 - ease(part(t, 0, 0.5))), 0.8 * part(t, 0, 0.4) * (1 - part(t, 0.6, 1))]
	}

	function loop(now: number) {
		if (gone) return
		requestAnimationFrame(loop)
		if (!tube || !shell.clientWidth) return
		if (painter.frame(now, dpr)) {
			tube.upload(painter.canvas)
			busy = now
			if (switched === Infinity) switched = warm ? now : now - WARM
		}
		// With nothing new on the screen, noise and flicker don't need every frame.
		if (now - busy > 400 && now - switched > WARM && now - last < 40) return
		const passed = Math.min(100, now - last)
		last = now
		const { color, fade } = COATINGS[settings.phosphor]
		const lasts = fade * settings.trail * (now - painter.scrolled < 150 ? SCROLLING : 1)
		const { side, swell } = bow(settings.curve)
		tube.draw({
			dpr,
			glass: [glass.x, glass.y, glass.w, glass.h],
			picture,
			bow: [side, swell],
			phosphor: color,
			color: settings.phosphor === 'color',
			bright: 0.35 + settings.bright * 1.1,
			bloom: settings.glow * 1.7,
			room: settings.room * 1.4,
			mirror: settings.mirror * 1.4,
			lines: settings.lines,
			time: (now / 1000) % 1000,
			motion: still.matches ? 0 : 1,
			faults: [settings.snow, settings.jitter, settings.flicker, settings.roll],
			lit: settings.lit,
			scene: SCENES.indexOf(settings.scene),
			raster: raster(now),
			plan,
			keep: lasts > 1 ? Math.exp(-passed / lasts) : 0,
		})
	}

	canvas.addEventListener('webglcontextlost', (e) => e.preventDefault(), { signal })
	canvas.addEventListener(
		'webglcontextrestored',
		() => {
			tube?.restore()
			ink()
			tube?.upload(painter.canvas)
		},
		{ signal },
	)
	const sizes = new ResizeObserver(layout)
	sizes.observe(shell)
	update(keep)
	// Again once the terminal's font is here, which changes every line.
	void document.fonts.ready.then(() => !gone && keep())
	// The badge and the labels change size when their fonts come.
	void inked().finally(() => !gone && layout())
	// Browsers allow sound only once something has been pressed; a reload with the mode on is quiet.
	if (warm && navigator.userActivation?.hasBeenActive) clicks.power(true, settings.clicks)
	requestAnimationFrame(loop)

	return {
		update: () => update(),
		dispose() {
			gone = true
			hear()
			shut?.()
			const keep = held(scroll)
			ends.abort()
			sizes.disconnect()
			unrow()
			popups.dispose()
			panel.dispose()
			for (const el of [shell, keyRow, settingsBox]) el.remove()
			canvas.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext()
			delete page.dataset.crt
			delete page.dataset.crtPhosphor
			delete page.dataset.crtKeys
			delete scroll.dataset.crtScreen
			scroll.inert = false
			scroll.style.translate = ''
			for (const name of Object.keys(vars)) host.style.removeProperty(name)
			keep()
		},
	}
}
