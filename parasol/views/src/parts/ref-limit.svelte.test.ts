// A ref value with hundreds or thousands of refs (an artist with a thousand works) draws the
// first refLimit() chips and "Show N more", which draws the rest; small values draw as they always
// did. On one line (a table cell) chips past what a cell can show are not drawn at all.
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render } from '@testing-library/svelte'
import { flushSync } from 'svelte'
import CellValue from './CellValue.svelte'
import { LINE_REFS, refLimit, setRefLimit, setRefResolver } from '../core/refs'
import type { Field } from '../core'

const field: Field = { id: 'works', name: 'Works', type: 'ref', many: true }
const refs = (n: number) => Array.from({ length: n }, (_, i) => `artwork:${i + 1}`)
const chips = (el: Element) => el.querySelectorAll('.dv-ref').length

afterEach(() => {
	cleanup()
	setRefLimit(100)
	setRefResolver(null)
})

describe('ref limit', () => {
	it('is 100 by default', () => expect(refLimit()).toBe(100))

	it('draws every ref of a value at or under the limit, with no button', () => {
		const { container } = render(CellValue, { field, value: refs(100), wrap: true, row: 'a' })
		expect(chips(container)).toBe(100)
		expect(container.querySelector('[data-testid=ref-more]')).toBeNull()
	})

	it('draws the first refs of a long value and "Show N more", which draws the rest', async () => {
		setRefResolver({ resolve: (id) => ({ name: `P${id.slice(8)}`, kind: 'artwork' }), open: () => {} })
		const { container } = render(CellValue, { field, value: refs(1297), wrap: true, row: 'artist' })
		expect(chips(container)).toBe(100)
		const more = container.querySelector('[data-testid=ref-more]') as HTMLButtonElement
		expect(more.textContent).toBe(`Show ${(1197).toLocaleString()} more`)
		expect(container.querySelectorAll('.dv-ref')[99].textContent).toBe('P100')
		await fireEvent.click(more)
		flushSync()
		expect(chips(container)).toBe(1297)
		expect(container.querySelector('[data-testid=ref-more]')).toBeNull()
	})

	it('takes the app’s limit, and Infinity draws everything', () => {
		setRefLimit(10)
		const a = render(CellValue, { field, value: refs(40), wrap: true, row: 'a' })
		expect(chips(a.container)).toBe(10)
		a.unmount()
		setRefLimit(Infinity)
		const b = render(CellValue, { field, value: refs(400), wrap: true, row: 'a' })
		expect(chips(b.container)).toBe(400)
	})

	it('collapses again for another row', async () => {
		const r = render(CellValue, { field, value: refs(300), wrap: true, row: 'a' })
		await fireEvent.click(r.container.querySelector('[data-testid=ref-more]')!)
		flushSync()
		expect(chips(r.container)).toBe(300)
		await r.rerender({ field, value: refs(300), wrap: true, row: 'b' })
		expect(chips(r.container)).toBe(100)
	})

	it('on one line draws no more than a cell can show, and no button', () => {
		setRefLimit(Infinity)
		const { container } = render(CellValue, { field, value: refs(2000) })
		expect(chips(container)).toBe(LINE_REFS)
		expect(container.querySelector('[data-testid=ref-more]')).toBeNull()
	})
})
