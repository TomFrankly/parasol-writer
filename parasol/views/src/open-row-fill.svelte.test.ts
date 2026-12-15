// The open row has one fill however it was opened. A click opens a row without
// selecting it, but the arrows, a right-click and the page's Next select it too, and a row that was
// both selected and open drew the selected fill (twice as strong) instead of the opened one. Alone,
// the open row is now drawn as opened; it is still selected for the keys, the actions and
// aria-selected. With others selected, it is drawn as one of them.
import '@testing-library/jest-dom/vitest'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render } from '@testing-library/svelte'
import { tick } from 'svelte'
import ViewHost from './ViewHost.svelte'
import { MemorySource } from './sources/memory.svelte'
import { ViewModel } from './view-model.svelte'
import { makeView, type ViewKind } from './core'
import type { Field } from './core/model'
import { loadAll } from './load-all'

beforeAll(loadAll)
afterEach(cleanup)

const FIELDS: Field[] = [{ id: 'name', name: 'Name', type: 'text', primary: true }]
const source = () => new MemorySource(structuredClone(FIELDS), ['a', 'b', 'c'].map((id) => ({ id, values: { name: id.toUpperCase() } })))

function model() {
	const view = $state(makeView(FIELDS))
	return new ViewModel(source(), view)
}

describe('ViewModel.showsSelected', () => {
	it('draws a selected row as selected', () => {
		const vm = model()
		vm.sel.pickRow('a')
		expect(vm.showsSelected('a')).toBe(true)
		expect(vm.showsSelected('b')).toBe(false)
	})
	it('draws the open row as opened when it is the only one selected', () => {
		const vm = model()
		vm.open('a')
		vm.sel.pickRow('a')
		expect(vm.sel.isRow('a')).toBe(true)
		expect(vm.showsSelected('a')).toBe(false)
	})
	it('draws the open row as selected when others are selected with it', () => {
		const vm = model()
		vm.open('a')
		vm.sel.pickRow('a')
		vm.sel.pickRow('b', 'toggle')
		expect(vm.showsSelected('a')).toBe(true)
		expect(vm.showsSelected('b')).toBe(true)
	})
})

async function show(kind: ViewKind, testid: string) {
	const s = source()
	const view = $state(makeView(s.fields, { kind }))
	render(ViewHost, { source: s, view, opened: 'a' })
	await tick()
	const el = document.querySelector<HTMLElement>(`[data-testid="${testid}"]`)!
	await fireEvent.keyDown(el, { key: 'ArrowDown' })
	await tick()
	return document.querySelector<HTMLElement>('[data-row-id="b"]')!
}

// The Table draws its rows from the same vm.showsSelected (class:selected).
describe('the open row in a List', () => {
	it('a List row stepped to with the arrows is selected and has the opened fill, not the selected one', async () => {
		const row = await show('list', 'list')
		expect(row).toHaveAttribute('aria-selected', 'true')
		expect(row).toHaveClass('opened')
		expect(row).not.toHaveClass('on')
	})
})

// Unlike rows, a card has one look with its page open or closed: the selected ring and tint.
describe('the open card in a Gallery and a Board', () => {
	for (const [kind, key] of [['gallery', 'ArrowRight'], ['board', 'ArrowDown']] as const) {
		it(`a ${kind} card stepped to with the arrows is selected and drawn so`, async () => {
			const s = source()
			const view = $state(makeView(s.fields, { kind }))
			render(ViewHost, { source: s, view, opened: 'a' })
			await tick()
			const card = (id: string) => document.querySelector<HTMLElement>(`[data-testid="card"][data-row-id="${id}"]`)!
			// Opened with nothing selected, it's drawn as the card the keys are on.
			expect(card('a')).toHaveAttribute('data-selected')
			await fireEvent.keyDown(document.querySelector<HTMLElement>(`[data-testid="${kind}"]`)!, { key })
			await tick()
			expect(card('b')).toHaveAttribute('aria-selected', 'true')
			expect(card('b')).toHaveAttribute('data-current')
			expect(card('b')).toHaveAttribute('data-selected')
			// The card it left is neither.
			expect(card('a')).toHaveAttribute('aria-selected', 'false')
			expect(card('a')).not.toHaveAttribute('data-current')
			expect(card('a')).not.toHaveAttribute('data-selected')
		})
	}

	it('draws the open card as selected when others are selected with it', async () => {
		const s = source()
		const view = $state(makeView(s.fields, { kind: 'gallery' }))
		render(ViewHost, { source: s, view, opened: 'a' })
		await tick()
		const grid = document.querySelector<HTMLElement>('[data-testid="gallery"]')!
		await fireEvent.keyDown(grid, { key: 'ArrowRight' })
		await tick()
		await fireEvent.keyDown(grid, { key: 'ArrowRight', shiftKey: true })
		await tick()
		const card = (id: string) => document.querySelector<HTMLElement>(`[data-testid="card"][data-row-id="${id}"]`)!
		expect(card('b')).toHaveAttribute('data-selected')
		expect(card('c')).toHaveAttribute('data-selected')
	})
})
