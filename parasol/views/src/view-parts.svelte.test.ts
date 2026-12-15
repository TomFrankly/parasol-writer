// The app's own parts of a view (ViewHost): `end` at the toolbar's end after ⋯, `header` above the
// toolbar in the view's column, and `onnew`, a New button last in the toolbar that calls the app.
// Left out, none of them is drawn.
import '@testing-library/jest-dom/vitest'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/svelte'
import { createRawSnippet } from 'svelte'
import ViewHost from './ViewHost.svelte'
import { MemorySource } from './sources/memory.svelte'
import { makeView, type Field } from './core'
import { loadAll } from './load-all'

beforeAll(loadAll)
afterEach(cleanup)

const FIELDS: Field[] = [{ id: 'name', name: 'Name', type: 'text', primary: true }]
function setup() {
	const source = new MemorySource(structuredClone(FIELDS), [{ id: 'a', values: { name: 'A' } }])
	const view = $state(makeView(source.fields))
	return { source, view }
}

describe('the app’s parts of a view', () => {
	it('draws none of them unless given', () => {
		render(ViewHost, setup())
		expect(screen.queryByTestId('view-new')).toBeNull()
		expect(screen.queryByTestId('view-header')).toBeNull()
	})

	it('draws `end` after ⋯ and New last, which calls the app', async () => {
		const onnew = vi.fn()
		const end = createRawSnippet(() => ({ render: () => '<button data-testid="app-upload">Upload</button>' }))
		render(ViewHost, { ...setup(), end, onnew, newLabel: 'New link', exportCSV: true })
		const bar = screen.getByTestId('toolbar')
		const more = screen.getByTestId('view-more')
		const upload = screen.getByTestId('app-upload')
		const add = screen.getByTestId('view-new')
		expect(bar).toContainElement(upload)
		expect(more.compareDocumentPosition(upload) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
		expect(upload.compareDocumentPosition(add) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
		expect(add).toHaveTextContent('New link')
		await fireEvent.click(add)
		expect(onnew).toHaveBeenCalledOnce()
	})

	it('draws `header` above the toolbar', () => {
		const header = createRawSnippet(() => ({ render: () => '<p data-testid="summary">12 broken</p>' }))
		render(ViewHost, { ...setup(), header })
		const top = screen.getByTestId('view-header')
		expect(top).toContainElement(screen.getByTestId('summary'))
		expect(top.compareDocumentPosition(screen.getByTestId('toolbar')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
	})
})
