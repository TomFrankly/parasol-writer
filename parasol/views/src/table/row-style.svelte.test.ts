// A table's Row style (Lines, Alternating colors, None): the setting is saved with the view, and
// the stripes follow the rows as drawn, so they hold through scrolling, sorting and folding a group.
import '@testing-library/jest-dom/vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/svelte'
import { flushSync } from 'svelte'
import ViewHost from '../ViewHost.svelte'
import LayoutOptions from '../toolbar/LayoutOptions.svelte'
import { ViewModel } from '../view-model.svelte'
import { MemorySource } from '../sources/memory.svelte'
import { makeView, rowStyleOf, type Field } from '../core'
import { loadAll } from '../load-all'

beforeAll(loadAll)
afterEach(cleanup)
vi.setConfig({ testTimeout: 20_000 })

const FIELDS: Field[] = [
	{ id: 'name', name: 'Name', type: 'text', primary: true },
	{ id: 'n', name: 'N', type: 'number' },
	{ id: 'kind', name: 'Kind', type: 'text' },
]
const ROWS = Array.from({ length: 2000 }, (_, i) => ({ id: `r${i}`, values: { name: `row ${i}`, n: i, kind: i < 1000 ? 'a' : 'b' } }))

async function show(opts: Parameters<typeof makeView>[1] = {}) {
	const source = new MemorySource(structuredClone(FIELDS), structuredClone(ROWS), { raw: true })
	const view = $state(makeView(source.fields, { kind: 'table', ...opts }))
	render(ViewHost, { source, view })
	return { view, table: await screen.findByTestId('table') }
}
const drawn = (table: HTMLElement) => [...table.querySelectorAll<HTMLElement>('.dv-body [role="row"][data-row-id]')]
const tinted = (row: HTMLElement) => row.classList.contains('odd')
function scrollTo(table: HTMLElement, top: number) {
	const scroller = table.querySelector<HTMLElement>('.dv-scroll')!
	scroller.scrollTop = top
	scroller.dispatchEvent(new Event('scroll'))
	flushSync()
}
/** Every row drawn is tinted exactly when `place(id)`, the row's place among the rows as drawn, is odd. */
function expectStripes(table: HTMLElement, place: (n: number) => number) {
	const rows = drawn(table)
	expect(rows.length).toBeGreaterThan(10)
	for (const row of rows) expect(tinted(row), row.dataset.rowId).toBe(place(Number(row.dataset.rowId!.slice(1))) % 2 === 1)
}

describe('Row style in the settings', () => {
	it('is Lines until picked, and what is picked is saved with the view', async () => {
		const source = new MemorySource(structuredClone(FIELDS), structuredClone(ROWS.slice(0, 5)))
		const view = $state(makeView(source.fields, { kind: 'table' }))
		const vm = new ViewModel(source, view)
		render(LayoutOptions, { vm })
		const button = screen.getByTestId('layout-row-style')
		expect(button).toHaveTextContent('Lines')
		expect(rowStyleOf(view)).toBe('lines')
		await fireEvent.click(button)
		expect((await screen.findAllByRole('option')).map((o) => o.textContent?.trim())).toEqual(['Lines', 'Alternating colors', 'None'])
		await fireEvent.click(screen.getByTestId('layout-row-style-stripes'))
		flushSync()
		expect(view.rowStyle).toBe('stripes')
		expect(JSON.parse(JSON.stringify(view)).rowStyle).toBe('stripes')
		expect(screen.getByTestId('layout-row-style')).toHaveTextContent('Alternating colors')
		await fireEvent.click(screen.getByTestId('layout-row-style'))
		await fireEvent.click(await screen.findByTestId('layout-row-style-lines'))
		flushSync()
		expect(view.rowStyle).toBeUndefined()
	})
})

describe('a table by Row style', () => {
	it('tints no row under Lines or None, and draws no rules under None or Alternating colors', async () => {
		for (const [rowStyle, rules] of [[undefined, true], ['none', false], ['stripes', false]] as const) {
			const { table } = await show({ rowStyle })
			expect(drawn(table).filter(tinted)).toHaveLength(rowStyle === 'stripes' ? Math.floor(drawn(table).length / 2) : 0)
			expect(table.classList.contains('norules')).toBe(!rules)
			cleanup()
		}
	})

	it('keeps each row in its stripe through a scroll away and back, and a sort', async () => {
		const { view, table } = await show({ rowStyle: 'stripes' })
		expectStripes(table, (n) => n)
		scrollTo(table, 6000)
		expect(drawn(table).some((r) => r.dataset.rowId === 'r0')).toBe(false)
		expectStripes(table, (n) => n)
		scrollTo(table, 0)
		expectStripes(table, (n) => n)
		view.sorts = [{ field: 'n', dir: 'desc' }]
		flushSync()
		expectStripes(table, (n) => ROWS.length - 1 - n)
	})

	it('counts only the rows under group headings, and recounts when a group folds', async () => {
		const { view, table } = await show({ rowStyle: 'stripes' })
		view.group = { field: 'kind', collapsed: [] }
		flushSync()
		expect(table.querySelectorAll('[data-group-head]').length).toBeGreaterThan(0)
		expectStripes(table, (n) => n)
		view.group = { field: 'kind', collapsed: ['a'] }
		flushSync()
		expectStripes(table, (n) => n - 1000)
		expect(table.querySelector('.dv-foot')?.classList.contains('odd')).toBe(false)
	})

	// jsdom doesn't lay out or cascade the component's CSS, so this reads the rule: the tint sits on the row (and the frozen cells' fill), never on its cells, where it would outrank a cell's own state such as a selected range.
	it('tints the row, not its cells, so a selected cell range draws over a stripe', () => {
		const css = readFileSync(resolve(__dirname, 'Table.svelte'), 'utf8').split('<style>')[1]
		const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => m[1].includes('.striped'))
		expect(rules.length).toBeGreaterThan(0)
		for (const [, selector] of rules) expect(selector.trim()).toMatch(/\.odd[^>]*$/)
	})
})
