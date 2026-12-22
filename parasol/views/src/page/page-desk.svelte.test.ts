// A row page in Paper mode draws the row's own desk and its Reposition through ViewHost's
// `writing` (desk, deskRepositioning): the app keeps both per row, and hears when Reposition closes.
import '@testing-library/jest-dom/vitest'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/svelte'
import ViewHost from '../ViewHost.svelte'
import { MemorySource } from '../sources/memory.svelte'
import { makeView, type Field } from '../core'
import { loadAll } from '../load-all'
import type { PageWriting } from './writing'

beforeAll(loadAll)
afterEach(() => {
	cleanup()
	vi.restoreAllMocks()
})

const FIELDS: Field[] = [{ id: 'name', name: 'Name', type: 'text', primary: true }]
const WEB = 'https://example.org/desk.jpg'

function show(writing: PageWriting) {
	// jsdom has no canvas: Paper's desk asks for WebGL.
	vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
	const source = new MemorySource(structuredClone(FIELDS), [{ id: 'a', values: { name: 'Alpha' } }])
	render(ViewHost, { source, view: makeView(source.fields, { kind: 'list' }), opened: 'a', writing })
}

describe('a row page’s own desk', () => {
	it('shows the row’s desk picture’s Reposition while the app says it’s open, and tells it when it closes', async () => {
		const set = vi.fn()
		const desk = vi.fn(() => ({ color: '#334455', image: WEB }))
		show({ paper: () => true, desk, deskRepositioning: { on: () => true, set } })
		await screen.findByTestId('desk-reposition-tools')
		expect(desk).toHaveBeenCalledWith('a')
		await fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
		expect(set).toHaveBeenCalledWith('a', false)
	})

	it('draws no Reposition outside Paper mode or while the app says it’s closed', async () => {
		show({ paper: () => true, desk: () => ({ color: '#334455', image: WEB }), deskRepositioning: { on: () => false, set: () => {} } })
		await screen.findByTestId('item-page')
		expect(screen.queryByTestId('desk-reposition-tools')).toBeNull()
		cleanup()
		show({ paper: () => false, desk: () => ({ color: '#334455', image: WEB }), deskRepositioning: { on: () => true, set: () => {} } })
		await screen.findByTestId('item-page')
		expect(screen.queryByTestId('desk-reposition-tools')).toBeNull()
	})
})
