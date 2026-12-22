// A source that outlives its views (an app keeps its data for the session and mounts views over
// it as the user moves about) must not keep them: a view model listens to its source, and a
// listener that held the model kept every unmounted view, DOM and all, for as long as the source
// lived. These mount and unmount a view over one long-lived source, collect garbage, and count
// the listeners left on the source.
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { cleanup, render } from '@testing-library/svelte'
import { flushSync } from 'svelte'
import { setFlagsFromString } from 'node:v8'
import { runInNewContext } from 'node:vm'
import ViewHost from './ViewHost.svelte'
import { ViewModel } from './view-model.svelte'
import { MemorySource, type MemoryRow } from './sources/memory.svelte'
import { groupBy, makeView, type Field, type SourceChange, type ViewConfig, type ViewKind } from './core'
import { FIELDS, sampleRows } from './sample/features'
import { loadAll } from './load-all'

beforeAll(loadAll)
afterEach(cleanup)

setFlagsFromString('--expose-gc')
const gc = runInNewContext('gc') as () => void

/** A MemorySource that counts who is listening to it. */
class Counted extends MemorySource {
	listening = 0
	constructor(fields: Field[], rows: MemoryRow[]) {
		super(structuredClone(fields), rows)
	}
	override subscribe(listener: (change: SourceChange) => void) {
		const stop = super.subscribe(listener)
		this.listening++
		let stopped = false
		return () => {
			if (!stopped) this.listening--
			stopped = true
			stop()
		}
	}
}

/** Collects garbage until `done` or a few seconds pass: finalizers run some time after a collection. */
async function collect(done: () => boolean) {
	// The test setup's mocks (ResizeObserver, matchMedia) remember every call's arguments.
	vi.clearAllMocks()
	// A turn of its own for each collection: a WeakRef read (`done` may read one) keeps its target to the end of the turn.
	for (let i = 0; i < 10; i++) {
		await new Promise((r) => setTimeout(r, 10))
		gc()
		await new Promise((r) => setTimeout(r, 10))
		if (done()) break
	}
}

const viewOf = (kind: ViewKind, patch: Partial<ViewConfig> = {}) => {
	const v = $state(makeView(FIELDS, { kind, ...patch }))
	if (kind === 'board') groupBy(v, FIELDS.find((f) => f.id === 'status') ?? null)
	return v
}

const REMOUNTS = 3

/**
 * Mounts a view over `source` and unmounts it, REMOUNTS times, then once over another source.
 * That last mount is for what remembers only the latest of something, none of it a leak: jsdom
 * keeps the elements its last selector queries found, and Svelte's dev build the state its last
 * flush wrote. After it they hold the other source's view. A function of its own (not the test's
 * body) so nothing of a mount is still on the test's stack when garbage is collected.
 */
function remount(source: Counted, kind: ViewKind, props: { opened?: string } = {}, drawn: ViewKind = kind) {
	const other = new Counted(FIELDS, sampleRows())
	for (let i = 0; i <= REMOUNTS; i++) {
		const over = i < REMOUNTS ? source : other
		const { unmount, container } = render(ViewHost, { source: over, view: viewOf(kind, kind === 'table' && drawn === 'list' ? { sidePeek: { show: 'list' } } : {}), ...props })
		flushSync()
		expect(container.innerHTML).toContain(`data-testid="${drawn}"`)
		expect(over.listening).toBeGreaterThan(0)
		unmount()
	}
}

describe('a view remounted over a long-lived source', { timeout: 30_000 }, () => {
	for (const kind of ['table', 'list', 'board', 'gallery', 'calendar'] as const) {
		it(`leaves no ${kind} behind on the source`, async () => {
			const source = new Counted(FIELDS, sampleRows())
			remount(source, kind)
			await collect(() => source.listening === 0)
			expect(source.listening).toBe(0)
		})
	}

	it('leaves none behind with a row open in the pane', async () => {
		const source = new Counted(FIELDS, sampleRows())
		// A table set to show as a list beside its side peek (ViewConfig.sidePeek).
		remount(source, 'table', { opened: source.rows[0] }, 'list')
		await collect(() => source.listening === 0)
		expect(source.listening).toBe(0)
	})

	it('leaves none behind on a source that is not Svelte state (read through `tracked`)', async () => {
		const source = new Counted(FIELDS, sampleRows())
		Object.defineProperty(source, 'reactive', { value: false })
		remount(source, 'table')
		await collect(() => source.listening === 0)
		expect(source.listening).toBe(0)
	})

	it('keeps listening while the view is mounted', async () => {
		const source = new Counted(FIELDS, sampleRows())
		render(ViewHost, { source, view: viewOf('table') })
		flushSync()
		const mounted = source.listening
		await collect(() => source.listening < mounted)
		expect(source.listening).toBe(mounted)
	})
})

/** Makes a view model and lets go of it. */
function makeAndDrop(source: Counted): void {
	new ViewModel(source, makeView(FIELDS))
}

/** A source and its model, the source holding the model through a listener of the app's; both dropped. */
function makeHeldBySource(): WeakRef<ViewModel> {
	const source = new Counted(FIELDS, sampleRows())
	const vm = new ViewModel(source, makeView(FIELDS))
	source.subscribe(() => void vm.rows)
	return new WeakRef(vm)
}

describe('a view model and its source', { timeout: 30_000 }, () => {
	it('counts the source’s changes for as long as it is held', async () => {
		const source = new Counted(FIELDS, sampleRows())
		const vm = new ViewModel(source, makeView(FIELDS))
		await collect(() => source.listening < 1)
		expect(source.listening).toBe(1)
		const title = FIELDS.find((f) => f.primary)!.id
		const was = source.cell(source.rows[0], title).value
		source.write([{ row: source.rows[0], field: title, value: 'Changed' }])
		expect(vm.canUndo).toBe(true)
		vm.undo()
		expect(source.cell(source.rows[0], title).value).toEqual(was)
	})

	it('is taken off the source once it is dropped', async () => {
		const source = new Counted(FIELDS, sampleRows())
		makeAndDrop(source)
		expect(source.listening).toBe(1)
		await collect(() => source.listening === 0)
		expect(source.listening).toBe(0)
	})

	it('is collected with a source that reaches it (an app’s own listener that uses the model)', async () => {
		const model = makeHeldBySource()
		await collect(() => !model.deref())
		expect(model.deref()).toBeUndefined()
	})

	it('stops listening at once when disposed', () => {
		const source = new Counted(FIELDS, sampleRows())
		const vm = new ViewModel(source, makeView(FIELDS))
		expect(source.listening).toBe(1)
		vm.dispose()
		vm.dispose()
		expect(source.listening).toBe(0)
	})
})
