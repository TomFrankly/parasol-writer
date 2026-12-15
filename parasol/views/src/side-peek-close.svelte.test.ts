// A closed side peek lets go of its page: once the pane has eased shut, the row's page (its
// editor, save timer and observers) is unmounted, not kept inside the inert, zero-width pane.
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/svelte'
import { createRawSnippet, flushSync, tick } from 'svelte'
import ViewHost, { type OpenedRow } from './ViewHost.svelte'
import { MemorySource } from './sources/memory.svelte'
import { makeView, type Field } from './core'
import { loadAll } from './load-all'

beforeAll(loadAll)
afterEach(() => {
	cleanup()
	delete (HTMLElement.prototype as { getAnimations?: unknown }).getAnimations
})

const FIELDS: Field[] = [{ id: 'name', name: 'Name', type: 'text', primary: true }]
const ROWS = ['Apple', 'Banana'].map((name, i) => ({ id: `r${i}`, values: { name } }))

function host() {
	const s = new MemorySource(structuredClone(FIELDS), structuredClone(ROWS))
	const view = $state(makeView(s.fields, { kind: 'list' }))
	view.openIn = 'side'
	const page = createRawSnippet((row: () => OpenedRow) => ({
		render: () => '<div data-testid="side-page"></div>',
		setup: (el) => {
			$effect(() => {
				el.textContent = row().id
			})
		},
	}))
	const props = $state<{ source: MemorySource; view: typeof view; opened: string | null; page: typeof page }>({ source: s, view, opened: 'r0', page })
	render(ViewHost, { props })
	flushSync()
	return props
}

describe('side peek close', () => {
	it('unmounts the page once the pane has shut', async () => {
		const props = host()
		expect(screen.getByTestId('side-page').textContent).toBe('r0')
		props.opened = null
		flushSync()
		await tick()
		await Promise.resolve()
		flushSync()
		expect(screen.queryByTestId('side-page')).toBeNull()
	})

	it('keeps drawing the page while the pane eases shut, and lets go when the easing ends', async () => {
		let finish = () => {}
		const finished = new Promise<void>((r) => (finish = r))
		;(HTMLElement.prototype as { getAnimations?: unknown }).getAnimations = function (this: HTMLElement) {
			return this.classList.contains('parasol-dock-clip') && !this.closest('[data-open]') ? [{ finished }] : []
		}
		const props = host()
		props.opened = null
		flushSync()
		await tick()
		flushSync()
		// Closing: the page is still there while the width eases.
		expect(screen.getByTestId('side-page').textContent).toBe('r0')
		finish()
		await finished
		await Promise.resolve()
		flushSync()
		expect(screen.queryByTestId('side-page')).toBeNull()
	})

	it('a row opened again before the pane has shut stays', async () => {
		let finish = () => {}
		const finished = new Promise<void>((r) => (finish = r))
		;(HTMLElement.prototype as { getAnimations?: unknown }).getAnimations = function (this: HTMLElement) {
			return this.classList.contains('parasol-dock-clip') && !this.closest('[data-open]') ? [{ finished }] : []
		}
		const props = host()
		props.opened = null
		flushSync()
		props.opened = 'r1'
		flushSync()
		finish()
		await finished
		await Promise.resolve()
		flushSync()
		expect(screen.getByTestId('side-page').textContent).toBe('r1')
	})
})
