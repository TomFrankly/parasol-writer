// barEdges: a bar's first glyph and its last control end on the bar gutter. jsdom lays nothing
// out, so each element's box and each text's rects are given here.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { barEdges, barInk } from './bar-edges'

type Box = { left: number; right: number; width?: number; height?: number }
const rect = (b: Box) => ({ ...b, top: 0, bottom: b.height ?? 16, width: b.width ?? b.right - b.left, height: b.height ?? 16, x: b.left, y: 0, toJSON() {} }) as DOMRect

/** Gives `el` a box. */
const place = (el: Element, b: Box) => vi.spyOn(el, 'getBoundingClientRect').mockReturnValue(rect(b))
/** Text nodes' rects, by their text. */
let texts: Record<string, Box> = {}

afterEach(() => {
	vi.restoreAllMocks()
	texts = {}
	document.body.innerHTML = ''
})

function stubRanges() {
	vi.spyOn(document, 'createRange').mockImplementation(() => {
		let node: Node | null = null
		return {
			selectNodeContents: (n: Node) => (node = n),
			getClientRects: () => {
				const b = node && texts[node.textContent ?? '']
				return (b ? [rect(b)] : []) as unknown as DOMRectList
			},
		} as unknown as Range
	})
}

/** A bar 0–400 wide, padded 24 a side, with a ghost Back button (glyph 8 in) and a ghost ⋯ at the end (glyph 6 in). */
function bar(gutter = true) {
	document.body.innerHTML = `
		<div id="bar" style="padding-left: 24px; padding-right: 24px${gutter ? '; --parasol-bar-gutter: 24px' : ''}">
			<button id="back" data-slot="button" data-variant="ghost"><svg id="back-icon"></svg></button>
			<span id="title">Orders</span>
			<span class="sr-only" id="sr">Back to the list</span>
			<button id="more" data-slot="button" data-variant="ghost"><svg id="more-icon"></svg></button>
		</div>`
	const $ = (id: string) => document.getElementById(id)!
	place($('bar'), { left: 0, right: 400 })
	place($('back'), { left: 24, right: 52 })
	place($('back-icon'), { left: 32, right: 48 })
	place($('sr'), { left: 60, right: 61, width: 1, height: 1 })
	texts['Back to the list'] = { left: 60, right: 61, width: 1, height: 1 }
	texts.Orders = { left: 60, right: 110 }
	place($('more'), { left: 348, right: 376 })
	place($('more-icon'), { left: 354, right: 370 })
	stubRanges()
	return $('bar')
}

describe('barInk', () => {
	it('spans the glyphs: text and icons, not a ghost button’s box, nor a visually hidden label', () => {
		expect(barInk(bar())).toEqual({ left: 32, right: 370 })
	})

	it('counts a control that draws its box at rest by the box, and skips what isn’t shown', () => {
		const b = bar()
		const more = document.getElementById('more')!
		more.dataset.variant = 'default'
		expect(barInk(b)).toEqual({ left: 32, right: 376 })
		more.style.visibility = 'hidden'
		expect(barInk(b)?.right).toBe(110)
	})

	it('clips what a scroller cuts off, and is null for a bar that draws nothing', () => {
		document.body.innerHTML = `<div id="bar"><div id="clip" style="overflow: hidden"><span>A long title</span></div></div>`
		place(document.getElementById('bar')!, { left: 0, right: 400 })
		place(document.getElementById('clip')!, { left: 24, right: 200 })
		texts['A long title'] = { left: 24, right: 520 }
		stubRanges()
		expect(barInk(document.getElementById('bar')!)).toEqual({ left: 24, right: 200 })
		document.body.innerHTML = `<div id="empty"></div>`
		expect(barInk(document.getElementById('empty')!)).toBeNull()
	})
})

describe('barEdges', () => {
	it('takes the first and last controls’ padding off the bar’s own where a bar gutter is set', () => {
		const b = bar()
		const stop = barEdges()(b)
		expect(b.style.getPropertyValue('--parasol-bar-hang-start')).toBe('8px')
		expect(b.style.getPropertyValue('--parasol-bar-hang-end')).toBe('6px')
		;(stop as () => void)()
	})

	it('leaves the bar alone where no bar gutter is set (a page’s column)', () => {
		const b = bar(false)
		const stop = barEdges()(b)
		expect(b.style.getPropertyValue('--parasol-bar-hang-start')).toBe('')
		expect(b.style.getPropertyValue('--parasol-bar-hang-end')).toBe('')
		;(stop as () => void)()
	})

	it('hangs nothing at an end whose glyph sits far in (nothing there) or right on the edge', () => {
		const b = bar()
		document.getElementById('more')!.remove()
		document.getElementById('back')!.remove()
		texts.Orders = { left: 24, right: 110 }
		const stop = barEdges()(b)
		expect(b.style.getPropertyValue('--parasol-bar-hang-start')).toBe('')
		expect(b.style.getPropertyValue('--parasol-bar-hang-end')).toBe('')
		;(stop as () => void)()
	})
})
