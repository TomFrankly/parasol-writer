// A row the address names can open before the source has it. With `openEarly` the app's own
// page is drawn for the id at once (a reload on a document while its list pages in), and carries on,
// not drawn again, as the open row once the row arrives.
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/svelte'
import { createRawSnippet, flushSync } from 'svelte'
import ViewHost, { type OpenedRow } from './ViewHost.svelte'
import { MemorySource } from './sources/memory.svelte'
import { makeView, type Field, type ViewConfig } from './core'
import { loadAll } from './load-all'

beforeAll(loadAll)
afterEach(() => {
	cleanup()
	location.hash = ''
})

const FIELDS: Field[] = [{ id: 'name', name: 'Name', type: 'text', primary: true }]

function host(openIn: ViewConfig['openIn'], openEarly = true) {
	location.hash = '#/v/r9'
	const source = new MemorySource(structuredClone(FIELDS), [{ id: 'r0', values: { name: 'Apple' } }])
	const view = $state(makeView(source.fields, { kind: 'list' }))
	view.openIn = openIn
	let last: OpenedRow | null = null
	let mounts = 0
	const page = createRawSnippet((row: () => OpenedRow) => ({
		render: () => '<div data-testid="custom-page"></div>',
		setup: () => {
			mounts++
			$effect(() => {
				last = { ...row() }
			})
		},
	}))
	render(ViewHost, { props: { source, view, page, address: '#/v', openEarly, loading: true } })
	flushSync()
	return { source, row: () => last, mounts: () => mounts }
}

describe('ViewHost openEarly', () => {
	for (const as of ['page', 'side'] as const)
		it(`draws the page for a row not loaded yet (${as}), then keeps it as the open row`, () => {
			const h = host(as)
			expect(screen.getByTestId('custom-page')).toBeTruthy()
			expect(h.row()).toMatchObject({ id: 'r9', as, index: -1 })
			expect(h.row()!.next).toBeUndefined()
			expect(h.mounts()).toBe(1)
			h.source.put({ id: 'r9', values: { name: 'Banana' } })
			flushSync()
			expect(h.row()).toMatchObject({ id: 'r9', as, index: 1 })
			expect(h.mounts()).toBe(1)
			expect(location.hash).toBe('#/v/r9')
		})

	it('waits for the row without it', () => {
		const h = host('page', false)
		expect(screen.queryByTestId('custom-page')).toBeNull()
		h.source.put({ id: 'r9', values: { name: 'Banana' } })
		flushSync()
		expect(screen.getByTestId('custom-page')).toBeTruthy()
		expect(h.row()).toMatchObject({ id: 'r9', index: 1 })
	})

	it('a center peek waits for the row', () => {
		host('center')
		expect(screen.queryByTestId('custom-page')).toBeNull()
	})

	it('closing the early page lets go of the row in the address', () => {
		const h = host('page')
		h.row()!.close()
		flushSync()
		expect(screen.queryByTestId('custom-page')).toBeNull()
		expect(location.hash).toBe('#/v')
		h.source.put({ id: 'r9', values: { name: 'Banana' } })
		flushSync()
		expect(screen.queryByTestId('custom-page')).toBeNull()
	})
})
