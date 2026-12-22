// A view model ViewHost is done with stops listening to the source at once, not at the next GC.
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { cleanup, render } from '@testing-library/svelte'
import { flushSync } from 'svelte'
import ViewHost from './ViewHost.svelte'
import { MemorySource } from './sources/memory.svelte'
import { ViewModel } from './view-model.svelte'
import { makeView } from './core'
import { FIELDS, sampleRows } from './sample/features'
import { loadAll } from './load-all'
import { createToaster } from '@parasolui/ui/toast'

beforeAll(loadAll)
afterEach(cleanup)

/** A source that counts its listeners. */
function counted() {
	const source = new MemorySource(structuredClone(FIELDS), sampleRows())
	let live = 0
	const subscribe = source.subscribe.bind(source)
	source.subscribe = (l) => {
		live++
		const stop = subscribe(l)
		let done = false
		return () => {
			if (!done) live--
			done = true
			stop()
		}
	}
	return { source, live: () => live }
}

describe('ViewHost retires the models it is done with', () => {
	it('one listener however often the view changes, none once it goes', () => {
		const { source, live } = counted()
		const props = $state({ source, view: makeView(FIELDS, { kind: 'table' }) })
		const r = render(ViewHost, props)
		flushSync()
		const first = live()
		for (const kind of ['list', 'gallery', 'board', 'table'] as const) {
			props.view = makeView(FIELDS, { kind })
			flushSync()
		}
		expect(live()).toBe(first)
		r.unmount()
		flushSync()
		expect(live()).toBe(0)
		// Draws four layouts in turn: slow when the whole suite runs beside it.
	}, 20_000)
})

describe('ViewModel.retire', () => {
	it('with its delete toast up, it waits for the next change to let go', () => {
		const { source, live } = counted()
		// A source with no trash: the toast can only undo the last change, so it listens for a newer one.
		Object.defineProperty(source, 'restoreRows', { value: undefined })
		const vm = new ViewModel(source, makeView(FIELDS))
		vm.toaster = createToaster()
		vm.removeRows([source.rows[0]])
		expect(live()).toBe(1)
		vm.retire()
		expect(live()).toBe(1)
		source.write([{ row: source.rows[0], field: FIELDS[0].id, value: 'x' }])
		expect(live()).toBe(0)
	})
	it('with a trash it lets go at once, and its Undo still brings the row back after newer changes', () => {
		const { source, live } = counted()
		const vm = new ViewModel(source, makeView(FIELDS))
		vm.toaster = createToaster()
		const gone = source.rows[0]
		vm.removeRows([gone])
		const undo = vm.toaster.toasts[0].action!.onClick
		vm.retire()
		expect(live()).toBe(0)
		source.write([{ row: source.rows[0], field: FIELDS[0].id, value: 'x' }])
		undo()
		expect(source.rows).toContain(gone)
		expect(source.cell(source.rows.find((r) => r !== gone)!, FIELDS[0].id).value).toBe('x')
	})
})
