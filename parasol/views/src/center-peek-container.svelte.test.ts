// ViewHost `container`: a view in a box on a larger page (the landing's Data views demo) draws a
// row's center peek inside that box, its scrim covering only the box, the page around it left as
// it was. Esc still closes it and focus comes back to the view. Without `container`, the peek
// covers the window as before. The dialogs a field opens (formula, options, sort once, Delete
// property's question) are drawn in the same box.
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/svelte'
import { flushSync, tick } from 'svelte'
import ViewHost from './ViewHost.svelte'
import { MemorySource } from './sources/memory.svelte'
import { makeView, type Field } from './core'
import { loadAll } from './load-all'

beforeAll(loadAll)
afterEach(() => {
	cleanup()
	document.body.innerHTML = ''
})

const FIELDS: Field[] = [{ id: 'name', name: 'Name', type: 'text', primary: true }]
const ROWS = ['Apple', 'Banana', 'Cherry'].map((name, i) => ({ id: `r${i}`, values: { name } }))

/** A page with a link, and a positioned box the view is placed in. */
function page() {
	const link = document.createElement('a')
	link.href = '#elsewhere'
	link.id = 'page-link'
	const box = document.createElement('div')
	box.id = 'demo-box'
	box.style.position = 'relative'
	box.style.overflow = 'hidden'
	document.body.append(link, box)
	return { link, box }
}

async function host(container: HTMLElement | 'parent' | null, target?: HTMLElement) {
	const s = new MemorySource(structuredClone(FIELDS), structuredClone(ROWS))
	const view = $state(makeView(s.fields, { kind: 'list' }))
	view.openIn = 'center'
	const props = $state({ source: s, view, opened: null as string | null, container, strayKeys: false, paneId: '' })
	render(ViewHost, { props, target })
	flushSync()
	props.opened = 'r1'
	flushSync()
	await tick()
	// modalRoom applies inert a microtask after the dialog mounts.
	await Promise.resolve()
	return props
}

describe('ViewHost container: a center peek inside a box', () => {
	it("'parent' draws the peek and its scrim inside the element the view is placed in", async () => {
		const { link, box } = page()
		await host('parent', box)
		const peek = screen.getByTestId('center-peek')
		expect(box.contains(peek)).toBe(true)
		const frame = peek.closest('[data-slot="dialog-card-box"]')!
		expect(frame.hasAttribute('data-contained')).toBe(true)
		expect(frame.parentElement).toBe(box)
		expect(box.contains(frame.querySelector('[data-slot="dialog-overlay"]'))).toBe(true)
		// Modal for the box only: the view behind is inert, the page around it is not.
		expect(box.querySelector('[data-view-host-root]')!.hasAttribute('inert')).toBe(true)
		expect(link.hasAttribute('inert')).toBe(false)
	})

	it('an element works as the container too, and Esc closes the peek', async () => {
		const { box } = page()
		const props = await host(box)
		const peek = screen.getByTestId('center-peek')
		expect(box.contains(peek)).toBe(true)
		await fireEvent.keyDown(peek, { key: 'Escape' })
		flushSync()
		await tick()
		expect(props.opened).toBeNull()
		expect(screen.queryByTestId('center-peek')).toBeNull()
	})

	it('without container the peek covers the window, as before', async () => {
		const { link, box } = page()
		await host(null, box)
		const peek = screen.getByTestId('center-peek')
		expect(box.contains(peek)).toBe(false)
		expect(peek.closest('[data-slot="dialog-card-box"]')!.hasAttribute('data-contained')).toBe(false)
		expect(link.hasAttribute('inert')).toBe(true)
	})
})

describe('ViewHost container: the dialogs a field opens', () => {
	async function opened(container: HTMLElement | 'parent' | null, target: HTMLElement, open: (vm: ReturnType<ViewHost['model']>) => void, testid: string) {
		const s = new MemorySource(structuredClone(FIELDS), structuredClone(ROWS))
		const view = $state(makeView(s.fields, { kind: 'list' }))
		const { component } = render(ViewHost, { props: { source: s, view, container, strayKeys: false, paneId: '' }, target })
		flushSync()
		open(component.model())
		flushSync()
		await waitFor(() => screen.getByTestId(testid))
		await Promise.resolve()
		return screen.getByTestId(testid)
	}

	for (const [name, open, testid] of [
		['formula', (vm) => (vm.formulaFor = 'name'), 'formula-dialog'],
		['sort once', (vm) => (vm.sortAsk = {}), 'sort-once-dialog'],
	] as [string, (vm: ReturnType<ViewHost['model']>) => void, string][]) {
		it(`draws the ${name} dialog inside the box, modal for the box only`, async () => {
			const { link, box } = page()
			const dialog = await opened('parent', box, open, testid)
			expect(box.contains(dialog)).toBe(true)
			expect(dialog.closest('[data-slot="dialog-card-box"]')!.hasAttribute('data-contained')).toBe(true)
			expect(box.querySelector('[data-view-host-root]')!.hasAttribute('inert')).toBe(true)
			expect(link.hasAttribute('inert')).toBe(false)
		})
	}

	it('without container the formula dialog covers the window, as before', async () => {
		const { link, box } = page()
		const dialog = await opened(null, box, (vm) => (vm.formulaFor = 'name'), 'formula-dialog')
		expect(box.contains(dialog)).toBe(false)
		expect(link.hasAttribute('inert')).toBe(true)
	})
})
