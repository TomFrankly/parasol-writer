/**
 * Keeps the row you're working on where it is when the view changes width (design rule 103). When
 * a page opens beside a gallery or a list, the view narrows: cards move to fewer columns and items
 * wrap taller, so everything below the top shifts. The browser's own scroll anchoring keeps the
 * *top* item still, which pushes the card you just opened down from under the pointer, sometimes
 * off the screen. This holds the opened row (else the selected one, else the one last pressed or
 * focused by a key) at
 * the same height in the scroller through every step of the pane's ease, and lets the browser
 * anchor as usual when there's no such row.
 *
 *   <div class="dv-gallery" {@attach keepInPlace({ id: () => vm.opened, find, reveal })}>
 *
 * `find(id)` gives the row's element if it's drawn. `reveal(id)` draws it (a windowed layout's
 * `RowWindow.reveal`); the frames that follow put it back at its height.
 */
import { untrack } from 'svelte'

export type KeepInPlace = {
	/** The row to hold: the opened one. Falls back to the selected row, then the last one pressed. */
	id: () => string | null | undefined
	find: (id: string) => Element | null | undefined
	reveal?: (id: string) => unknown
	/** Takes a call to make when the rows are laid out at a new width the scroller's own doesn't show (a gallery holding its cards' width while a pane eases); null once the scroller goes. */
	relaid?: (changed: (() => void) | null) => void
}

/** How long the width stays still before the row's place is taken from where it is again. */
const SETTLE_MS = 250

export function keepInPlace(opts: KeepInPlace) {
	return (sc: HTMLElement) => {
		let held: { id: string; y: number } | null = null
		let pressed: string | null = null
		let width = sc.clientWidth
		let frame = 0

		/** The row to hold: `first` (the one just pressed, which the press opens or selects) wins over an earlier selection. */
		const pick = (first?: string | null) => {
			const id = opts.id() ?? first
			if (id) return id
			const sel = sc.querySelector('[data-row-id][aria-selected="true"]')
			return sel?.getAttribute('data-row-id') ?? pressed
		}
		const yOf = (el: Element) => el.getBoundingClientRect().top - sc.getBoundingClientRect().top
		/** Notes where the row is now, if it's on the screen. */
		const note = (first?: string | null): void => {
			const id = pick(first)
			const el = id ? opts.find(id) : null
			if (!id || !el) return void (held = null)
			const y = yOf(el)
			held = y + el.getBoundingClientRect().height > 0 && y < sc.clientHeight ? { id, y } : null
		}
		/** Puts the held row back at its height; draws it first if a windowed layout hasn't. */
		const restore = (): void => {
			if (!held) return
			const el = opts.find(held.id)
			if (!el) return void opts.reveal?.(held.id)
			const d = yOf(el) - held.y
			if (Math.abs(d) > 0.5) sc.scrollTop += d
		}
		// The layout catches up a frame or two after the width changes (a gallery counts its columns
		// in script), and a pane eases open over several frames: keep putting the row back every
		// frame until the width has been still for a moment, and don't take the moving row's
		// position as its new place meanwhile.
		let settleUntil = 0
		const settle = () => {
			restore()
			frame = performance.now() < settleUntil ? requestAnimationFrame(settle) : 0
		}
		/** The rows moved to a new width: put the row back now, and through the frames that follow. */
		const moved = () => {
			settleUntil = performance.now() + SETTLE_MS
			cancelAnimationFrame(frame)
			settle()
		}
		const onScroll = () => {
			if (!frame) note()
		}
		/** You scrolled while it settled: your scroll wins, and the row's place is taken again from there. */
		const onUserScroll = () => {
			if (!frame) return
			cancelAnimationFrame(frame)
			frame = 0
			settleUntil = 0
		}
		/** The row an event happened in: the one pressed, or the one focused when a key goes down. */
		const rowOf = (e: Event) => (e.target as Element | null)?.closest?.('[data-row-id]')?.getAttribute('data-row-id')
		// A press notes the row pressed even while the rows settle: it's where you see it now.
		const onDown = (e: PointerEvent) => {
			const row = rowOf(e)
			pressed = row ?? pressed
			if (row || !frame) note(row)
		}
		// A key can open the selected row (↵) or move the selection (arrows). Note the row now, before
		// an open narrows the view, and again next frame for a moved selection, unless the width has
		// changed by then: that place is already the reflowed one.
		const onKey = (e: KeyboardEvent) => {
			pressed = rowOf(e) ?? pressed
			if (!frame) note()
			requestAnimationFrame(() => frame || sc.clientWidth !== width || note())
		}
		const ro = new ResizeObserver(() => {
			const w = sc.clientWidth
			if (w === width) return void (frame || note())
			width = w
			// After layout and before paint: put the row back now, not a frame late.
			moved()
		})
		// Untracked: reading the opened row here would make Svelte rebuild the attachment every time a
		// row opens, and the rebuilt one would start at the narrowed width and never see the change.
		untrack(note)
		opts.relaid?.(moved)
		sc.addEventListener('scroll', onScroll, { passive: true })
		sc.addEventListener('pointerdown', onDown, true)
		sc.addEventListener('keydown', onKey, true)
		sc.addEventListener('wheel', onUserScroll, { passive: true })
		sc.addEventListener('touchmove', onUserScroll, { passive: true })
		ro.observe(sc)
		return () => {
			cancelAnimationFrame(frame)
			sc.removeEventListener('scroll', onScroll)
			sc.removeEventListener('pointerdown', onDown, true)
			sc.removeEventListener('keydown', onKey, true)
			sc.removeEventListener('wheel', onUserScroll)
			sc.removeEventListener('touchmove', onUserScroll)
			ro.disconnect()
			opts.relaid?.(null)
		}
	}
}
