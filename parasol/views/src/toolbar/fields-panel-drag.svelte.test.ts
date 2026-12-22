// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/svelte'
import { flushSync, tick } from 'svelte'
import FieldsPanel from './FieldsPanel.svelte'
import { MemorySource } from '../sources/memory.svelte'
import { ViewModel } from '../view-model.svelte'
import { makeView, orderedFields, setHidden, type Field } from '../core'
import { loadAll } from '../load-all'

beforeAll(loadAll)
afterEach(cleanup)

const FIELDS: Field[] = [
	{ id: 'name', name: 'Name', type: 'text', primary: true },
	{ id: 'a', name: 'A', type: 'text' },
	{ id: 'b', name: 'B', type: 'text' },
	{ id: 'c', name: 'C', type: 'text' },
	{ id: 'd', name: 'D', type: 'text' },
]

/** Lays a section's rows out 32px apart from `top`, as jsdom draws nothing. */
function layOut(mark: string, top: number) {
	document.querySelectorAll<HTMLElement>(`[${mark}]`).forEach((el, i) => {
		el.getBoundingClientRect = () => ({ top: top + i * 32, bottom: top + i * 32 + 32, left: 0, right: 200, width: 200, height: 32, x: 0, y: top + i * 32, toJSON: () => ({}) })
	})
}

function press(el: Element, type: string, y: number) {
	const e = new MouseEvent(type, { bubbles: true, button: 0, clientX: 10, clientY: y })
	;(type === 'pointerdown' ? el : window).dispatchEvent(Object.assign(e, { pointerType: 'mouse', pointerId: 1 }))
	flushSync()
}

describe('Properties panel', () => {
	it('drags a hidden property within the Hidden section, moving it in the one order', () => {
		const source = new MemorySource(structuredClone(FIELDS), [])
		const view = $state(makeView(source.fields))
		for (const id of ['b', 'c', 'd']) setHidden(view, id, true)
		const vm = new ViewModel(source, view)
		render(FieldsPanel, { vm })
		layOut('data-hidden-row', 200)
		// d (the third hidden row, at 264) dropped above b (the first, at 200).
		const grip = screen.getByTestId('field-grip-d')
		press(grip, 'pointerdown', 270)
		press(grip, 'pointermove', 240)
		press(grip, 'pointermove', 205)
		press(grip, 'pointerup', 205)
		expect(orderedFields(vm.view, source.fields).map((x) => x.field.id)).toEqual(['name', 'a', 'd', 'b', 'c'])
		expect(vm.view.fields.find((p) => p.id === 'd')?.hidden).toBe(true)
	})

	it('drags a row from its name too, not only its grip', () => {
		const source = new MemorySource(structuredClone(FIELDS), [])
		const view = $state(makeView(source.fields))
		const vm = new ViewModel(source, view)
		render(FieldsPanel, { vm })
		layOut('data-field-row', 0)
		// c (the fourth shown row, at 96) by its name, dropped above a (the second, at 32).
		const name = screen.getByText('C')
		press(name, 'pointerdown', 100)
		press(name, 'pointermove', 70)
		press(name, 'pointermove', 36)
		press(name, 'pointerup', 36)
		expect(orderedFields(vm.view, source.fields).map((x) => x.field.id)).toEqual(['name', 'c', 'a', 'b', 'd'])
	})

	it('moves a row with ↑ ↓ on its grip, within its section, keeping focus on the grip', async () => {
		const source = new MemorySource(structuredClone(FIELDS), [])
		const view = $state(makeView(source.fields))
		setHidden(view, 'd', true)
		const vm = new ViewModel(source, view)
		render(FieldsPanel, { vm })
		const order = () => orderedFields(vm.view, source.fields).map((x) => x.field.id)
		const key = async (id: string, k: string) => {
			const grip = screen.getByTestId(`field-grip-${id}`)
			grip.focus()
			grip.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }))
			await tick()
			await tick()
		}
		await key('a', 'ArrowDown')
		expect(order()).toEqual(['name', 'b', 'a', 'c', 'd'])
		expect(document.activeElement).toBe(screen.getByTestId('field-grip-a'))
		await key('c', 'ArrowUp')
		expect(order()).toEqual(['name', 'b', 'c', 'a', 'd'])
		// The last shown row stays put: d below it is hidden, another section.
		await key('a', 'ArrowDown')
		expect(order()).toEqual(['name', 'b', 'c', 'a', 'd'])
	})
})
