// The List, Gallery and Board scrollers fade their clipped ends (@parasolui/ui's listFade) only when
// the app turns it on (ViewHost's edgeFade): on a wide surface a fade distracts more than it helps.
// jsdom doesn't lay out, so each test gives the scroller a height to scroll.
import '@testing-library/jest-dom/vitest'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/svelte'
import { LIST_FADE_PX, listEdge, type EdgeFade } from '@parasolui/ui/list'
import ViewHost from './ViewHost.svelte'
import { MemorySource } from './sources/memory.svelte'
import { makeView, type Field } from './core'
import { loadAll } from './load-all'

// The layouts, the page's editor and the rich text field load on first use; these tests draw them at once.
beforeAll(loadAll)

afterEach(cleanup)

const FIELDS: Field[] = [
	{ id: 'name', name: 'Name', type: 'text', primary: true },
	{ id: 'status', name: 'Status', type: 'choice', options: [{ id: 'todo', label: 'To do', hue: 'blue' }] },
]
const ROWS = Array.from({ length: 6 }, (_, i) => ({ id: `r${i}`, values: { name: `Row ${i}`, status: 'todo' } }))

function host(kind: 'list' | 'gallery' | 'board', edgeFade?: EdgeFade) {
	const s = new MemorySource(structuredClone(FIELDS), structuredClone(ROWS))
	const view = $state(makeView(s.fields, { kind }))
	if (kind === 'board') view.group = { field: 'status', collapsed: [] }
	render(ViewHost, { source: s, view, ...(edgeFade === undefined ? {} : { edgeFade }) })
}

/** Makes `el` 100px tall with 1000px of rows, scrolled to `top`, and tells it it scrolled. */
async function scrollTo(el: HTMLElement, top: number) {
	Object.defineProperty(el, 'scrollHeight', { configurable: true, value: 1000 })
	Object.defineProperty(el, 'clientHeight', { configurable: true, value: 100 })
	el.scrollTop = top
	await fireEvent.scroll(el)
}

describe('views fade their clipped ends', () => {
	const scrollers = {
		list: () => screen.getByTestId('list'),
		gallery: () => screen.getByTestId('gallery'),
		board: () => document.querySelector<HTMLElement>('.dv-cards')!,
	}
	for (const [kind, scroller] of Object.entries(scrollers) as [keyof typeof scrollers, () => HTMLElement][]) {
		it(`${kind}: no fade by default, and a picked row keeps no clearance from the edge`, async () => {
			host(kind)
			const el = scroller()
			for (const top of [0, 400, 900]) {
				await scrollTo(el, top)
				expect(el).not.toHaveAttribute('data-fade-top')
				expect(el).not.toHaveAttribute('data-fade-bottom')
				expect(el.style.maskImage).toBe('')
			}
			expect(listEdge(el)).toBe(0)
		})

		it(`${kind} with edgeFade: the bottom fades at the top, both in the middle, the top at the end`, async () => {
			host(kind, true)
			expect(listEdge(scroller())).toBe(LIST_FADE_PX)
			const el = scroller()
			await scrollTo(el, 0)
			expect(el).toHaveAttribute('data-fade-bottom')
			expect(el).not.toHaveAttribute('data-fade-top')
			await scrollTo(el, 400)
			expect(el).toHaveAttribute('data-fade-top')
			expect(el).toHaveAttribute('data-fade-bottom')
			await scrollTo(el, 900)
			expect(el).toHaveAttribute('data-fade-top')
			expect(el).not.toHaveAttribute('data-fade-bottom')
		})

		it(`${kind} with edgeFade { fade, gap }: the gap insets the scroller and is the picked row's clearance`, async () => {
			host(kind, { fade: false, gap: 12 })
			const el = scroller()
			expect(el.style.marginBlock).toBe('12px')
			expect(listEdge(el)).toBe(12)
			await scrollTo(el, 400)
			expect(el).not.toHaveAttribute('data-fade-top')
			expect(el.style.maskImage).toBe('')
		})
	}
})
