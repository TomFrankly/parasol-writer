// A board with many columns draws only those near the screen across: the rest are empty columns
// as wide. Every column drawn, each part of a load drew a column of cards for every group.
import '@testing-library/jest-dom/vitest'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/svelte'
import ViewHost from '../ViewHost.svelte'
import { MemorySource } from '../sources/memory.svelte'
import { makeView, type Field } from '../core'
import { loadAll } from '../load-all'

const GROUPS = 40
const FIELDS: Field[] = [
	{ id: 'name', name: 'Name', type: 'text', primary: true },
	{ id: 'stage', name: 'Stage', type: 'choice', options: Array.from({ length: GROUPS }, (_, i) => ({ id: `o${i}`, label: `Option ${i}`, hue: 'gray' as const })) },
]
const ROWS = Array.from({ length: GROUPS * 2 }, (_, i) => ({ id: `r${i}`, values: { name: `Row ${i}`, stage: `o${i % GROUPS}` } }))

// jsdom lays nothing out: the board is given a width, as a browser would.
beforeAll(async () => {
	await loadAll()
	Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get(this: HTMLElement) { return this.classList.contains('dv-board') ? 1000 : 0 } })
})
afterAll(() => void delete (HTMLElement.prototype as { clientWidth?: number }).clientWidth)
afterEach(cleanup)

describe('a board with many columns', () => {
	it('draws the columns near the screen, and the rest as empty columns as wide', async () => {
		const s = new MemorySource(structuredClone(FIELDS), structuredClone(ROWS))
		render(ViewHost, { source: s, view: { ...makeView(s.fields, { kind: 'board' }), group: { field: 'stage', collapsed: [] } } })
		const drawn = await screen.findAllByTestId('board-column')
		const far = screen.getAllByTestId('board-column-far')
		expect(drawn.length + far.length).toBe(GROUPS)
		expect(drawn.length).toBeLessThan(GROUPS / 2)
		expect(drawn[0]).toHaveAttribute('data-key', 'o0')
		expect(far[0].style.width).toBe('272px')
	})
})
