/**
 * The phone app: the same web app inside a native shell (Capacitor; see docs/mobile-app.md).
 * In a browser none of this runs.
 */
import { setKeyboardInset, setKeyboardToolbarHost, type KeyboardCardItem, type KeyboardTool } from '@parasolui/editor/keyboard'
import { setPictureHost } from '@parasolui/ui/picture'
import { canRecordHere, recordHere } from './editor/audio-embeds.svelte'

type Shell = { isNativePlatform?: () => boolean }

const reducedMotion = () => document.documentElement.dataset.parasolMotion === 'reduced' || matchMedia('(prefers-reduced-motion: reduce)').matches

/** Whether this is the phone app, not a browser tab or the installed web app. */
export const isNativeApp = () => (globalThis as { Capacitor?: Shell }).Capacitor?.isNativePlatform?.() === true

/**
 * The shell's keyboard covers the web view without resizing it, and says how tall it is. The app
 * ends at its top edge (`--pw-keyboard`, app.css), the editor's bar sits on it, and the caret is
 * brought back into view.
 */
function followKeyboard() {
	const set = (px: number) => {
		document.documentElement.style.setProperty('--pw-keyboard', `${px}px`)
		document.documentElement.toggleAttribute('data-keyboard', px > 0)
		setKeyboardInset(px)
	}
	let watched: Element | null = null
	/** The line being written is where caretUp put it: you haven't scrolled since. */
	let inPlace = false
	const grown = new ResizeObserver(() => {
		if (inPlace && document.documentElement.hasAttribute('data-keyboard')) caretUp(false)
	})
	/** A photo that loads above the line being written pushes it down: it is brought back, unless you scrolled away. */
	const watch = (text: Element) => {
		inPlace = true
		if (text === watched) return
		grown.disconnect()
		grown.observe((watched = text))
	}
	document.addEventListener('touchmove', () => (inPlace = false), { capture: true, passive: true })
	/**
	 * Brings the caret above the keyboard, with two one-line blocks' room under it (the note's
	 * scroll-padding, app.css), or as much as there is with the caret still in view. A phone's note runs
	 * on behind the keyboard, so to the editor a line back there is in view already.
	 */
	const caretUp = (smooth: boolean) => {
		const now = getSelection()
		const node = now?.focusNode
		const el = node instanceof Element ? node : node?.parentElement
		const scroller = el?.closest('.ProseMirror')?.closest<HTMLElement>('.dv-scroll')
		if (!now?.rangeCount || !el || !scroller) return
		const at = document.createRange()
		at.setStart(node!, now.focusOffset)
		// An empty line's caret has no box of its own: the line's is used.
		const own = at.getBoundingClientRect()
		const caret = own.height ? own : el.getBoundingClientRect()
		const { scrollPaddingBottom, scrollPaddingTop } = getComputedStyle(scroller)
		const under = caret.bottom - (scroller.getBoundingClientRect().bottom - (parseFloat(scrollPaddingBottom) || 0))
		const over = caret.top - scroller.getBoundingClientRect().top - (parseFloat(scrollPaddingTop) || 0)
		watch(el.closest('.ProseMirror')!)
		const by = Math.min(under, over)
		if (by > 0) scroller.scrollBy({ top: by, behavior: smooth && !reducedMotion() ? 'smooth' : 'instant' })
	}
	/** The keyboard is coming up: the line pops into place, now and for whatever iOS moves in the next moment. */
	let raisedAt = -Infinity
	const reveal = () => {
		raisedAt = performance.now()
		const field = document.activeElement
		if (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) return field.scrollIntoView({ block: 'nearest' })
		caretUp(false)
	}
	window.addEventListener('keyboardWillShow', (e) => {
		set((e as Event & { keyboardHeight?: number }).keyboardHeight ?? 0)
		requestAnimationFrame(reveal)
	})
	// And as you type or move the caret. Typing keeps up with the keys; a tap's move with the keyboard already up is eased.
	let frame = 0
	let typedAt = -Infinity
	document.addEventListener('beforeinput', () => (typedAt = performance.now()), true)
	document.addEventListener('selectionchange', () => {
		if (frame || !document.documentElement.hasAttribute('data-keyboard')) return
		frame = requestAnimationFrame(() => {
			frame = 0
			const now = performance.now()
			caretUp(now - typedAt > 150 && now - raisedAt > 500)
		})
	})
	window.addEventListener('keyboardDidShow', reveal)
	window.addEventListener('keyboardWillHide', () => set(0))
	// The bar of tools is up with no keyboard under it, because a Mac's or a Bluetooth keyboard types
	// (iPhone Mirroring): the page ends above the bar. 0 when it has gone (KeyboardToolbarPlugin).
	window.addEventListener('keyboardBarCovers', (e) => {
		const px = (e as Event & { height?: number }).height ?? 0
		set(px)
		if (px) requestAnimationFrame(reveal)
	})
}

let paint: CanvasRenderingContext2D | null | undefined
/** CSS colors (a token's `var()` too) as `#rrggbb`, as the page draws them now: one look at the page and one at the canvas for all of them. */
function cssHexes(colors: string[]): string[] {
	paint ??= document.createElement('canvas').getContext('2d', { willReadFrequently: true })
	if (!paint || !colors.length) return colors.map(() => '')
	const probes = document.createElement('span')
	for (const css of colors) probes.appendChild(document.createElement('span')).style.color = css
	document.body.append(probes)
	const context = paint
	;[...probes.children].forEach((probe, i) => {
		context.fillStyle = getComputedStyle(probe).color
		context.fillRect(i, 0, 1, 1)
	})
	probes.remove()
	const { data } = context.getImageData(0, 0, colors.length, 1)
	return colors.map((_, i) => `#${[...data.slice(i * 4, i * 4 + 3)].map((n) => n.toString(16).padStart(2, '0')).join('')}`)
}
/** A CSS color as `#rrggbb`. */
export const cssHex = (css: string): string => cssHexes([css])[0]

export type CardColors = { background: string; foreground: string; muted: string; border: string; destructive: string; chart: string[] }

/** The theme's colors as `#rrggbb`, for the shell's cards: they are drawn outside the page, so they can't read the tokens. */
export function cardColors(): CardColors {
	if (!kept) {
		const [background, foreground, muted, border, destructive, ...chart] = cssHexes(['--background', '--foreground', '--muted-foreground', '--border', '--destructive', ...[1, 2, 3, 4, 5, 6, 7, 8].map((n) => `--parasol-chart-${n}`)].map((token) => `var(${token})`))
		kept = { background, foreground, muted, border, destructive, chart }
	}
	return kept
}
/** The colors as last read, until the theme changes: a card mustn't wait for them. */
let kept: CardColors | null = null

/** Once the app has settled: what a first card would otherwise wait for (its colors, the plugin, iOS's own views). */
function readyCards() {
	let timer: ReturnType<typeof setTimeout> | undefined
	const read = (wait: number) => {
		kept = null
		clearTimeout(timer)
		timer = setTimeout(cardColors, wait)
	}
	new MutationObserver(() => read(500)).observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })
	setTimeout(() => void import('./phone/native-cards').then((cards) => cards.prepareCards()), 2000)
	read(1500)
}

type ToolbarPlugin = {
	update(options: { tools: KeyboardTool[] }): Promise<void>
	setAppearance(options: { dark: boolean; system?: boolean }): Promise<void>
	hide(): Promise<void>
	addListener(event: 'tool', listener: (pressed: { id: string }) => void): Promise<unknown>
}

/** Whether the theme is System: the window then follows the phone, and the page follows the window. */
let followsSystem = false
let sayAppearance = (): void => {}
/** Says whether the theme is System (App.svelte, as the choice changes), so the shell stops holding the window light or dark. */
export function themeFollowsSystem(on: boolean): void {
	if (on === followsSystem) return
	followsSystem = on
	sayAppearance()
}

/**
 * The editor's tools are drawn by the shell, as a native bar on the keyboard (KeyboardToolbarPlugin,
 * ios/App/App/CapacitorView.swift): the editor says which tools there are, and runs the one pressed.
 */
async function nativeToolbar() {
	const { registerPlugin } = await import('@capacitor/core')
	const bar = registerPlugin<ToolbarPlugin>('KeyboardToolbar')
	// The keyboard, the bar and its menus are light or dark as the app's theme is, not as the phone is.
	// On System the theme is as the phone is, and the window is left to follow it: held light or
	// dark, the page would be told the phone is too, and never see its setting change.
	const root = document.documentElement
	const appearance = (): void => {
		void bar.setAppearance({ dark: root.classList.contains('dark-mode') || root.classList.contains('dark'), system: followsSystem })
	}
	sayAppearance = appearance
	new MutationObserver(appearance).observe(root, { attributes: true, attributeFilter: ['class'] })
	appearance()
	let run: (id: string) => void = () => {}
	// A card's row is pressed after the card took the keyboard away, and the bar with it: the last
	// editor that showed its tools still does it.
	let held = run
	await bar.addListener('tool', ({ id }) => (id.startsWith('card:') ? held : run)(id))
	// A card's swatches, as colors the shell can draw: it is outside the page and can't read the tokens.
	const hexes = new Map<string, string>()
	new MutationObserver(() => hexes.clear()).observe(root, { attributes: true, attributeFilter: ['class'] })
	const hex = (css?: string) => {
		if (!css) return undefined
		if (!hexes.has(css)) hexes.set(css, cssHex(css))
		return hexes.get(css)
	}
	const drawn = (rows: KeyboardCardItem[]): KeyboardCardItem[] => rows.map((row) => ({ ...row, color: hex(row.color), tint: hex(row.tint), items: row.items && drawn(row.items) }))
	setKeyboardToolbarHost({
		show(tools, press) {
			// The app's own tool, after Image: record into the note (lib/recorder).
			const at = Math.max(tools.findIndex((t) => t.id === 'image'), tools.findIndex((t) => t.id === 'add')) + 1
			const all = at > 0 && canRecordHere() ? [...tools.slice(0, at), { id: 'record', label: 'Record audio' }, ...tools.slice(at)] : tools
			run = held = (id) => (id === 'record' ? void recordHere() : press(id))
			void bar.update({ tools: all.map((tool) => (tool.card ? { ...tool, card: drawn(tool.card) } : tool)) })
		},
		hide() {
			run = () => {}
			void bar.hide()
		},
		card: (title, rows, press) => void import('./phone/native-cards').then((cards) => cards.blockOnCard(title, rows, press)),
		lift: () => void import('./phone/native-cards').then((cards) => cards.tick()),
	})
}

/** Set up the shell: where the app ends for the keyboard, and the bar of tools on it. */
export async function startNativeApp() {
	if (!isNativeApp()) return
	followKeyboard()
	readyCards()
	setPictureHost({
		copy: async (png) => (await import('./phone/native-cards')).copyImage(png),
		share: async (picture, name) => (await import('./phone/native-cards')).shareFile(picture, name),
		view: (img, share) => void import('./phone/native-cards').then((cards) => cards.viewPhoto(img, share)),
	})
	try {
		await nativeToolbar()
	} catch (e) {
		console.warn('The keyboard toolbar could not be set up', e)
	}
}
