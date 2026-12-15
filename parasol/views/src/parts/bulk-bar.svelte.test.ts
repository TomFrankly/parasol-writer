// The selection bar shows only over a table (it was in List and Gallery too),
// for two or more selected rows: one selected row stays marked with no bar. In every
// other layout the selected items' right-click menu has its actions, in the layout's word.
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/svelte'
import { createRawSnippet, flushSync, tick, type Snippet } from 'svelte'
import ViewHost, { type OpenedRow } from '../ViewHost.svelte'
import { MemorySource } from '../sources/memory.svelte'
import { makeView, type ViewKind } from '../core/view'
import type { Field } from '../core/model'
import { loadAll } from '../load-all'

// The layouts, the page's editor and the rich text field load on first use; these tests draw them at once.
beforeAll(loadAll)

afterEach(cleanup)

const FIELDS: Field[] = [
	{ id: 'name', name: 'Name', type: 'text', primary: true },
	{ id: 'kind', name: 'Kind', type: 'text' },
]
function host(kind: ViewKind, props: { page?: Snippet<[OpenedRow]> } = {}) {
	const source = new MemorySource(
		structuredClone(FIELDS),
		['a', 'b', 'c'].map((id) => ({ id, values: { name: id.toUpperCase(), kind: 'x' } })),
	)
	const view = $state(makeView(source.fields, { kind }))
	render(ViewHost, { source, view, ...props })
}

const press = (el: Element, init: MouseEventInit = {}) => el.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0, ...init }))
const settle = async () => {
	flushSync()
	await tick()
}

describe.each([
	['list', 'list-item'],
	['gallery', 'card'],
	['board', 'card'],
] as const)('no selection bar in %s (only a table has one)', (kind, item) => {
	it('two or more ⌘-picked items show no bar; their right-click menu has the bar\'s actions', async () => {
		document.elementFromPoint ??= () => null
		host(kind)
		press(screen.getAllByTestId(item)[0], { metaKey: true })
		press(screen.getAllByTestId(item)[1], { metaKey: true })
		await settle()
		expect(screen.getAllByTestId(item).filter((e) => e.getAttribute('aria-selected') === 'true')).toHaveLength(2)
		expect(screen.queryByTestId('bulk-bar')).toBeNull()
		expect(screen.getByTestId('toolbar').hasAttribute('data-bulk')).toBe(false)
		// The right-click on a picked item acts on both: the bar's actions are here.
		await fireEvent.contextMenu(screen.getAllByTestId(item)[1], { clientX: 10, clientY: 10 })
		await settle()
		const noun = kind === 'board' ? 'card' : 'item'
		expect(screen.getByTestId('menu-delete').textContent).toContain(`Delete 2 ${noun}s`)
		expect(screen.getByTestId('menu-duplicate').textContent).toContain(`Duplicate 2 ${noun}s`)
		expect(screen.getByTestId('menu-edit-property')).toBeTruthy()
		expect(screen.getByTestId('menu-select-all').textContent).toContain('Select all 3')
		await fireEvent.click(screen.getByTestId('menu-select-all'))
		await settle()
		expect(screen.getAllByTestId(item).filter((e) => e.getAttribute('aria-selected') === 'true')).toHaveLength(3)
		expect(screen.queryByTestId('bulk-bar')).toBeNull()
	})

	it('a click opens the item; closing its page leaves it marked, with no bar', async () => {
		document.elementFromPoint ??= () => null
		let close = () => {}
		const page = createRawSnippet((row: () => OpenedRow) => ({
			render: () => '<div data-testid="custom-page"></div>',
			setup: () => {
				close = row().close
			},
		}))
		host(kind, { page })
		press(screen.getAllByTestId(item)[1])
		window.dispatchEvent(new MouseEvent('pointerup', { bubbles: true, button: 0 }))
		await settle()
		expect(screen.getByTestId('custom-page')).toBeTruthy()
		expect(screen.queryByTestId('bulk-bar')).toBeNull()
		close()
		await settle()
		// Closing the page marks the item so the keys go on from it: highlighted, still no bar.
		expect(screen.queryByTestId('custom-page')).toBeNull()
		expect(screen.getAllByTestId(item)[1].getAttribute('aria-selected')).toBe('true')
		expect(screen.queryByTestId('bulk-bar')).toBeNull()
	})
})

describe('the selection bar in a table', () => {
	it('one ticked row shows no bar; a second tick brings it', async () => {
		document.elementFromPoint ??= () => null
		host('table')
		const picks = () => [...document.querySelectorAll<HTMLElement>('[data-testid="row-pick"]')]
		press(picks()[0])
		await settle()
		expect(document.querySelectorAll('[role="row"][aria-selected="true"], .dv-gutter.on').length).toBeGreaterThan(0)
		expect(screen.queryByTestId('bulk-bar')).toBeNull()
		press(picks()[2])
		await settle()
		expect(screen.getByTestId('bulk-count').textContent).toBe('2 selected')
	})
})
