// The view's search marked in its drawn items (parts/search-marks): every place an item's text holds
// it, any case, but not a row's number, and the marks follow the search and the items drawn.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushSync } from 'svelte'
import { matchRanges, searchMarks, SEARCH_MATCH_HIGHLIGHT } from './search-marks.svelte'

const html = `
	<div data-row-id="a"><span data-search-skip>14</span><span>Work 14</span><span class="tag">1400s</span></div>
	<div data-row-id="b"><span>Work 2</span><b>Glass</b> and <i>glass</i></div>
	<div class="header">Height 14</div>`

function root() {
	const el = document.createElement('div')
	el.innerHTML = html
	document.body.append(el)
	return el
}
const textOf = (r: AbstractRange) => (r.startContainer.nodeValue ?? '').slice(r.startOffset, r.endOffset)
const marked = (ranges: AbstractRange[]) => ranges.map((r) => `${(r.startContainer.parentElement as HTMLElement).closest('[data-row-id]')!.getAttribute('data-row-id')}:${textOf(r)}`)

afterEach(() => {
	document.body.innerHTML = ''
	vi.unstubAllGlobals()
})

describe('matchRanges', () => {
	it("marks the search in the items' text, any case, and not a row's number or what's outside the items", () => {
		const el = root()
		expect(marked(matchRanges(el, '14'))).toEqual(['a:14', 'a:14'])
		expect(marked(matchRanges(el, 'glass'))).toEqual(['b:Glass', 'b:glass'])
		expect(matchRanges(el, 'height')).toEqual([])
		expect(matchRanges(el, '')).toEqual([])
	})

	it('walks an item inside another once', () => {
		const el = root()
		el.querySelector('[data-row-id="b"]')!.insertAdjacentHTML('beforeend', '<div data-row-id="c">glass</div>')
		expect(matchRanges(el, 'glass')).toHaveLength(3)
	})
})

describe('searchMarks', () => {
	let registry: Map<string, { ranges: AbstractRange[] }>
	beforeEach(() => {
		registry = new Map()
		vi.stubGlobal('CSS', { highlights: registry })
		vi.stubGlobal(
			'Highlight',
			class {
				ranges: AbstractRange[]
				constructor(...ranges: AbstractRange[]) {
					this.ranges = ranges
				}
			},
		)
		vi.stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => setTimeout(() => f(0), 0) as unknown as number)
		vi.stubGlobal('cancelAnimationFrame', (h: number) => clearTimeout(h))
	})
	const frame = () => new Promise((r) => setTimeout(r, 5))
	const texts = () => registry.get(SEARCH_MATCH_HIGHLIGHT)?.ranges.map(textOf) ?? []

	it('marks the search while it is set, follows the items drawn, and lets go when it ends', async () => {
		const el = root()
		let search = $state('')
		const stop = $effect.root(() => {
			$effect(() => searchMarks(() => search)(el))
		})
		await frame()
		expect(registry.has(SEARCH_MATCH_HIGHLIGHT)).toBe(false)
		search = ' GLASS '
		flushSync()
		await frame()
		expect(texts()).toEqual(['Glass', 'glass'])
		// A row drawn (scrolled in) is marked too.
		el.insertAdjacentHTML('beforeend', '<div data-row-id="d">Stained glass</div>')
		await frame()
		expect(texts()).toEqual(['Glass', 'glass', 'glass'])
		search = ''
		flushSync()
		await frame()
		expect(registry.has(SEARCH_MATCH_HIGHLIGHT)).toBe(false)
		search = 'work'
		flushSync()
		await frame()
		expect(texts()).toEqual(['Work', 'Work'])
		stop()
		expect(registry.has(SEARCH_MATCH_HIGHLIGHT)).toBe(false)
	})

	it('marks again when the items change, not when the rest of the view does (a count as rows load)', async () => {
		const el = root()
		const stop = $effect.root(() => {
			$effect(() => searchMarks(() => 'glass')(el))
		})
		await frame()
		const set = vi.spyOn(registry, 'set')
		el.querySelector('.header')!.textContent = 'Height 15'
		el.insertAdjacentHTML('beforeend', '<div class="foot">40,000 of 100,000 rows loaded</div>')
		await frame()
		expect(set).not.toHaveBeenCalled()
		el.querySelector('[data-row-id="a"] .tag')!.textContent = 'glass'
		await frame()
		expect(set).toHaveBeenCalledTimes(1)
		stop()
	})

	it('reads again only the items a change touched, and drops the marks of an item taken away', async () => {
		const el = root()
		for (let i = 0; i < 20; i++) el.insertAdjacentHTML('beforeend', `<div data-row-id="r${i}"><span>glass ${i}</span></div>`)
		const stop = $effect.root(() => {
			$effect(() => searchMarks(() => 'glass')(el))
		})
		await frame()
		expect(texts()).toHaveLength(22)
		// A table draws a row in full: that row is read, not the twenty others on screen.
		const read = vi.spyOn(document, 'createTreeWalker')
		el.querySelector('[data-row-id="r3"] span')!.textContent = 'Glass and glass'
		await frame()
		expect(read).toHaveBeenCalledTimes(1)
		expect(texts()).toHaveLength(23)
		el.querySelector('[data-row-id="b"]')!.remove()
		await frame()
		expect(texts()).toHaveLength(21)
		read.mockRestore()
		stop()
	})
})
