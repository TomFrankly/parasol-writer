/**
 * The start of a visit: when its first screen is on the page, and what waits for that.
 *
 * The first screen is the note a phone's visit starts on, drawn from a kept copy and then by the
 * database's own page (first-screen.ts, App.svelte), or home when there is no note.
 */

/** The phone app (as native.ts's isNativeApp, which can't be imported here: it loads the editor, which loads this). */
const isNativeApp = () => (globalThis as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.() === true

/** The part of a note's page that scrolls: the nearest box round the editor in `within` that does. */
export function noteScroller(within: string): HTMLElement | null {
	for (let el = document.querySelector<HTMLElement>(`${within} .ProseMirror`)?.parentElement; el; el = el.parentElement) {
		const flow = getComputedStyle(el).overflowY
		if ((flow === 'auto' || flow === 'scroll') && el.scrollHeight > el.clientHeight + 1) return el
		if (el.matches(within)) break
	}
	return null
}

/** The pictures in a note's text that are blocks of their own (the kit's picture view), in the text's order. */
const pictureBlocks = (within: string) => [...document.querySelectorAll<HTMLElement>(`${within} .ProseMirror .ref-picture`)]

/** The size in pixels of each picture in the note in `within`, in order; null for one that isn't in (it hasn't been scrolled near). */
export function pictureSizes(within: string): ([number, number] | null)[] {
	return pictureBlocks(within)
		.slice(0, 500)
		.map((block) => {
			const img = block.querySelector('img')
			return img && img.naturalWidth > 0 && img.naturalHeight > 0 ? [img.naturalWidth, img.naturalHeight] : null
		})
}

/**
 * Keeps the room of the pictures in `within` that aren't in yet, from their sizes as `pictureSizes`
 * gave them, so the text under them is where it was. The room is the kit's own (a picture whose
 * size is known before it loads: its picture view's `data-reserved`), which a loaded picture fills exactly.
 */
export function holdPictureRoom(within: string, sizes: readonly ([number, number] | null)[] | undefined): void {
	if (!sizes?.length) return
	pictureBlocks(within).forEach((block, i) => {
		const size = sizes[i]
		if (!size || block.hasAttribute('data-reserved') || (block.querySelector('img')?.naturalWidth ?? 0) > 0) return
		block.setAttribute('data-reserved', '')
		block.style.setProperty('--ref-picture-w', String(size[0]))
		block.style.setProperty('--ref-picture-h', String(size[1]))
	})
}

/**
 * Resolves when the pictures on screen in `within` (or just off it) are in or have failed, or after
 * `longest` ms. The ones further off aren't waited for: they load when they are scrolled near.
 */
export function picturesIn(within: string, longest = 1000): Promise<void> {
	const near = (img: HTMLImageElement) => {
		const box = img.getBoundingClientRect()
		return box.bottom > -200 && box.top < window.innerHeight + 200
	}
	const waiting = [...document.querySelectorAll<HTMLImageElement>(`${within} .ProseMirror img`)].filter((img) => !img.complete && near(img))
	if (!waiting.length) return Promise.resolve()
	const each = waiting.map(
		(img) =>
			new Promise<void>((ok) => {
				img.addEventListener('load', () => ok(), { once: true })
				img.addEventListener('error', () => ok(), { once: true })
			}),
	)
	return Promise.race([Promise.all(each).then(() => {}), new Promise<void>((ok) => setTimeout(ok, longest))])
}

/**
 * Runs `then` when a note's text is on the page in `within`, or after `longest` ms if it never is
 * (a note that failed to open). Returns a way to stop waiting.
 */
export function whenNoteDrawn(within: string, then: () => void, longest = 3000): () => void {
	const there = () => !!document.querySelector(`${within} .ProseMirror`)
	let over = false
	const stop = () => {
		over = true
		watch.disconnect()
		clearTimeout(cap)
	}
	const finish = () => {
		if (over) return
		stop()
		then()
	}
	const watch = new MutationObserver(() => there() && finish())
	const cap = setTimeout(finish, longest)
	if (there()) finish()
	else watch.observe(document.body, { childList: true, subtree: true })
	return stop
}

/** Settled a moment after the first screen is painted, or a few seconds in when no one says it is. */
let settle: () => void = () => {}
const settled = new Promise<void>((done) => (settle = done))
if (isNativeApp()) setTimeout(settle, 6000)

/**
 * Waits for the first screen to be painted (the phone app; no wait in a browser). For what would
 * hold the page up just then: the first audio player made stops the page for as long as WebKit
 * takes to set up sound, which was 0.6 s in the Simulator, right as the note appeared.
 */
export const afterLaunch = (): Promise<void> => (isNativeApp() ? settled : Promise.resolve())

/** Says the first screen is on the page: what waited for it goes ahead once it has been painted. */
export function firstScreenDrawn(): void {
	requestAnimationFrame(() => setTimeout(settle, 300))
	setTimeout(settle, 600)
}
