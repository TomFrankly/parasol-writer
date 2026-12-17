// Focus mode's bar (focus-bars.ts): the slide time, lifting and hiding in order, and what keeps it
// shown or hidden: the pointer's bands, an open menu, a block drag. That the text doesn't move is
// measured in a real browser (apps/catalog/tests/focus-mode.spec.ts); jsdom has no layout.
import { afterEach, describe, expect, it } from 'vitest'
import { FocusBars, slideDuration } from './focus-bars'

const frames = (n = 2) => new Promise((r) => setTimeout(r, 20 * n))

function make() {
	const page = document.createElement('article')
	const bar = document.createElement('header')
	const trigger = document.createElement('button')
	trigger.setAttribute('aria-expanded', 'false')
	trigger.setAttribute('aria-haspopup', 'menu')
	const toggle = document.createElement('button')
	toggle.setAttribute('aria-expanded', 'true')
	bar.append(trigger, toggle)
	const scroll = document.createElement('div')
	page.append(bar, scroll)
	document.body.append(page)
	const bars = new FocusBars({ page, bar, scroll })
	const move = (y: number) => document.dispatchEvent(new MouseEvent('pointermove', { clientY: y }))
	return { page, bar, trigger, scroll, bars, move }
}

afterEach(() => {
	document.body.innerHTML = ''
	document.body.className = ''
})

describe('slideDuration', () => {
	it('is 250 ms for a 46 px bar, 1.5 ms more a px, 400 at most, none under reduced motion', () => {
		expect(slideDuration(46)).toBe(250)
		expect(slideDuration(30)).toBe(250)
		expect(slideDuration(86)).toBe(310)
		expect(slideDuration(300)).toBe(400)
		expect(slideDuration(86, true)).toBe(0)
	})
})

describe('FocusBars', () => {
	it('lifts the bar first, hides it a frame later, and lets it back into the flow on leaving', async () => {
		const { page, bars } = make()
		bars.set(true)
		expect(page.hasAttribute('data-focus-lifted')).toBe(true)
		expect(page.hasAttribute('data-focus-hidden')).toBe(false)
		expect(page.style.getPropertyValue('--dv-focus-slide')).toBe('250ms')
		await frames()
		expect(page.hasAttribute('data-focus-hidden')).toBe(true)
		bars.set(false)
		// Slides back in first, still out of the flow.
		expect(page.hasAttribute('data-focus-hidden')).toBe(false)
		expect(page.hasAttribute('data-focus-lifted')).toBe(true)
		await new Promise((r) => setTimeout(r, 320))
		expect(page.hasAttribute('data-focus-lifted')).toBe(false)
		expect(page.style.getPropertyValue('--dv-focus-room')).toBe('')
		bars.destroy()
	})

	it('comes back within 24 px of the top and stays within 112', async () => {
		const { page, bars, move } = make()
		bars.set(true)
		await frames()
		move(60)
		expect(page.hasAttribute('data-focus-hidden')).toBe(true)
		move(10)
		expect(page.hasAttribute('data-focus-hidden')).toBe(false)
		move(100)
		expect(page.hasAttribute('data-focus-hidden')).toBe(false)
		move(130)
		expect(page.hasAttribute('data-focus-hidden')).toBe(true)
		bars.destroy()
	})

	it('stays while one of its menus is open, wherever the pointer goes', async () => {
		const { page, bars, move, trigger } = make()
		bars.set(true)
		await frames()
		move(10)
		trigger.setAttribute('aria-expanded', 'true')
		move(400)
		expect(page.hasAttribute('data-focus-hidden')).toBe(false)
		trigger.setAttribute('aria-expanded', 'false')
		await frames(1)
		// A pane's toggle saying its pane is open (aria-expanded, no popup) doesn't hold it.
		expect(page.hasAttribute('data-focus-hidden')).toBe(true)
		bars.destroy()
	})

	it('stays hidden while a block is dragged, even at the top edge', async () => {
		const { page, bars, move } = make()
		bars.set(true)
		await frames()
		document.body.classList.add('drag-drop-active')
		move(5)
		expect(page.hasAttribute('data-focus-hidden')).toBe(true)
		document.body.classList.remove('drag-drop-active')
		await frames(1)
		expect(page.hasAttribute('data-focus-hidden')).toBe(false)
		bars.destroy()
	})

	it('stays while something in it has focus', async () => {
		const { page, bars, trigger } = make()
		bars.set(true)
		await frames()
		trigger.focus()
		await frames(1)
		expect(page.hasAttribute('data-focus-hidden')).toBe(false)
		trigger.blur()
		await frames(1)
		expect(page.hasAttribute('data-focus-hidden')).toBe(true)
		bars.destroy()
	})

	it('stays while something that comes with it (the table of contents rail) has focus', async () => {
		const page = document.createElement('article')
		const bar = document.createElement('header')
		const scroll = document.createElement('div')
		const rail = document.createElement('nav')
		const link = document.createElement('a')
		link.href = '#h'
		rail.append(link)
		page.append(bar, scroll, rail)
		document.body.append(page)
		let shown: HTMLElement | null = rail
		const bars = new FocusBars({ page, bar, scroll, with: () => [shown] })
		bars.set(true)
		await frames()
		expect(page.hasAttribute('data-focus-hidden')).toBe(true)
		link.focus()
		await frames(1)
		expect(page.hasAttribute('data-focus-hidden')).toBe(false)
		// The rail gone (no headings): only the bar's own hold it.
		shown = null
		document.dispatchEvent(new MouseEvent('pointermove', { clientY: 400 }))
		expect(page.hasAttribute('data-focus-hidden')).toBe(true)
		bars.destroy()
	})
})

describe('FocusBars with a lead bar', () => {
	it('lifts the bar above the page with it, slides both by their room, and puts it back', async () => {
		const pane = document.createElement('div')
		const lead = document.createElement('nav')
		const page = document.createElement('article')
		const bar = document.createElement('header')
		const scroll = document.createElement('div')
		page.append(bar, scroll)
		pane.append(lead, page)
		document.body.append(pane)
		// jsdom lays nothing out: the bars' heights.
		Object.defineProperty(lead, 'offsetHeight', { value: 36 })
		Object.defineProperty(bar, 'offsetHeight', { value: 46 })
		const bars = new FocusBars({ page, bar, scroll, lead: () => lead })
		bars.set(true)
		expect(page.style.getPropertyValue('--dv-focus-lead')).toBe('36px')
		expect(page.style.getPropertyValue('--dv-focus-room')).toBe('82px')
		expect(lead.style.marginBottom).toBe('-36px')
		expect(pane.style.overflow).toBe('clip')
		await frames()
		expect(page.hasAttribute('data-focus-hidden')).toBe(true)
		expect(lead.style.transform).toBe('translateY(-82px)')
		bars.set(false)
		expect(lead.style.transform).toBe('')
		await new Promise((r) => setTimeout(r, 400))
		expect(lead.style.marginBottom).toBe('')
		expect(pane.style.overflow).toBe('')
		expect(page.style.getPropertyValue('--dv-focus-lead')).toBe('')
		bars.destroy()
	})
})

describe('FocusBars on touch', () => {
	const touch = (y: number) => document.dispatchEvent(Object.assign(new MouseEvent('pointerdown', { clientY: y }), { pointerType: 'touch' }))
	const scrollTo = (el: HTMLElement, top: number) => {
		el.scrollTop = top
		el.dispatchEvent(new Event('scroll'))
	}

	it('comes back when the reader scrolls up, and goes when they scroll down', async () => {
		const { page, scroll, bars } = make()
		Object.defineProperty(scroll, 'scrollTop', { value: 400, writable: true })
		bars.set(true)
		await frames(3)
		touch(300)
		expect(page.hasAttribute('data-focus-hidden')).toBe(true)
		scrollTo(scroll, 380)
		expect(page.hasAttribute('data-focus-hidden')).toBe(false)
		scrollTo(scroll, 384)
		expect(page.hasAttribute('data-focus-hidden')).toBe(false)
		scrollTo(scroll, 420)
		expect(page.hasAttribute('data-focus-hidden')).toBe(true)
		bars.destroy()
	})

	it('comes back on a tap near the top, for a page that cannot scroll', async () => {
		const { page, bars } = make()
		bars.set(true)
		await frames(3)
		touch(200)
		expect(page.hasAttribute('data-focus-hidden')).toBe(true)
		touch(30)
		expect(page.hasAttribute('data-focus-hidden')).toBe(false)
		bars.destroy()
	})

	it("ignores a finger's place: touching the text near the top doesn't count as pointing", async () => {
		const { page, bars } = make()
		bars.set(true)
		await frames(3)
		touch(300)
		document.dispatchEvent(Object.assign(new MouseEvent('pointermove', { clientY: 10 }), { pointerType: 'touch' }))
		expect(page.hasAttribute('data-focus-hidden')).toBe(true)
		bars.destroy()
	})
})
