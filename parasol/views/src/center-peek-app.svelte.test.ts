// ViewHost `centerPeek` with `rowIn="app"`: an app that keeps open documents in a
// place of its own (document tabs) still gets a center peek as a quick look, drawn by the host with
// the app's `page`; a side peek or full page stays the app's. `openedRow` gives the app a row's
// place and steps for the page it draws itself.
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/svelte'
import { createRawSnippet, flushSync, tick } from 'svelte'
import ViewHost, { type OpenedRow } from './ViewHost.svelte'
import { MemorySource } from './sources/memory.svelte'
import { makeView, type Field } from './core'
import { loadAll } from './load-all'

beforeAll(loadAll)
afterEach(cleanup)

const FIELDS: Field[] = [{ id: 'name', name: 'Name', type: 'text', primary: true }]
const ROWS = ['Apple', 'Banana', 'Cherry'].map((name, i) => ({ id: `r${i}`, values: { name } }))

function host(openIn: 'side' | 'center', centerPeek: boolean) {
	const s = new MemorySource(structuredClone(FIELDS), structuredClone(ROWS))
	const view = $state(makeView(s.fields, { kind: 'list' }))
	view.openIn = openIn
	const page = createRawSnippet((row: () => OpenedRow) => ({
		render: () => '<div data-testid="app-page"></div>',
		setup: (el) => {
			$effect(() => {
				el.textContent = `${row().id}:${row().as}`
			})
		},
	}))
	const opened: { id: string; as: string }[] = []
	const props = $state({ source: s, view, opened: null as string | null, page, rowIn: 'app' as const, centerPeek, onopen: (id: string, as: string) => opened.push({ id, as }) })
	const r = render(ViewHost, { props })
	flushSync()
	return { props, opened, host: r.component as unknown as { openedRow: (id: string, as: OpenedRow['as']) => OpenedRow } }
}

describe('ViewHost centerPeek in app mode', () => {
	it('a row the app sets is the app’s: no center peek, not reported back', async () => {
		const { props, opened } = host('center', true)
		props.opened = 'r1'
		flushSync()
		await tick()
		expect(screen.queryByTestId('center-peek')).toBeNull()
		expect(opened).toEqual([])
	})
	it('a row the view opens as a center peek shows the app page there', async () => {
		const { opened, host: h } = host('center', true)
		h.openedRow('r1', 'center').openAs!('center')
		flushSync()
		await tick()
		expect(opened).toEqual([{ id: 'r1', as: 'center' }])
		expect(screen.getByTestId('center-peek')).toBeTruthy()
		expect(screen.getByTestId('app-page').textContent).toBe('r1:center')
	})
	it('draws nothing for a side peek: that is the app’s', async () => {
		const { props } = host('side', true)
		props.opened = 'r1'
		flushSync()
		await tick()
		expect(screen.queryByTestId('center-peek')).toBeNull()
		expect(screen.queryByTestId('app-page')).toBeNull()
	})
	it('without centerPeek, app mode draws no peek (as before)', async () => {
		const { props } = host('center', false)
		props.opened = 'r1'
		flushSync()
		await tick()
		expect(screen.queryByTestId('center-peek')).toBeNull()
	})
	it('openedRow gives a row its place and steps', () => {
		const { props, host: h, opened } = host('side', true)
		props.opened = 'r1'
		flushSync()
		const row = h.openedRow('r1', 'side')
		expect([row.index, row.count, !!row.prev, !!row.next]).toEqual([1, 3, true, true])
		expect(h.openedRow('r0', 'side').prev).toBeUndefined()
		expect(h.openedRow('nope', 'side').index).toBe(-1)
		row.next!()
		flushSync()
		expect(props.opened).toBe('r2')
		expect(opened.at(-1)).toEqual({ id: 'r2', as: 'side' })
	})
})
