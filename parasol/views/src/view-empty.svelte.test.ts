// What a view says when it has nothing to show, in whose words, and to whom: an empty source draws
// Add row with the app's own empty state above it; a search or filter that matched nothing says so
// once, with a way to clear it, also when the source ran it; a new search's count is said to a
// screen reader; and an app's own nouns replace "row" and "property".
import '@testing-library/jest-dom/vitest'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/svelte'
import { createRawSnippet, flushSync } from 'svelte'
import ViewHost from './ViewHost.svelte'
import { MemorySource } from './sources/memory.svelte'
import { QuerySource } from './sources/query.svelte'
import { answerFromSource, makeView, pendingRowId, type Field, type ViewConfig, type ViewKind } from './core'
import { loadAll } from './load-all'

beforeAll(loadAll)
// jsdom has no Web Animations, which the transitions of what shows and goes use.
if (!Element.prototype.animate) {
	Element.prototype.animate = function () {
		return { cancel() {}, finish() {}, play() {}, pause() {}, currentTime: 0, onfinish: null, finished: Promise.resolve() } as unknown as Animation
	}
}
afterEach(cleanup)

const FIELDS: Field[] = [
	{ id: 'name', name: 'Name', type: 'text', primary: true },
	{ id: 'n', name: 'N', type: 'number' },
]
const ROWS = ['Apple tree', 'Bean bed', 'Beet bed'].map((name, i) => ({ id: `r${i}`, values: { name, n: i } }))
const memory = (rows = ROWS) => new MemorySource(structuredClone(FIELDS), structuredClone(rows))
/** A source that searches and filters its own rows, and can add one. */
function asking(rows = ROWS) {
	const mem = memory(rows)
	return new QuerySource('x', structuredClone(FIELDS), {
		query: async (req) => answerFromSource(mem, req),
		records: async (req) => ({ rows: req.ids.map((id) => ({ id, values: {} })), labels: {} }),
		write: async () => ({ rows: [], labels: {} }),
	})
}
const stated = (kind: ViewKind, more: Partial<ViewConfig> = {}) => {
	const v = $state({ ...makeView(FIELDS, { kind }), ...more })
	return v
}
const empty = createRawSnippet(() => ({ render: () => '<p>Nothing planted yet</p>' }))
const said = () => document.querySelector('[data-parasol-announcer="polite"]')?.textContent ?? ''

describe('a view with nothing to show', () => {
	for (const kind of ['table', 'list', 'gallery'] as const) {
		it(`${kind}: an empty source shows the app's empty state above Add row, and no second message`, () => {
			render(ViewHost, { source: memory([]), view: stated(kind), empty })
			const own = screen.getByText('Nothing planted yet')
			const add = screen.getByText('Add row')
			expect(own.compareDocumentPosition(add) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
			expect(screen.queryByTestId('no-matches')).toBeNull()
		})

		it(`${kind}: a search the source ran that matched nothing says so, and Clear search brings the rows back`, async () => {
			const v = stated(kind, { search: 'zzz' })
			render(ViewHost, { source: asking(), view: v, empty })
			await waitFor(() => expect(screen.getByTestId('no-matches')).toHaveTextContent('No results for “zzz”'))
			expect(screen.queryByText('Add row')).toBeNull()
			expect(screen.queryByText('Nothing planted yet')).toBeNull()
			await fireEvent.click(screen.getByTestId('no-matches-clear-search'))
			flushSync()
			expect(v.search).toBe('')
			await waitFor(() => expect(screen.queryByTestId('no-matches')).toBeNull())
		})
	}

	it('a source with no rows still says Add row under a search of its own rows', () => {
		render(ViewHost, { source: memory([]), view: stated('list', { search: 'zzz' }) })
		expect(screen.getByText('Add row')).toBeVisible()
	})
})

describe('a new search says how many rows it left', () => {
	it('says the count, then that there are none, and nothing when the page opens', async () => {
		const v = stated('table')
		render(ViewHost, { source: memory(), view: v })
		await new Promise((r) => setTimeout(r, 550))
		expect(said()).toBe('')
		v.search = 'bed'
		await waitFor(() => expect(said()).toBe('2 rows'), { timeout: 2000 })
		v.search = 'zzz'
		await waitFor(() => expect(said()).toBe('No rows'), { timeout: 2000 })
		v.search = 'apple'
		await waitFor(() => expect(said()).toBe('1 row'), { timeout: 2000 })
	})

	it("waits for a source's own answer", async () => {
		const v = stated('list')
		render(ViewHost, { source: asking(), view: v })
		await waitFor(() => expect(screen.getByText('Apple tree')).toBeInTheDocument())
		v.search = 'bed'
		await waitFor(() => expect(said()).toBe('2 items'), { timeout: 2000 })
	})
})

describe("an app's own nouns", () => {
	const nouns = { row: ['note', 'notes'], property: ['detail', 'details'] } as const

	it('replace row and property in the menus, buttons and messages', async () => {
		const v = stated('table')
		const { component } = render(ViewHost, { source: memory(), view: v, nouns })
		expect(screen.getByTestId('new-row')).toHaveTextContent('New note')
		const vm = component.model()
		vm.sel.pickRow('r0', 'only')
		vm.sel.pickRow('r1', 'toggle')
		vm.menu = { row: 'r0', x: 5, y: 5 }
		flushSync()
		await waitFor(() => expect(screen.getByTestId('hide-row')).toHaveTextContent('Hide 2 notes'))
		expect(screen.getByTestId('menu-edit-property')).toHaveTextContent('Edit detail')
		expect(vm.said(1)).toBe('a note')
		expect(vm.said(3)).toBe('3 notes')
		vm.menu = null
		const told: string[] = []
		vm.tell = (text) => void told.push(text)
		vm.held([pendingRowId(9)], [], () => {})
		expect(told).toEqual(['Some of these notes aren’t loaded yet, so nothing changed'])
		v.filters = [{ id: 'f', field: 'name', op: 'contains', value: 'zzz' }]
		flushSync()
		expect(screen.getByTestId('no-matches')).toHaveTextContent('No notes match these filters.')
	})

	it('an empty view offers to add one', () => {
		render(ViewHost, { source: memory([]), view: stated('list'), nouns })
		expect(screen.getByText('Add note')).toBeVisible()
	})
})
