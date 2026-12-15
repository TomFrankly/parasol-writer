// List, Table, Board and Gallery slide their items when the view re-sorts, filters or
// groups (flourish 8), and only then: not when a value, the view's look or its search changes. jsdom doesn't
// lay out or animate, so each row is placed by its order and Element.animate is recorded.
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render } from '@testing-library/svelte'
import { flushSync, tick } from 'svelte'
import ViewHost from './ViewHost.svelte'
import { MemorySource } from './sources/memory.svelte'
import { makeView, type Field } from './core'
import { loadAll } from './load-all'

// The layouts, the page's editor and the rich text field load on first use; these tests draw them at once.
beforeAll(loadAll)

const FIELDS: Field[] = [
	{ id: 'name', name: 'Name', type: 'text', primary: true },
	{ id: 'status', name: 'Status', type: 'choice', options: [{ id: 'todo', label: 'To do', hue: 'blue' }, { id: 'done', label: 'Done', hue: 'green' }] },
]
const ROWS = ['Cherry', 'Apple', 'Banana', 'Date'].map((name, i) => ({ id: `r${i}`, values: { name, status: i % 2 ? 'done' : 'todo' } }))

let slides: { el: Element; keyframes: Keyframe[] }[] = []
beforeEach(() => {
	slides = []
	vi.spyOn(window, 'matchMedia').mockImplementation(() => ({ matches: false, addEventListener() {}, removeEventListener() {} }) as unknown as MediaQueryList)
	;(Element.prototype as unknown as { animate: unknown }).animate = function (this: Element, keyframes: Keyframe[]) {
		slides.push({ el: this, keyframes })
		return { cancel() {}, finished: new Promise(() => {}) } as unknown as Animation
	}
	// Each item 40px below the one before it, in document order; everything else a big box.
	vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
		if (this instanceof HTMLElement && this.dataset.rowId) {
			const all = [...document.querySelectorAll('[data-row-id]')]
			return new DOMRect(0, all.indexOf(this) * 40, 200, 36)
		}
		return new DOMRect(0, 0, 1000, 1000)
	})
})
afterEach(() => {
	cleanup()
	delete (Element.prototype as unknown as { animate?: unknown }).animate
	vi.restoreAllMocks()
})

async function host(kind: 'list' | 'table' | 'gallery' | 'board') {
	const s = new MemorySource(structuredClone(FIELDS), structuredClone(ROWS))
	const view = $state(makeView(s.fields, { kind }))
	if (kind === 'board') view.group = { field: 'status', collapsed: [] }
	render(ViewHost, { source: s, view })
	await tick()
	await tick()
	slides = []
	return { s, view }
}
const moved = () => slides.filter((c) => 'translate' in (c.keyframes[0] ?? {}) && !('opacity' in (c.keyframes[0] ?? {})))

describe('item layouts slide their items when the rows are rearranged', () => {
	for (const kind of ['list', 'table', 'gallery', 'board'] as const) {
		it(`${kind}: a sort slides the rows; a change to the look doesn't`, async () => {
			const { view } = await host(kind)
			view.sorts = [{ field: 'name', dir: 'asc' }]
			flushSync()
			await tick()
			await tick()
			expect(moved().length, 'rows slid').toBeGreaterThan(0)
			slides = []
			view.density = view.density === 'compact' ? 'roomy' : 'compact'
			flushSync()
			await tick()
			expect(moved()).toHaveLength(0)
		})
	}

	for (const kind of ['list', 'table', 'gallery', 'board'] as const) {
		it(`${kind}: each key of a search shows its rows at once, with nothing sliding or fading`, async () => {
			const { view } = await host(kind)
			for (const q of ['a', 'ap', 'a', '']) {
				view.search = q
				flushSync()
				await tick()
				await tick()
			}
			expect(moved()).toHaveLength(0)
			expect(document.querySelectorAll('[data-parasol-leaving]')).toHaveLength(0)
		})
	}

	it('a filter fades out the rows that leave, as copies outside the grid', async () => {
		const { view } = await host('list')
		view.filters = [{ id: 'f1', field: 'name', op: 'contains', value: 'apple' }]
		flushSync()
		await tick()
		await tick()
		const ghosts = document.querySelectorAll('[data-parasol-leaving]')
		expect(ghosts.length).toBe(3)
		for (const g of ghosts) {
			expect(g.getAttribute('aria-hidden')).toBe('true')
			expect(g.hasAttribute('data-row-id')).toBe(false)
		}
		expect(document.querySelectorAll('[data-testid="list-item"]')).toHaveLength(1)
	})
})
