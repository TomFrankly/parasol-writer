// `opensAs`: a row the app or the address opens shows the way the page it was followed from did
// (Parasol: a link from a full page opens a full page, from a side peek a side peek), whatever the
// view's Open pages in says. Rows the view opens itself keep the view's way.
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/svelte'
import { createRawSnippet, flushSync, tick } from 'svelte'
import ViewHost, { type OpenedRow } from './ViewHost.svelte'
import { MemorySource } from './sources/memory.svelte'
import { makeView, type Field } from './core'
import type { OpenAs } from './view-model.svelte'
import { loadAll } from './load-all'

beforeAll(loadAll)
afterEach(() => {
	cleanup()
	history.replaceState(null, '', '#')
})

const FIELDS: Field[] = [{ id: 'name', name: 'Name', type: 'text', primary: true }]
const ROWS = ['Apple', 'Banana'].map((name, i) => ({ id: `r${i}`, values: { name } }))

function host(opensAs: ((id: string) => OpenAs | undefined) | undefined, opened: string | null = null, address?: string) {
	const s = new MemorySource(structuredClone(FIELDS), structuredClone(ROWS))
	const view = $state(makeView(s.fields, { kind: 'list' }))
	view.openIn = 'side'
	const page = createRawSnippet((row: () => OpenedRow) => ({
		render: () => '<div data-testid="row-page"></div>',
		setup: (el) => {
			$effect(() => {
				el.textContent = `${row().id} ${row().as}`
			})
		},
	}))
	const props = $state<{ source: MemorySource; view: typeof view; opened: string | null; page: typeof page; opensAs?: typeof opensAs; address?: string }>({ source: s, view, opened, page, opensAs, address })
	render(ViewHost, { props })
	flushSync()
	/** The open row's page: its id and how it shows. */
	return { props, as: () => screen.queryByTestId('row-page')?.textContent ?? null }
}

describe('opensAs', () => {
	it('a row the app opens shows as opensAs says, not as the view opens pages', async () => {
		const { props, as } = host(() => 'page')
		props.opened = 'r1'
		flushSync()
		await tick()
		expect(as()).toBe('r1 page')
	})

	it('undefined leaves it to the view (a side peek here)', async () => {
		const { props, as } = host(() => undefined)
		props.opened = 'r0'
		flushSync()
		await tick()
		expect(as()).toBe('r0 side')
	})

	it('a row the address names opens as opensAs says', async () => {
		history.replaceState(null, '', '#/fruit/r1')
		const { as } = host((id) => (id === 'r1' ? 'page' : undefined), null, '#/fruit')
		flushSync()
		await tick()
		flushSync()
		expect(as()).toBe('r1 page')
	})
})
