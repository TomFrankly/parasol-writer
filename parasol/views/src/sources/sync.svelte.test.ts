// syncWrites, an optimistic update: each value change shows at once and is sent; its cells
// are marked pending while it saves and failed when it didn't, and Revert writes the saved value back.
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { cleanup, render } from '@testing-library/svelte'
import { flushSync, tick } from 'svelte'
import { SAVED_MARK_MS, SyncTracker } from '@parasolui/ui/sync'
import ViewHost from '../ViewHost.svelte'
import { MemorySource } from './memory.svelte'
import { syncWrites } from './sync.svelte'
import { makeView } from '../core'
import type { Edit, Field } from '../core/model'
import { loadAll } from '../load-all'

// The layouts, the page's editor and the rich text field load on first use; these tests draw them at once.
beforeAll(loadAll)

afterEach(cleanup)

const FIELDS: Field[] = [
	{ id: 'name', name: 'Name', type: 'text', primary: true },
	{ id: 'effort', name: 'Effort', type: 'number' },
]
const make = () =>
	new MemorySource(
		structuredClone(FIELDS),
		['a', 'b'].map((id, i) => ({ id, values: { name: id.toUpperCase(), effort: i + 1 } })),
	)

function deferred() {
	let resolve!: () => void
	let reject!: (e: unknown) => void
	const promise = new Promise<void>((res, rej) => ((resolve = res), (reject = rej)))
	return { promise, resolve, reject }
}
const settle = async () => {
	for (let i = 0; i < 4; i++) await tick()
	flushSync()
}

describe('syncWrites', () => {
	it('sends each change with its values and marks the cells pending until saved', async () => {
		const sync = new SyncTracker({ online: () => true })
		const d = deferred()
		const save = vi.fn((_: Edit[]) => d.promise)
		const { source } = syncWrites(make(), { sync, save })
		source.write([{ row: 'a', field: 'effort', value: 5 }])
		expect(save).toHaveBeenCalledWith([{ row: 'a', field: 'effort', value: 5 }])
		expect(source.sync.cellState('a', 'effort')).toBe('pending')
		expect(source.sync.cellState('b', 'effort')).toBeUndefined()
		d.resolve()
		await settle()
		expect(source.sync.cellState('a', 'effort')).toBe('saved')
		expect(sync.state).toBe('saved')
		sync.destroy()
	})

	it('sends an undo too, after the change it undoes', async () => {
		const sync = new SyncTracker({ online: () => true })
		const save = vi.fn(async (_: Edit[]) => {})
		const { source } = syncWrites(make(), { sync, save })
		source.write([{ row: 'a', field: 'effort', value: 5 }])
		source.undo()
		await vi.waitFor(() => expect(save).toHaveBeenLastCalledWith([{ row: 'a', field: 'effort', value: 1 }]))
		sync.destroy()
	})

	it('keeps an edit that failed on screen when the rows load again, and Revert takes what loaded', async () => {
		const sync = new SyncTracker({ online: () => true })
		const save = vi.fn(async (_: Edit[]) => {
			throw new Error('nope')
		})
		const { source } = syncWrites(make(), { sync, save })
		source.write([{ row: 'a', field: 'effort', value: 5 }])
		await vi.waitFor(() => expect(sync.failed).toBe(1))
		source.load([{ id: 'a', values: { name: 'A', effort: 9 } }])
		expect(source.data[0].values.effort).toBe(5)
		expect(save).toHaveBeenCalledTimes(1)
		sync.revert()
		expect(source.data[0].values.effort).toBe(9)
		sync.destroy()
	})

	it('Revert leaves alone a cell typed over since, and Retry ends on the newest values', async () => {
		const sync = new SyncTracker({ online: () => true })
		let down = true
		const server: Record<string, unknown> = {}
		const { source } = syncWrites(make(), {
			sync,
			save: async (edits) => {
				if (down) throw new Error('nope')
				for (const e of edits) server[`${e.row}.${e.field}`] = e.value
			},
		})
		source.write([
			{ row: 'a', field: 'effort', value: 5 },
			{ row: 'b', field: 'effort', value: 6 },
		])
		await vi.waitFor(() => expect(sync.failed).toBe(1))
		down = false
		source.write([{ row: 'a', field: 'effort', value: 7 }])
		await vi.waitFor(() => expect(server['a.effort']).toBe(7))
		expect(sync.failed).toBe(1)
		sync.retry()
		await vi.waitFor(() => expect(server).toEqual({ 'a.effort': 7, 'b.effort': 6 }))
		await vi.waitFor(() => expect(sync.failed).toBe(0))
		down = true
		source.write([{ row: 'a', field: 'effort', value: 8 }])
		await vi.waitFor(() => expect(sync.failed).toBe(1))
		sync.revert()
		expect(source.data[0].values.effort).toBe(7)
		sync.destroy()
	})

	it('keeps a failed value marked, and Revert writes the saved value back without sending it', async () => {
		const sync = new SyncTracker({ online: () => true })
		const save = vi.fn(async (_: Edit[]) => {
			throw new Error('nope')
		})
		const { source } = syncWrites(make(), { sync, save })
		source.write([{ row: 'a', field: 'effort', value: 5 }])
		await settle()
		expect(source.cell('a', 'effort').value).toBe(5)
		expect(source.sync.cellState('a', 'effort')).toBe('failed')
		sync.revert()
		expect(source.cell('a', 'effort').value).toBe(1)
		expect(source.sync.cellState('a', 'effort')).toBeUndefined()
		expect(save).toHaveBeenCalledOnce()
		sync.destroy()
	})

	it('marks the table cell: dimmed while saving, a red corner when it failed', async () => {
		const sync = new SyncTracker({ online: () => true })
		const d = deferred()
		const { source } = syncWrites(make(), { sync, save: () => d.promise })
		const view = $state(makeView(source.fields, { kind: 'table' }))
		render(ViewHost, { source, view })
		const mark = () => document.querySelector('[data-cell][data-row="a"][data-field="effort"] [data-testid="sync-mark"]') as HTMLElement | null
		expect(mark()).toBeNull()
		source.write([{ row: 'a', field: 'effort', value: 5 }])
		await settle()
		expect(mark()?.dataset.sync).toBe('pending')
		// The cell itself says it's saving (its value dims), not a :has() rule over the whole page.
		const host = () => document.querySelector('[data-cell][data-row="a"][data-field="effort"]')!
		expect(host().hasAttribute('data-sync-pending')).toBe(true)
		d.reject(new Error('nope'))
		await settle()
		expect(mark()?.dataset.sync).toBe('failed')
		expect(host().hasAttribute('data-sync-pending')).toBe(false)
		expect(mark()?.textContent).toBe('Couldn’t save')
		sync.revert()
		await settle()
		expect(mark()).toBeNull()
		sync.destroy()
	})

	it('ticks the table cell once its save went through, then takes the tick away', async () => {
		vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
		try {
			const sync = new SyncTracker({ online: () => true })
			const d = deferred()
			const { source } = syncWrites(make(), { sync, save: () => d.promise })
			const view = $state(makeView(source.fields, { kind: 'table' }))
			render(ViewHost, { source, view })
			const mark = () => document.querySelector('[data-cell][data-row="a"][data-field="effort"] [data-testid="sync-mark"]') as HTMLElement | null
			source.write([{ row: 'a', field: 'effort', value: 5 }])
			d.resolve()
			await settle()
			expect(mark()?.dataset.sync).toBe('saved')
			expect(mark()?.textContent).toBe('Saved')
			vi.advanceTimersByTime(SAVED_MARK_MS)
			await settle()
			expect(mark()).toBeNull()
			sync.destroy()
		} finally {
			vi.useRealTimers()
		}
	})
})
