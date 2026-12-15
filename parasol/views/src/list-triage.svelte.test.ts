// Triage keys in a data view's List (flourish 109): with ViewHost's `triage`, J and K step
// down and up like ↓ ↑ (never from a field, never with a modifier), and deleting the selected row
// selects the one now in its place. Without `triage` J and K do nothing.
import '@testing-library/jest-dom/vitest'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/svelte'
import { flushSync } from 'svelte'
import ViewHost from './ViewHost.svelte'
import { MemorySource } from './sources/memory.svelte'
import { makeView } from './core'
import type { Field } from './core/model'
import { loadAll } from './load-all'

// The layouts, the page's editor and the rich text field load on first use; these tests draw them at once.
beforeAll(loadAll)

afterEach(cleanup)

const FIELDS: Field[] = [{ id: 'name', name: 'Name', type: 'text', primary: true }]

function show(triage: boolean) {
	const s = new MemorySource(structuredClone(FIELDS), [
		{ id: 'a', values: { name: 'A' } },
		{ id: 'b', values: { name: 'B' } },
		{ id: 'c', values: { name: 'C' } },
	])
	const view = $state(makeView(s.fields, { kind: 'list' }))
	render(ViewHost, { source: s, view, triage })
	return { s, list: screen.getByTestId('list') }
}
const selected = () => [...document.querySelectorAll('[data-row-id][aria-selected="true"]')].map((el) => el.getAttribute('data-row-id'))

describe('List triage', () => {
	it('J and K step down and up', async () => {
		const { list } = show(true)
		await fireEvent.keyDown(list, { key: 'j' })
		expect(selected()).toEqual(['a'])
		await fireEvent.keyDown(list, { key: 'j' })
		await fireEvent.keyDown(list, { key: 'j' })
		expect(selected()).toEqual(['c'])
		await fireEvent.keyDown(list, { key: 'k' })
		expect(selected()).toEqual(['b'])
	})

	it('leaves J and K alone when off or with a modifier', async () => {
		const { list } = show(false)
		await fireEvent.keyDown(list, { key: 'j' })
		expect(selected()).toEqual([])
		cleanup()
		const on = show(true)
		await fireEvent.keyDown(on.list, { key: 'j', metaKey: true })
		await fireEvent.keyDown(on.list, { key: 'J', shiftKey: true })
		expect(selected()).toEqual([])
	})

	it('deleting the selected row selects the one now in its place, and the one before at the end', async () => {
		const { s, list } = show(true)
		await fireEvent.keyDown(list, { key: 'j' })
		await fireEvent.keyDown(list, { key: 'j' })
		await fireEvent.keyDown(list, { key: 'Delete' })
		flushSync()
		expect(s.rows).toEqual(['a', 'c'])
		expect(selected()).toEqual(['c'])
		await fireEvent.keyDown(list, { key: 'Delete' })
		flushSync()
		expect(selected()).toEqual(['a'])
	})

	it('without triage a delete lets go of the selection, as before', async () => {
		const { list } = show(false)
		await fireEvent.keyDown(list, { key: 'ArrowDown' })
		await fireEvent.keyDown(list, { key: 'Delete' })
		flushSync()
		expect(selected()).toEqual([])
	})
})
