// CellValue, the value every row is drawn from: each type draws what it always did, and the common
// ones (text, a number, a date) are one element with no nested blocks around it, since a table
// draws tens of thousands of them as it scrolls. A list row's values set up their name tooltips on
// the first hover (hoverTip), and one written value redraws only itself.
import '@testing-library/jest-dom/vitest'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render } from '@testing-library/svelte'
import { flushSync } from 'svelte'
import CellValue from './CellValue.svelte'
import List from '../list/List.svelte'
import { MemorySource } from '../sources/memory.svelte'
import { ViewModel } from '../view-model.svelte'
import { makeView, type Field } from '../core'
import { shellTipOf } from '@parasolui/ui/desktop'

afterEach(cleanup)

const comments = (el: Node) => {
	let n = 0
	const w = document.createTreeWalker(el, NodeFilter.SHOW_COMMENT)
	while (w.nextNode()) n++
	return n
}

describe('CellValue', () => {
	const text: Field = { id: 't', name: 'T', type: 'text' }
	const num: Field = { id: 'n', name: 'N', type: 'number' }

	it('draws text, a number and a date as one element, with no blocks for a unit or wrapping they lack', () => {
		for (const [field, value, shown] of [
			[text, 'Hello', 'Hello'],
			[num, 1234.5, (1234.5).toLocaleString()],
			[{ id: 'd', name: 'D', type: 'date' } as Field, '2026-03-04', ''],
		] as const) {
			const { container, unmount } = render(CellValue, { field, value })
			const els = container.querySelectorAll('*')
			expect(els).toHaveLength(1)
			expect(els[0]).toHaveClass('dv-text')
			expect(els[0].classList.contains('num')).toBe(field.type === 'number')
			if (shown) expect(els[0]).toHaveTextContent(shown)
			// The block the type is drawn in, and nothing nested in it (it was five before).
			expect(comments(container)).toBeLessThanOrEqual(1)
			unmount()
		}
	})

	it('formats numbers as it always did: the locale, up to six decimals', () => {
		const { container } = render(CellValue, { field: num, value: 3.14159265 })
		expect(container.querySelector('.dv-text')).toHaveTextContent((3.14159265).toLocaleString(undefined, { maximumFractionDigits: 6 }))
	})

	it('puts a currency before the number and another unit after it, wrapped or not', () => {
		const a = render(CellValue, { field: { ...num, unit: '$' }, value: 12 })
		expect(a.container.querySelector('.dv-text')!.textContent).toBe('$12')
		a.unmount()
		const b = render(CellValue, { field: { ...num, unit: 'kg' }, value: 12, wrap: true })
		const span = b.container.querySelector('.dv-text')!
		expect(span).toHaveClass('wrap', 'num')
		expect(span.textContent).toBe('12 kg')
		expect(span.querySelector('.parasol-break-text')).toBeTruthy()
	})

	it('wraps text through BreakText; mutes a formula', () => {
		const { container } = render(CellValue, { field: text, value: 'a/b/c', wrap: true, muted: true })
		const span = container.querySelector('.dv-text')!
		expect(span).toHaveClass('wrap', 'muted')
		expect(span.querySelector('.parasol-break-text')).toHaveTextContent('a/b/c')
	})

	it('draws an empty box for an unticked read-only box, nothing for an image with no picture, a thumbnail for one with', () => {
		const box: Field = { id: 'b', name: 'Caught', type: 'checkbox' }
		expect(render(CellValue, { field: box, value: false }).container.querySelector('[role="checkbox"]')).toHaveAttribute('aria-checked', 'false')
		cleanup()
		const img: Field = { id: 'i', name: 'Art', type: 'image' }
		expect(render(CellValue, { field: img, value: null }).container.querySelectorAll('*')).toHaveLength(0)
		cleanup()
		expect(render(CellValue, { field: img, value: 'https://example.com/a.png' }).container.querySelector('.dv-thumb img')).toHaveAttribute('src', 'https://example.com/a.png')
	})
})

describe("a list row's values", () => {
	const fields: Field[] = [
		{ id: 'name', name: 'Name', type: 'text', primary: true },
		{ id: 'a', name: 'Alpha', type: 'number' },
		{ id: 'b', name: 'Beta', type: 'text' },
		{ id: 'c', name: 'Gamma', type: 'text' },
	]
	const model = () => {
		const s = new MemorySource(fields, [{ id: 'r1', values: { name: 'One', a: 1, b: 'two', c: 'three' } }])
		const view = $state(makeView(s.fields, { kind: 'list' }))
		return { s, vm: new ViewModel(s, view) }
	}

	it('set up their name tooltip on the first hover, not when drawn', () => {
		const { vm } = model()
		const add = vi.spyOn(EventTarget.prototype, 'addEventListener')
		const { container } = render(List, { vm })
		const beta = container.querySelector<HTMLElement>('.dv-field[data-field="b"]')!
		const onValues = add.mock.contexts.filter((el) => el instanceof Element && el.classList.contains('dv-field'))
		// One listener a value until it is hovered.
		expect(onValues).toHaveLength(3)
		expect(shellTipOf(beta)).toBeUndefined()
		beta.dispatchEvent(new MouseEvent('pointerover', { bubbles: true }))
		expect(shellTipOf(beta)?.text).toBe('Beta')
		add.mockRestore()
	})

	it('redraw only the value written', () => {
		const { s, vm } = model()
		const { container } = render(List, { vm })
		const add = vi.spyOn(EventTarget.prototype, 'addEventListener')
		s.write([{ row: 'r1', field: 'b', value: 'twice' }])
		flushSync()
		expect(container.querySelector('.dv-field[data-field="b"]')).toHaveTextContent('twice')
		// Only Beta's tooltip is set up again; Alpha's and Gamma's stay as they were.
		expect(add.mock.contexts.filter((el) => el instanceof Element && el.classList.contains('dv-field'))).toHaveLength(1)
		add.mockRestore()
	})
})
