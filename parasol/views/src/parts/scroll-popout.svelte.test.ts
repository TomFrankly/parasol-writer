// The scroll thumb popout (flourish 101): while a big list scrolls, a popout beside the
// scrollbar's thumb says where you are ("151 of 300"), under the group's name when grouped, and it
// fades a moment after the scrolling stops. A short list draws everything and shows none.
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { cleanup, render } from '@testing-library/svelte'
import { flushSync, tick } from 'svelte'
import ViewHost from '../ViewHost.svelte'
import { MemorySource } from '../sources/memory.svelte'
import { makeView } from '../core'
import type { Field } from '../core/model'
import { SCROLL_POPOUT_MS } from './ScrollPopout.svelte'
import { loadAll } from '../load-all'

// The layouts, the page's editor and the rich text field load on first use; these tests draw them at once.
beforeAll(loadAll)

afterEach(() => {
	cleanup()
	vi.useRealTimers()
})

const FIELDS: Field[] = [
	{ id: 'name', name: 'Name', type: 'text', primary: true },
	{ id: 'team', name: 'Team', type: 'choice', options: [{ id: 'a', label: 'Alpha' }, { id: 'b', label: 'Beta' }] },
]
const settle = async () => {
	for (let i = 0; i < 4; i++) await tick()
	flushSync()
}

/** A table of `n` rows whose scroller says it's 400px tall over `n` rows of 33px. */
async function table(n: number, group = false, target?: HTMLElement) {
	const rows = Array.from({ length: n }, (_, i) => ({ id: `r${i}`, values: { name: `Row ${i + 1}`, team: i < n / 2 ? 'a' : 'b' } }))
	const source = new MemorySource(FIELDS, rows)
	const view = $state(makeView(FIELDS, { kind: 'table' }))
	if (group) view.group = { field: 'team', collapsed: [] }
	render(ViewHost, target ? { target, props: { source, view } } : { source, view })
	await settle()
	const sc = document.querySelector('.dv-scroll') as HTMLElement
	Object.defineProperty(sc, 'clientHeight', { configurable: true, get: () => 400 })
	Object.defineProperty(sc, 'scrollHeight', { configurable: true, get: () => n * 33 + 400 })
	return sc
}
const scrollTo = async (sc: HTMLElement, y: number) => {
	sc.scrollTop = y
	sc.dispatchEvent(new Event('scroll'))
	await settle()
}
const pop = () => document.querySelector('[data-testid="scroll-popout"]') as HTMLElement | null

describe('scroll thumb popout', () => {
	it('says where a big list is while it scrolls, then fades', async () => {
		vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
		const sc = await table(300)
		expect(pop()).toBeNull()
		await scrollTo(sc, 150 * 33)
		expect(pop()?.classList.contains('shown')).toBe(true)
		expect(pop()?.getAttribute('aria-hidden')).toBe('true')
		expect(pop()?.textContent).toMatch(/\d+ of 300/)
		const at = Number(/(\d+) of/.exec(pop()!.textContent!)![1])
		expect(at).toBeGreaterThan(100)
		expect(at).toBeLessThan(200)
		vi.advanceTimersByTime(SCROLL_POPOUT_MS)
		await settle()
		expect(pop()?.classList.contains('shown')).toBe(false)
	})

	it('names the group in a grouped view', async () => {
		const sc = await table(300, true)
		await scrollTo(sc, 250 * 33)
		expect(pop()?.textContent).toContain('Beta')
	})

	it('sits beside the thumb inside an embedder\'s contained frame, not one frame offset away', async () => {
		// A frame at (200, 100), 800 wide, with `contain: strict`: what a fixed element is placed against.
		const frame = document.body.appendChild(document.createElement('div'))
		frame.style.contain = 'strict'
		frame.getBoundingClientRect = () => new DOMRect(200, 100, 800, 600)
		Object.defineProperty(frame, 'clientWidth', { configurable: true, get: () => 800 })
		const sc = await table(300, false, frame)
		sc.getBoundingClientRect = () => new DOMRect(250, 150, 600, 400)
		Object.defineProperty(sc, 'clientWidth', { configurable: true, get: () => 600 })
		await scrollTo(sc, 0)
		await scrollTo(sc, 150 * 33)
		const p = pop()!
		// The scroller's right edge is x=850 in the window, 650 in the frame: 150px from its right.
		expect(p.style.right).toBe('150px')
		// Its top is y=150 in the window, 50 in the frame; the thumb's middle is within the bar's 400px.
		const top = parseFloat(p.style.top)
		expect(top).toBeGreaterThan(50)
		expect(top).toBeLessThan(450)
		frame.remove()
	})

	it('shows none for a list short enough to draw at once', async () => {
		const sc = await table(20)
		await scrollTo(sc, 100)
		expect(pop()).toBeNull()
	})
})
