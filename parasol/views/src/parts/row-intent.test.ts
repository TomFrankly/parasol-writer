// Signs a row is about to open (rowIntent): a press at once, a resting pointer or focus after a
// moment, once per row, and nothing for a pointer sweeping across the list.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { rowIntent } from './row-intent'

let root: HTMLElement
let stop: () => void
let told: string[]

beforeEach(() => {
	vi.useFakeTimers()
	told = []
	root = document.createElement('div')
	root.innerHTML = ['a', 'b', 'c'].map((id) => `<div data-row-id="${id}"><span tabindex="0">${id}</span></div>`).join('') + '<p>not a row</p>'
	document.body.append(root)
	stop = rowIntent((id) => told.push(id), { rest: 80 })(root) as () => void
})
afterEach(() => {
	stop()
	root.remove()
	vi.useRealTimers()
})

const cell = (id: string) => root.querySelector(`[data-row-id="${id}"] span`)!
const over = (id: string) => cell(id).dispatchEvent(new Event('pointerover', { bubbles: true }))

describe('rowIntent', () => {
	it('tells at once on a press', () => {
		cell('b').dispatchEvent(new Event('pointerdown', { bubbles: true }))
		expect(told).toEqual(['b'])
	})

	it('tells once the pointer has rested on a row, and once per row', () => {
		over('a')
		expect(told).toEqual([])
		vi.advanceTimersByTime(80)
		expect(told).toEqual(['a'])
		over('a')
		cell('a').dispatchEvent(new Event('pointerdown', { bubbles: true }))
		vi.advanceTimersByTime(200)
		expect(told).toEqual(['a'])
	})

	it('tells nothing for a pointer sweeping across rows', () => {
		over('a')
		vi.advanceTimersByTime(30)
		over('b')
		vi.advanceTimersByTime(30)
		over('c')
		vi.advanceTimersByTime(80)
		expect(told).toEqual(['c'])
	})

	it('tells for focus resting on a row (the keyboard), not for anything else', () => {
		cell('c').dispatchEvent(new FocusEvent('focusin', { bubbles: true }))
		vi.advanceTimersByTime(80)
		root.querySelector('p')!.dispatchEvent(new Event('pointerdown', { bubbles: true }))
		expect(told).toEqual(['c'])
	})

	it('stops listening when let go', () => {
		stop()
		cell('a').dispatchEvent(new Event('pointerdown', { bubbles: true }))
		expect(told).toEqual([])
		stop = () => {}
	})
})
