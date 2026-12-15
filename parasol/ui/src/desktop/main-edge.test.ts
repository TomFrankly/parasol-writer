// The main area follows the Sidebar's edge: laid out at its new size at once, its near edge a clip
// that moves with the Sidebar's, its far edge still. What the Sidebar moves stops at the desktop
// shell, so an embedded shell measures nothing of the page around it.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { followSidebar } from './main-edge'
import { followers } from '../motion/reveal'
import { applyLook, LOOK_DEFAULT, lookRootOf } from '../look.svelte'

afterEach(() => {
	document.body.replaceChildren()
	delete document.documentElement.dataset.parasolLayout
})

/** A main area whose box is `left`..`right` in the window and that records its motions. */
function mainAt(left: number, right: number) {
	const main = document.body.appendChild(document.createElement('main'))
	main.style.marginInlineStart = '8px'
	main.style.paddingInlineStart = '0px'
	main.getBoundingClientRect = () => new DOMRect(left, 0, right - left, 400)
	Object.defineProperty(main, 'offsetWidth', { configurable: true, get: () => right - left - parseFloat(main.style.marginInlineStart) + 8 })
	const motions: { keyframes: Keyframe[]; options: KeyframeAnimationOptions; cancel: () => void }[] = []
	main.animate = vi.fn((keyframes: Keyframe[], options: KeyframeAnimationOptions) => {
		const m = { keyframes, options, cancel: vi.fn(), finished: new Promise<Animation>(() => {}) }
		motions.push(m)
		return m as unknown as Animation
	}) as unknown as typeof main.animate
	return { main, motions }
}

describe('followSidebar', () => {
	it('opening: keeps the old near edge for the motion and clips it in to the new one', () => {
		const { main, motions } = mainAt(300, 900)
		const stop = followSidebar(main, { left: 100, right: 900 }, { duration: 200, easing: 'ease' })
		// 200px narrower: its box reaches back to the old edge, its content where it now is.
		expect(main.style.marginInlineStart).toBe('-192px')
		expect(main.style.paddingInlineStart).toBe('200px')
		expect(motions[0]!.keyframes.map((k) => k.clipPath)).toEqual(['inset(0 0 0 0px round 0px 0px 0px 0px)', 'inset(0 0 0 200px round 0px 0px 0px 0px)'])
		// The card's edge layer is scaled from the far edge to stay on the clip.
		expect(motions[1]!.options.pseudoElement).toBe('::after')
		expect(motions[1]!.keyframes[0]!.transformOrigin).toBe('right center')
		stop()
		expect([main.style.marginInlineStart, main.style.paddingInlineStart]).toEqual(['8px', '0px'])
		expect(motions.every((m) => (m.cancel as ReturnType<typeof vi.fn>).mock.calls.length === 1)).toBe(true)
	})
	it('collapsing: laid out at its new, wider size, the clip uncovers its near side', () => {
		const { main, motions } = mainAt(100, 900)
		followSidebar(main, { left: 300, right: 900 }, { duration: 200, easing: 'ease' })
		expect(main.style.marginInlineStart).toBe('8px')
		expect(motions[0]!.keyframes.map((k) => k.clipPath)).toEqual(['inset(0 0 0 200px round 0px 0px 0px 0px)', 'inset(0 0 0 0px round 0px 0px 0px 0px)'])
	})
	it('does nothing when the near edge kept its place', () => {
		const { main, motions } = mainAt(300, 900)
		followSidebar(main, { left: 300, right: 900 }, { duration: 200, easing: 'ease' })
		expect(motions).toEqual([])
	})
})

describe('what the Sidebar moves', () => {
	it('stops at the desktop shell', () => {
		const page = document.body.appendChild(document.createElement('div'))
		const box = page.appendChild(document.createElement('div'))
		const after = page.appendChild(document.createElement('p'))
		const shell = box.appendChild(document.createElement('div'))
		shell.setAttribute('data-parasol-desktop-shell', '')
		const nav = shell.appendChild(document.createElement('nav'))
		const main = shell.appendChild(document.createElement('main'))
		// jsdom lays nothing out: say each is in the layout.
		for (const el of [main, after]) Object.defineProperty(el, 'offsetParent', { get: () => document.body })
		expect(followers(nav)).toEqual([main])
	})
})

describe('look roots', () => {
	it('the nearest ancestor with a look wins', () => {
		const outer = document.body.appendChild(document.createElement('div'))
		const inner = outer.appendChild(document.createElement('div'))
		const el = inner.appendChild(document.createElement('span'))
		expect(lookRootOf(el)).toBe(document.documentElement)
		outer.dataset.parasolLayout = 'float'
		expect(lookRootOf(el)).toBe(outer)
		applyLook(LOOK_DEFAULT, inner)
		expect(inner.hasAttribute('data-parasol-look')).toBe(true)
		expect(inner.hasAttribute('data-parasol-layout')).toBe(false)
		expect(lookRootOf(el)).toBe(inner)
	})
	it('marks no look root on <html>', () => {
		applyLook({ ...LOOK_DEFAULT, layout: 'float' })
		expect(document.documentElement.hasAttribute('data-parasol-look')).toBe(false)
		expect(document.documentElement.dataset.parasolLayout).toBe('float')
		applyLook(LOOK_DEFAULT)
	})
})
