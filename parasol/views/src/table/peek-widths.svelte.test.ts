// Opening a row in the side peek mustn't change a table's column widths. The columns
// fill the pane (rule 78); narrowed by the peek, a grown title column shrank, long titles wrapped and
// the rows (the open one too) moved. Now they keep their widths and the table scrolls sideways; closing
// the peek leaves them as they were.
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render } from '@testing-library/svelte'
import { flushSync, tick } from 'svelte'
import ViewHost from '../ViewHost.svelte'
import { MemorySource } from '../sources/memory.svelte'
import { makeView } from '../core/view'
import type { Field } from '../core/model'
import { loadAll } from '../load-all'

beforeAll(loadAll)

/** The table's pane width, as its ResizeObserver reports it. */
let paneWidth = 1200
const observers = new Set<() => void>()
const resize = async (w: number) => {
	paneWidth = w
	for (const f of observers) f()
	flushSync()
	await tick()
}
const realRO = globalThis.ResizeObserver
let width: { mockRestore: () => void } | undefined
beforeEach(() => {
	// Only the table's scroller reports its size; everything else is never told of one.
	globalThis.ResizeObserver = vi.fn(function (cb: (entries: unknown[]) => void) {
		const run = () => cb([])
		return {
			observe: (el: Element) => {
				if (!el.classList.contains('dv-scroll')) return
				observers.add(run)
				run()
			},
			unobserve: () => observers.delete(run),
			disconnect: () => observers.delete(run),
		}
	}) as unknown as typeof ResizeObserver
	width = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(function (this: HTMLElement) {
		return this.classList.contains('dv-scroll') ? paneWidth : 0
	})
})
afterEach(() => {
	cleanup()
	width?.mockRestore()
	observers.clear()
	globalThis.ResizeObserver = realRO
	paneWidth = 1200
})

const FIELDS: Field[] = [
	{ id: 'title', name: 'Title', type: 'text', primary: true },
	{ id: 'n', name: 'N', type: 'number' },
]
const template = () => (document.querySelector('.dv-headrow') as HTMLElement).style.gridTemplateColumns

function host() {
	const s = new MemorySource(structuredClone(FIELDS), ['a', 'b', 'c'].map((id) => ({ id, values: { title: `A long title for ${id}`, n: 1 } })))
	const view = $state(makeView(s.fields, { kind: 'table', sidePeek: { show: 'table' } }))
	let opened = $state<string | null>(null)
	render(ViewHost, {
		props: {
			source: s,
			view,
			get opened() {
				return opened
			},
			set opened(v) {
				opened = v
			},
		},
	})
	flushSync()
	return { open: (id: string | null) => ((opened = id), flushSync()) }
}

describe('a table beside the side peek', () => {
	it('keeps its column widths while the peek narrows its pane, and after it closes', async () => {
		const h = host()
		await resize(1200)
		const wide = template()
		// The title column grew to fill the pane (rule 78).
		expect(wide).not.toBe('')
		h.open('b')
		await tick()
		await resize(600)
		expect(template()).toBe(wide)
		// Scrolls sideways: the table is wider than its pane.
		expect(parseFloat((document.querySelector('.dv-inner') as HTMLElement).style.width)).toBeGreaterThan(600)
		h.open(null)
		await tick()
		await resize(1200)
		expect(template()).toBe(wide)
	})

	it('still fits the pane when it narrows with no peek open', async () => {
		host()
		await resize(1200)
		const wide = template()
		await resize(600)
		expect(template()).not.toBe(wide)
	})

	it('widens with a wider pane while the peek is open', async () => {
		const h = host()
		await resize(1000)
		const was = template()
		h.open('a')
		await tick()
		await resize(1400)
		expect(template()).not.toBe(was)
	})
})

/** A host whose app shows rows in its own pane (`rowIn="app"`), saying when that pane is open (`beside`). */
function appHost() {
	const s = new MemorySource(structuredClone(FIELDS), ['a', 'b', 'c'].map((id) => ({ id, values: { title: `A long title for ${id}`, n: 1 } })))
	const view = $state(makeView(s.fields, { kind: 'table' }))
	let beside = $state(false)
	render(ViewHost, {
		props: {
			source: s,
			view,
			rowIn: 'app',
			get beside() {
				return beside
			},
		},
	})
	flushSync()
	return { beside: (b: boolean) => ((beside = b), flushSync()) }
}

describe('a table beside the app’s own pane (rowIn="app", beside)', () => {
	it('keeps its column widths while the app’s pane narrows it, and fits again once it closes', async () => {
		const h = appHost()
		await resize(1200)
		const wide = template()
		h.beside(true)
		await tick()
		await resize(600)
		expect(template()).toBe(wide)
		expect(parseFloat((document.querySelector('.dv-inner') as HTMLElement).style.width)).toBeGreaterThan(600)
		// Dragging the divider either way while it's open: never narrower than it was.
		await resize(800)
		expect(template()).toBe(wide)
		h.beside(false)
		await tick()
		await resize(1200)
		expect(template()).toBe(wide)
	})

	it('without `beside`, the app’s pane narrows the columns as any narrower width does', async () => {
		appHost()
		await resize(1200)
		const wide = template()
		await resize(600)
		expect(template()).not.toBe(wide)
	})
})
