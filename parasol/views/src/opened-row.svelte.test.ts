// A custom row page (ViewHost's `page`) can show its row another way, as ItemPage's expand button
// does: `openAs` goes full page and back to the view's peek (`peek`), Notion's Open in.
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { cleanup, render } from '@testing-library/svelte'
import { createRawSnippet, flushSync } from 'svelte'
import ViewHost, { type OpenedRow } from './ViewHost.svelte'
import { MemorySource } from './sources/memory.svelte'
import { makeView, type Field, type ViewConfig } from './core'
import { loadAll } from './load-all'

beforeAll(loadAll)
afterEach(cleanup)

const FIELDS: Field[] = [{ id: 'name', name: 'Name', type: 'text', primary: true }]
const ROWS = ['Apple', 'Banana'].map((name, i) => ({ id: `r${i}`, values: { name } }))

function host(openIn: ViewConfig['openIn']) {
	const s = new MemorySource(structuredClone(FIELDS), structuredClone(ROWS))
	const view = $state(makeView(s.fields, { kind: 'list' }))
	view.openIn = openIn
	let last: OpenedRow | null = null
	const page = createRawSnippet((row: () => OpenedRow) => ({
		render: () => '<div data-testid="custom-page"></div>',
		setup: () => {
			last = row()
		},
	}))
	render(ViewHost, { props: { source: s, view, opened: 'r0', page } })
	flushSync()
	return { row: () => last! }
}

describe('OpenedRow.openAs', () => {
	it('says which peek the view opens pages in', () => {
		expect(host('side').row().peek).toBe('side')
		cleanup()
		expect(host('center').row().peek).toBe('center')
	})

	it('goes full page and back to the side peek', () => {
		const h = host('side')
		expect(h.row().as).toBe('side')
		h.row().openAs('page')
		flushSync()
		expect(h.row().as).toBe('page')
		expect(h.row().id).toBe('r0')
		h.row().openAs(h.row().peek)
		flushSync()
		expect(h.row().as).toBe('side')
	})
})
