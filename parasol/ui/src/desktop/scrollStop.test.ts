// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { needsStop } from './scrollStop'

/** A box that scrolls (or not) by its sizes, as jsdom does no layout. */
function box(html: string, scrolls: boolean) {
	const el = document.createElement('div')
	el.style.overflowY = 'auto'
	el.innerHTML = html
	Object.defineProperty(el, 'clientHeight', { value: 100 })
	Object.defineProperty(el, 'scrollHeight', { value: scrolls ? 300 : 100 })
	document.body.append(el)
	return el
}

describe('scrollStop', () => {
	it('a region that scrolls with nothing focusable inside needs its own tab stop', () => {
		expect(needsStop(box('<p>Release notes</p>', true))).toBe(true)
	})
	it('one that holds a button or a link, or does not scroll, does not', () => {
		expect(needsStop(box('<button>Copy</button>', true))).toBe(false)
		expect(needsStop(box('<a href="/x">x</a>', true))).toBe(false)
		expect(needsStop(box('<p>Short</p>', false))).toBe(false)
	})
	it('a disabled button or a tabindex -1 element is no stop', () => {
		expect(needsStop(box('<button disabled>Copy</button><div tabindex="-1">x</div>', true))).toBe(true)
	})
})
