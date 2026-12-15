// A finger on the table's values: a tap types into a value, a long press opens the row's menu where
// it rests (and starts no edit), and a long press then a move drags the row.
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/svelte'
import { flushSync, tick } from 'svelte'
import ViewHost from '../ViewHost.svelte'
import { MemorySource } from '../sources/memory.svelte'
import { makeView } from '../core'
import type { Field } from '../core/model'
import { loadAll } from '../load-all'
import { LONG_PRESS_MS } from '@parasolui/ui/drag'

beforeAll(loadAll)
afterEach(() => {
	window.dispatchEvent(touch('pointerup'))
	cleanup()
})

const FIELDS: Field[] = [
	{ id: 'name', name: 'Name', type: 'text', primary: true },
	{ id: 'no', name: 'No.', type: 'number' },
]
function host() {
	const source = new MemorySource(
		structuredClone(FIELDS),
		['a', 'b', 'c'].map((id, i) => ({ id, values: { name: id.toUpperCase(), no: i + 1 } })),
	)
	const view = $state(makeView(source.fields, { kind: 'table' }))
	render(ViewHost, { source, view })
	return source
}
function touch(type: string, clientX = 10, clientY = 10) {
	const e = new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, clientX, clientY })
	Object.defineProperty(e, 'pointerType', { value: 'touch' })
	return e
}
const cell = (row: string, field: string) => document.querySelector<HTMLElement>(`[data-cell][data-row="${row}"][data-field="${field}"]`)!
/** A press on a value: jsdom has no hit testing, so the value under the finger is the one pressed. */
function pressOn(el: HTMLElement) {
	document.elementFromPoint = () => el
	el.dispatchEvent(touch('pointerdown'))
}
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
const editing = () => document.querySelector('[data-cell] input, [data-cell] textarea, [data-cell] [contenteditable="true"]')

describe('the table under a finger', () => {
	it('a long press on a value opens the row menu, and starts no edit', async () => {
		host()
		pressOn(cell('b', 'name'))
		await wait(LONG_PRESS_MS + 50)
		window.dispatchEvent(touch('pointerup'))
		flushSync()
		await tick()
		expect(await screen.findByRole('menu')).toBeTruthy()
		expect(editing()).toBeNull()
	})

	it('a tap on a value types into it', async () => {
		host()
		pressOn(cell('b', 'no'))
		window.dispatchEvent(touch('pointerup'))
		flushSync()
		await tick()
		expect(editing()).not.toBeNull()
		expect(screen.queryByRole('menu')).toBeNull()
	})

	it('a swipe is the scroll: no edit, no menu', async () => {
		host()
		pressOn(cell('b', 'no'))
		window.dispatchEvent(touch('pointermove', 10, 80))
		window.dispatchEvent(touch('pointercancel', 10, 80))
		await wait(LONG_PRESS_MS + 50)
		flushSync()
		await tick()
		expect(editing()).toBeNull()
		expect(screen.queryByRole('menu')).toBeNull()
	})
})
