// The writing modes on a row's page (ViewHost `writing`, page/writing.ts): Paper mode sets the page on
// a sheet, Focus mode puts the properties away and opens a peek as a full page until it ends, and the
// app's bar, menu and status line parts show. Without `writing` nothing changes.
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/svelte'
import { createRawSnippet, flushSync, tick } from 'svelte'
import ViewHost from './ViewHost.svelte'
import { MemorySource } from './sources/memory.svelte'
import { makeView, type Field } from './core'
import { loadAll } from './load-all'
import type { PageWriting } from './page/writing'

beforeAll(loadAll)
// jsdom has no canvas: the desk's motion check finds none, as a browser without WebGL would.
beforeAll(() => void (HTMLCanvasElement.prototype.getContext = ((): null => null) as never))
afterEach(() => cleanup())

const FIELDS: Field[] = [
	{ id: 'name', name: 'Name', type: 'text', primary: true },
	{ id: 'note', name: 'Note', type: 'text' },
]
const ROWS = [{ id: 'r0', values: { name: 'Apple', note: 'Red' } }]

async function host(writing?: PageWriting) {
	const s = new MemorySource(structuredClone(FIELDS), structuredClone(ROWS))
	const view = $state(makeView(s.fields, { kind: 'list' }))
	view.openIn = 'side'
	const props = $state({ source: s, view, opened: 'r0' as string | null, writing })
	render(ViewHost, { props })
	flushSync()
	await tick()
	flushSync()
	return props
}

const bar = createRawSnippet((id: () => string) => ({ render: () => `<span data-testid="w-bar">${id()}</span>` }))
const status = createRawSnippet((c: () => { id: string; words: number }) => ({ render: () => `<span data-testid="w-status">${c().id}</span>` }))

describe('page writing modes', () => {
	it('without them the page is as before', async () => {
		await host()
		expect(screen.queryByTestId('page-writing')).toBeNull()
		expect(document.querySelector('[data-parasol-paper]')).toBeNull()
	})

	it('Paper mode sets the page on a sheet, and the app’s bar and status parts show', async () => {
		await host({ paper: () => true, bar, status })
		expect(document.querySelector('[data-parasol-paper]')).not.toBeNull()
		expect(screen.getByTestId('w-bar').textContent).toBe('r0')
		expect(screen.getByTestId('w-status').textContent).toBe('r0')
	})

	it('Focus mode puts the properties and the status line away, unless the app keeps the properties', async () => {
		const modes = $state({ focus: false, details: false })
		await host({ focus: () => modes.focus, details: () => modes.details, status })
		expect(screen.queryByTestId('page-properties')).not.toBeNull()
		modes.focus = true
		flushSync()
		await tick()
		flushSync()
		expect(screen.queryByTestId('page-properties')).toBeNull()
		expect(screen.queryByTestId('w-status')).toBeNull()
		modes.details = true
		flushSync()
		expect(screen.queryByTestId('page-properties')).not.toBeNull()
		modes.focus = false
		flushSync()
	})
})
