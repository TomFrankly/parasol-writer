// `history="none"`: a host that isn't the one on screen (a background tab, a split's other half)
// adds no history entries. A phone's stacked page pushes its own entry so Back closes it; two such
// hosts each pushing one, and each closing its row on the other's Back, closed a page in Flybase's
// split when the other half was clicked.
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { cleanup, render } from '@testing-library/svelte'
import { flushSync, tick } from 'svelte'
import ViewHost from './ViewHost.svelte'
import { MemorySource } from './sources/memory.svelte'
import { makeView, type Field } from './core'
import { loadAll } from './load-all'

beforeAll(loadAll)
const spies: { mockRestore(): void }[] = []
afterEach(() => {
	cleanup()
	// Only these spies: restoreAllMocks would undo the setup file's matchMedia too.
	for (const s of spies.splice(0)) s.mockRestore()
})

const FIELDS: Field[] = [{ id: 'name', name: 'Name', type: 'text', primary: true }]
const ROWS = ['Apple', 'Banana'].map((name, i) => ({ id: `r${i}`, values: { name } }))

async function stackedPage(history?: 'push' | 'none') {
	// A phone-narrow host: its open row is a stacked page.
	const width = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(function (this: HTMLElement) {
		return this.hasAttribute('data-view-host-root') ? 320 : 0
	})
	const push = vi.spyOn(window.history, 'pushState')
	spies.push(width, push)
	const s = new MemorySource(structuredClone(FIELDS), structuredClone(ROWS))
	const view = $state(makeView(s.fields, { kind: 'list' }))
	view.openIn = 'page'
	const { container } = render(ViewHost, { props: { source: s, view, opened: 'r0', history } })
	flushSync()
	await tick()
	flushSync()
	return { push, stacked: !!container.querySelector('[data-stacked]') }
}

describe('history="none"', () => {
	it('a stacked page pushes its own entry by default', async () => {
		const { push, stacked } = await stackedPage()
		expect(stacked).toBe(true)
		expect(push).toHaveBeenCalledTimes(1)
	})

	it('with history="none" it pushes none', async () => {
		const { push, stacked } = await stackedPage('none')
		expect(stacked).toBe(true)
		expect(push).not.toHaveBeenCalled()
	})
})
