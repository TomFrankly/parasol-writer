// ListRows' cards: the date above the title, titles that wrap, and a preview of more than one line
// sharing a card's lines with the properties (listCard). A list that asks for none draws as before.
import '@testing-library/jest-dom/vitest'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/svelte'
import { flushSync } from 'svelte'
import LayoutOptions from '../toolbar/LayoutOptions.svelte'
import { ViewModel } from '../view-model.svelte'
import ViewHost from '../ViewHost.svelte'
import { MemorySource } from '../sources/memory.svelte'
import { listCard, makeView, type Field, type ListRows } from '../core'
import { loadAll } from '../load-all'

beforeAll(loadAll)
afterEach(cleanup)

const FIELDS: Field[] = [
	{ id: 'name', name: 'Name', type: 'text', primary: true },
	{ id: 'due', name: 'Due', type: 'text', plain: true },
	{ id: 'tag', name: 'Tag', type: 'text', plain: true },
	{ id: 'notes', name: 'Notes', type: 'text', plain: true },
]
const ROWS = [
	{ id: 'a', values: { name: 'Alpha', due: 'Mon', tag: 'Work', notes: 'The opening words of Alpha' } },
	{ id: 'b', values: { name: 'Beta', due: 'Tue', tag: '', notes: 'The opening words of Beta' } },
]
const src = () => new MemorySource(structuredClone(FIELDS), structuredClone(ROWS))
const cards: ListRows = { aside: 'due', asidePlace: 'above', lines: 3, preview: 'notes', previewLines: 2, titleLines: 2, empty: 'name' }
const show = (s: MemorySource, list: ListRows) => {
	const v = makeView(s.fields, { kind: 'list', list })
	v.fields = ['name', 'due', 'tag', 'notes'].map((id) => ({ id, hidden: id === 'notes' }))
	return v
}

describe('list cards', () => {
	it('is a card only with three lines, a preview, and more room for it or wrapping titles', () => {
		const v = (list: ListRows) => makeView(FIELDS, { kind: 'list', list })
		expect(listCard(v(cards))).toBe(true)
		expect(listCard(v({ ...cards, titleLines: 1 }))).toBe(true)
		expect(listCard(v({ ...cards, previewLines: 1, titleLines: 1 }))).toBe(false)
		expect(listCard(v({ ...cards, preview: null }))).toBe(false)
		expect(listCard(v({ ...cards, lines: 2 }))).toBe(false)
	})

	it('puts the date above the title and the preview in the card, every card one height', async () => {
		const s = src()
		render(ViewHost, { source: s, view: show(s, cards) })
		const rows = await screen.findAllByTestId('list-item')
		for (const row of rows) {
			expect(row).toHaveClass('card')
			expect(row.style.getPropertyValue('--dv-card-h')).toContain('calc(')
			expect(row.querySelector('.parasol-list-item-meta[data-above]')).not.toBeNull()
			expect(row.querySelector('.parasol-list-item-preview')).not.toBeNull()
		}
		expect(rows[0].querySelector('.parasol-list-item-meta')!.textContent).toBe('Mon')
	})

	it('gives a card the properties line only when it has a value, and no placeholders', async () => {
		const s = src()
		render(ViewHost, { source: s, view: show(s, cards) })
		const [a, b] = await screen.findAllByTestId('list-item')
		expect(a.querySelector('[data-testid=list-line]')?.textContent).toContain('Work')
		expect(b.querySelector('[data-testid=list-line]')).toBeNull()
	})

	it('leaves three-line rows with a one-line preview as they were', async () => {
		const s = src()
		render(ViewHost, { source: s, view: show(s, { aside: 'due', lines: 3, preview: 'notes' }) })
		const rows = await screen.findAllByTestId('list-item')
		expect(rows[0]).not.toHaveClass('card')
		expect(rows[0].querySelector('.parasol-list-item-meta[data-above]')).toBeNull()
		expect(rows[0].querySelector('[data-testid=list-preview]')).not.toBeNull()
	})

	it('sets them in Layout settings, and turns Empty properties off for a card', async () => {
		const s = src()
		const view = $state(makeView(s.fields, { kind: 'list', list: { aside: 'due', lines: 3, preview: 'notes' } }))
		const vm = new ViewModel(s, view)
		render(LayoutOptions, { vm })
		await fireEvent.click(screen.getByTestId('list-aside-place'))
		await fireEvent.click(await screen.findByTestId('list-aside-place-above'))
		flushSync()
		expect(view.list?.asidePlace).toBe('above')
		expect(screen.getByTestId('list-empty').closest('[aria-disabled="true"], [data-disabled]')).toBeNull()
		await fireEvent.click(screen.getByTestId('list-preview-lines'))
		await fireEvent.click(await screen.findByTestId('list-preview-lines-2'))
		flushSync()
		expect(view.list?.previewLines).toBe(2)
		await fireEvent.click(screen.getByTestId('list-title-lines'))
		flushSync()
		expect(view.list?.titleLines).toBe(2)
		expect(screen.getByText('Off while the preview shares its lines with the properties')).toBeInTheDocument()
	})
})
