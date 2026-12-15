// A row opening in the modal grows out of its row and shrinks back into it on close
// (flourish 5, swapLayout). jsdom has no view transitions, so one is faked: it records which
// element carries the morph mark before the change (old state) and after it (new state).
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render } from '@testing-library/svelte'
import { flushSync, tick } from 'svelte'
import ViewHost from './ViewHost.svelte'
import { MemorySource } from './sources/memory.svelte'
import { makeView, type Field, type ViewConfig } from './core'
import { MORPH_ATTR } from './parts/open-morph'
import { loadAll } from './load-all'

// The layouts, the page's editor and the rich text field load on first use; these tests draw them at once.
beforeAll(loadAll)

const FIELDS: Field[] = [{ id: 'name', name: 'Name', type: 'text', primary: true }]
const ROWS = ['Apple', 'Banana'].map((name, i) => ({ id: `r${i}`, values: { name } }))

const doc = document as unknown as { startViewTransition?: unknown }
let shots: { old: Element[]; new: Element[] }[] = []
let finishAll: (() => void)[] = []
const marked = () => [...document.querySelectorAll(`[${MORPH_ATTR}]`)]

beforeEach(() => {
	shots = []
	finishAll = []
	vi.spyOn(window, 'matchMedia').mockImplementation(() => ({ matches: false, addEventListener() {}, removeEventListener() {} }) as unknown as MediaQueryList)
	vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(() => new DOMRect(10, 10, 300, 36))
	doc.startViewTransition = vi.fn((update: () => Promise<void>) => {
		const shot = { old: marked(), new: [] as Element[] }
		shots.push(shot)
		let finish!: () => void
		const finished = new Promise<void>((r) => (finish = r))
		finishAll.push(finish)
		const updateCallbackDone = (async () => {
			await update()
			shot.new = marked()
		})()
		return { finished, updateCallbackDone, ready: Promise.resolve(), skipTransition() {} }
	})
})
afterEach(async () => {
	// A swap still running would make the next test's swap just run (swapLayout runs one at a time).
	for (const f of finishAll) f()
	await new Promise((r) => setTimeout(r))
	cleanup()
	delete doc.startViewTransition
	document.documentElement.className = ''
	document.documentElement.removeAttribute('style')
	vi.restoreAllMocks()
})

async function host(openIn: ViewConfig['openIn'], rowIn?: 'pane' | 'modal') {
	const s = new MemorySource(structuredClone(FIELDS), structuredClone(ROWS))
	const view = $state(makeView(s.fields, { kind: 'list' }))
	view.openIn = openIn
	let opened = $state<string | null>(null)
	const { component } = render(ViewHost, {
		props: {
			source: s,
			view,
			rowIn,
			get opened() {
				return opened
			},
			set opened(v) {
				opened = v
			},
		},
	} as never)
	await tick()
	const c = component as unknown as { close(): void; step(by: 1 | -1): void }
	return {
		open: async (id: string) => {
			await fireEvent.dblClick(document.querySelector(`[data-row-id="${id}"]`)!)
			await settle()
		},
		opened: () => opened,
		close: async () => {
			c.close()
			await settle()
		},
		step: async (by: 1 | -1) => {
			c.step(by)
			await settle()
		},
	}
}
const settle = async () => {
	for (let i = 0; i < 4; i++) await tick()
	flushSync()
}

describe('which pages grow out of their row', () => {
	const page = '[data-testid="item-dialog"]'
	it('the row is the old part, the page the new one, and back on close', async () => {
		const h = await host('side', 'modal')
		const row = document.querySelector('[data-row-id="r1"]')!
		await h.open('r1')
		expect(h.opened()).toBe('r1')
		expect(shots).toHaveLength(1)
		expect(shots[0]!.old).toEqual([row])
		expect(shots[0]!.new).toHaveLength(1)
		expect(shots[0]!.new[0]!.matches(page)).toBe(true)
		for (const f of finishAll) f()
		await settle()
		expect(marked(), 'no part stays named after the swap').toHaveLength(0)

		await h.close()
		expect(h.opened()).toBeNull()
		expect(shots).toHaveLength(2)
		expect(shots[1]!.old[0]!.matches(page)).toBe(true)
		expect(shots[1]!.new.map((e) => e.getAttribute('data-row-id'))).toEqual(['r1'])
	})

	for (const [openIn, surface] of [
		['page', '.dv-full'],
		['center', '[data-testid="center-peek"]'],
	] as const) {
		it(`${openIn}: opens and closes at once, with no morph`, async () => {
			const h = await host(openIn)
			await h.open('r0')
			expect(h.opened()).toBe('r0')
			expect(document.querySelector(surface)).not.toBeNull()
			await h.close()
			expect(h.opened()).toBeNull()
			expect(document.querySelector(surface)).toBeNull()
			expect(shots).toHaveLength(0)
		})
	}

	// A host too narrow for a side peek or the modal (a phone, a narrow window) draws the row as a
	// full page in the view's place: that opens and closes at once too, with no grow or shrink.
	for (const [openIn, rowIn] of [
		['side', 'pane'],
		['side', 'modal'],
		['page', 'pane'],
	] as const) {
		it(`${openIn} in the ${rowIn}, drawn full page in a narrow host: no morph, open or close`, async () => {
			vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(function (this: HTMLElement) {
				return this.hasAttribute('data-view-host-root') ? 480 : 0
			})
			const h = await host(openIn, rowIn)
			await settle()
			expect(document.querySelector('[data-stacked]'), 'the host is narrow').not.toBeNull()
			await h.open('r1')
			expect(h.opened()).toBe('r1')
			expect(document.querySelector('.dv-full'), 'drawn as a full page').not.toBeNull()
			expect(shots).toHaveLength(0)
			expect(marked()).toHaveLength(0)
			await h.close()
			expect(h.opened()).toBeNull()
			expect(shots).toHaveLength(0)
		})
	}

	it('a center peek in a narrow host stays one, with no morph', async () => {
		vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(function (this: HTMLElement) {
			return this.hasAttribute('data-view-host-root') ? 480 : 0
		})
		const h = await host('center')
		await settle()
		await h.open('r1')
		expect(document.querySelector('.dv-full')).toBeNull()
		expect(document.querySelector('[data-testid="center-peek"]')).not.toBeNull()
		expect(shots).toHaveLength(0)
	})

	it("a side peek doesn't morph (its pane slides in)", async () => {
		const h = await host('side')
		await h.open('r0')
		expect(h.opened()).toBe('r0')
		expect(shots).toHaveLength(0)
	})

	it("stepping from one open page to the next doesn't morph", async () => {
		const h = await host('side', 'modal')
		await h.open('r0')
		for (const f of finishAll) f()
		await settle()
		await h.step(1)
		expect(h.opened()).toBe('r1')
		expect(shots).toHaveLength(1)
	})
})
