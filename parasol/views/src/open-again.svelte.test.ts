// A click on the row already open tells the app again (ViewHost's `onopen`), so an app that put the
// row's page away (a note pane it closed) can show it again; a double-click opens it only once.
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render } from '@testing-library/svelte'
import { tick } from 'svelte'
import ViewHost from './ViewHost.svelte'
import { MemorySource } from './sources/memory.svelte'
import { makeView, type Field } from './core'
import { loadAll } from './load-all'

beforeAll(loadAll)
afterEach(cleanup)

const FIELDS: Field[] = [{ id: 'name', name: 'Name', type: 'text', primary: true }]
const source = () =>
	new MemorySource(structuredClone(FIELDS), [
		{ id: 'r1', values: { name: 'One' } },
		{ id: 'r2', values: { name: 'Two' } },
	])

describe('onopen', () => {
	it('fires again when the open row is opened again, and not for a double-click’s second open', async () => {
		const onopen = vi.fn()
		const r = render(ViewHost, { source: source(), view: makeView(FIELDS, { kind: 'list' }), rowIn: 'app', onopen })
		await tick()
		const vm = (r.component as unknown as { model(): import('./view-model.svelte').ViewModel }).model()
		vm.open('r1')
		await tick()
		expect(onopen.mock.calls).toEqual([['r1', 'side']])
		vm.open('r1')
		await tick()
		expect(onopen.mock.calls).toEqual([['r1', 'side'], ['r1', 'side']])
		// A double-click on the open row: its click already opened it.
		const item = document.querySelector<HTMLElement>('[data-row-id="r1"]')!
		await fireEvent.dblClick(item)
		expect(onopen).toHaveBeenCalledTimes(2)
		vm.open('r2')
		await tick()
		expect(onopen).toHaveBeenLastCalledWith('r2', 'side')
		expect(onopen).toHaveBeenCalledTimes(3)
	})
})
