// A row opened as a full page closes, even though Back clears the row before the page is torn down.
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
const ROWS = ['Apple', 'Banana'].map((name, i) => ({ id: `r${i}`, values: { name } }))

function host(openEarly: boolean) {
	const s = new MemorySource(structuredClone(FIELDS), structuredClone(ROWS))
	const view = $state(makeView(s.fields, { kind: 'list' }))
	view.openIn = 'page'
	const page = createRawSnippet((row: () => OpenedRow) => ({
		render: () => '<div data-testid="full-page"></div>',
		setup: (el) => {
			$effect(() => {
				el.textContent = row().id
			})
		},
	}))
	const props = $state<{ source: MemorySource; view: typeof view; opened: string | null; page: typeof page; openEarly?: boolean }>({ source: s, view, opened: 'r0', page, openEarly })
	render(ViewHost, { props })
	flushSync()
	return props
}

describe('full page close', () => {
	for (const early of [false, true]) {
		it(`closes without throwing${early ? ' (openEarly)' : ''}`, async () => {
			const props = host(early)
			expect(screen.getByTestId('full-page').textContent).toBe('r0')
			props.opened = null
			flushSync()
			await tick()
			flushSync()
			expect(screen.queryByTestId('full-page')).toBeNull()
		})
	}

	it('goes from one row to the next', async () => {
		const props = host(true)
		props.opened = 'r1'
		flushSync()
		await tick()
		expect(screen.getByTestId('full-page').textContent).toBe('r1')
	})
})
