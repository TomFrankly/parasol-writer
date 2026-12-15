// A fixed element placed from window pixels lands there inside an embedder's contained frame too.
import { afterEach, describe, expect, it } from 'vitest'
import { fixedAt, placeOver } from './fixed-place'

afterEach(() => document.body.replaceChildren())

describe('fixedAt', () => {
	it('moves a window box into the contained frame the element is placed against', () => {
		const frame = document.body.appendChild(document.createElement('div'))
		frame.style.contain = 'strict'
		frame.getBoundingClientRect = () => new DOMRect(161, 272, 800, 600)
		const el = frame.appendChild(document.createElement('div'))
		fixedAt(() => ({ left: 661, top: 502, width: 120, height: 30 }))(el)
		expect([el.style.left, el.style.top, el.style.width, el.style.height]).toEqual(['500px', '230px', '120px', '30px'])
	})
	it('leaves window pixels as they are with no frame', () => {
		const el = document.body.appendChild(document.createElement('div'))
		fixedAt(() => ({ left: 661, top: 502 }))(el)
		expect([el.style.left, el.style.top, el.style.width]).toEqual(['661px', '502px', ''])
	})
})

describe('placeOver', () => {
	const view = { width: 1000, height: 600 }
	const size = { width: 224, height: 300 }
	it('opens on the value when it fits', () => {
		expect(placeOver({ left: 100, top: 50 }, size, view)).toEqual({ left: 100, top: 50 })
	})
	it('moves left and up to stay inside the window, by the margin', () => {
		expect(placeOver({ left: 900, top: 500 }, size, view)).toEqual({ left: 1000 - 8 - 224, top: 600 - 8 - 300 })
	})
	it('keeps the margin at the left and top when the window is smaller than the box', () => {
		expect(placeOver({ left: 50, top: 50 }, size, { width: 200, height: 200 })).toEqual({ left: 8, top: 8 })
	})
	it('stays inside a clipping frame that starts partway down the window (a demo on a page)', () => {
		const frame = { left: 80, top: 60, width: 900, height: 500 }
		expect(placeOver({ left: 300, top: 450 }, size, frame)).toEqual({ left: 300, top: 60 + 500 - 8 - 300 })
		expect(placeOver({ left: 20, top: 20 }, size, frame)).toEqual({ left: 88, top: 68 })
	})
})
