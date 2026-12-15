// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/svelte'
import { flushSync } from 'svelte'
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
})
