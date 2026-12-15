// @vitest-environment jsdom
// A narrow view's search: under 440px of its own width the toolbar's magnifier opens a
// search row under the bar, the pane's width, instead of the field inside the bar.
import '@testing-library/jest-dom/vitest'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/svelte'
import { tick } from 'svelte'
import ViewHost from '../ViewHost.svelte'
import { MemorySource } from '../sources/memory.svelte'
import { makeView } from '../core'
import { FIELDS, sampleRows } from '../sample/features'
import { loadAll } from '../load-all'

vi.setConfig({ testTimeout: 20_000 })

if (!Element.prototype.animate) {
	Element.prototype.animate = function () {
		return { cancel() {}, finish() {}, finished: Promise.resolve(), onfinish: null, currentTime: 0, playState: 'finished' } as unknown as Animation
	}
}

/** The toolbar's width as the browser would measure it (jsdom lays nothing out). */
let width = 300
const realRO = globalThis.ResizeObserver
const realWidth = Object.getOwnPropertyDescriptor(Element.prototype, 'clientWidth')
beforeAll(async () => {
	await loadAll()
	globalThis.ResizeObserver = class {
		observe() {}
		unobserve() {}
		disconnect() {}
	} as unknown as typeof ResizeObserver
	Object.defineProperty(Element.prototype, 'clientWidth', {
		configurable: true,
		get(this: Element) {
			return (this as HTMLElement).dataset?.testid === 'toolbar' ? width : 0
		},
	})
})
afterAll(() => {
	globalThis.ResizeObserver = realRO
	if (realWidth) Object.defineProperty(Element.prototype, 'clientWidth', realWidth)
})
afterEach(cleanup)

const show = () => {
	const source = new MemorySource(structuredClone(FIELDS), sampleRows())
	const view = makeView(FIELDS, { name: 'All features' })
	render(ViewHost, { source, view })
	return view
}

describe('search in a narrow toolbar', () => {
	it('opens a row under the bar with the caret in its field; Esc closes it and focus goes back', async () => {
		width = 300
		const view = show()
		const button = screen.getByTestId('search-button')
		expect(screen.queryByTestId('search-row')).toBeNull()
		await fireEvent.click(button)
		await tick()
		const row = screen.getByTestId('search-row')
		// Not inside the toolbar: a row of its own after it.
		expect(within(screen.getByTestId('toolbar')).queryByRole('searchbox')).toBeNull()
		expect(screen.getByTestId('toolbar').nextElementSibling).toBe(row)
		const field = within(row).getByRole('searchbox', { name: 'Search this view' })
		expect(field).toHaveFocus()
		expect(button).toHaveAttribute('aria-expanded', 'true')
		await fireEvent.input(field, { target: { value: 'fill' } })
		expect(view.search).toBe('fill')
		// The first Esc clears the text, the next closes the row.
		await fireEvent.keyDown(field, { key: 'Escape' })
		expect(view.search).toBe('')
		expect(screen.getByTestId('search-row')).toBeInTheDocument()
		await fireEvent.keyDown(field, { key: 'Escape' })
		await tick()
		await tick()
		expect(screen.queryByTestId('search-row')).toBeNull()
		expect(screen.getByTestId('search-button')).toHaveFocus()
	})

	it('Close ends the search and closes the row', async () => {
		width = 300
		const view = show()
		await fireEvent.click(screen.getByTestId('search-button'))
		await tick()
		await fireEvent.input(screen.getByRole('searchbox', { name: 'Search this view' }), { target: { value: 'fill' } })
		await fireEvent.click(screen.getByRole('button', { name: 'Close search' }))
		await tick()
		await tick()
		expect(view.search).toBe('')
		expect(screen.queryByTestId('search-row')).toBeNull()
		expect(screen.getByTestId('search-button')).toHaveFocus()
	})

	it('keeps the field in the bar when there is room', async () => {
		width = 600
		show()
		await fireEvent.click(screen.getByTestId('search-button'))
		await tick()
		expect(screen.queryByTestId('search-row')).toBeNull()
		expect(within(screen.getByTestId('toolbar')).getByRole('searchbox', { name: 'Search this view' })).toHaveFocus()
	})
})
