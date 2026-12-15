// A query source's positional rows (DataSource total / rowAt / positionOf): rows by position with
// only the windows held; windows answered out of order each land at their place, an answer for a
// view state the user has left is dropped, a window arriving wakes only its own rows' cells, and
// select all over it selects every row the query matches (less the ones ticked off), until the
// query changes.
import { describe, expect, it } from 'vitest'
import { flushSync } from 'svelte'
import { QuerySource, type QueryTransport } from './query.svelte'
import { MemorySource } from './memory.svelte'
import { ViewModel } from '../view-model.svelte'
import { answerFromSource, isPendingRow, makeView, runQuery, type Field, type PageQuery, type QueryAnswer, type QueryRequest } from '../core'

const FIELDS: Field[] = [
	{ id: 'name', name: 'Name', type: 'text', primary: true },
	{ id: 'n', name: 'N', type: 'number' },
]
const data = (count: number) =>
	new MemorySource(
		structuredClone(FIELDS),
		Array.from({ length: count }, (_, i) => ({ id: `r${i}`, values: { name: `row ${(i * 7919) % count}`, n: (i * 31) % 97 } })),
		{ raw: true },
	)
const settle = async () => {
	for (let i = 0; i < 10; i++) await Promise.resolve()
	flushSync()
}
const Q = (q: Partial<PageQuery> = {}): PageQuery => ({ sorts: [], filters: [], match: 'all', search: '', ...q })

/** A transport whose answers the test hands out, in any order. */
function controlled(src: MemorySource) {
	const asked: { req: QueryRequest; answer: () => void }[] = []
	const t: QueryTransport = {
		query: (req) => new Promise<QueryAnswer>((resolve) => asked.push({ req, answer: () => resolve(answerFromSource(src, req)) })),
	}
	return { t, asked }
}
const instant = (src: MemorySource): QueryTransport => ({ query: async (req) => answerFromSource(src, req) })

describe('QuerySource positional rows', () => {
	it('gives the row at a position when its window is held, and where a held row is', async () => {
		const s = new QuerySource('x', FIELDS, instant(data(1000)), { pageSize: 50, prefetch: 0 })
		s.want(500, 540)
		await settle()
		expect(s.total).toBe(1000)
		expect(s.rowAt(500)).toBe('r500')
		expect(s.positionOf('r520')).toBe(520)
		// Not held: no row there, and the views draw a stand-in.
		expect(s.rowAt(200)).toBe(undefined)
		expect(s.positionOf('r200')).toBe(-1)
		// The rows array is the rows held, never one as long as the query.
		expect(s.rows.length).toBeLessThan(200)
	})

	it('puts windows answered out of order each at its place', async () => {
		const src = data(2000)
		const { t, asked } = controlled(src)
		const s = new QuerySource('x', FIELDS, t, { pageSize: 50, prefetch: 0 })
		s.want(0, 40)
		await settle()
		asked[0].answer()
		await settle()
		s.want(1000, 1040)
		await settle()
		s.want(1500, 1540)
		await settle()
		expect(asked).toHaveLength(3)
		// The later window answers first.
		asked[2].answer()
		await settle()
		expect(s.rowAt(1500)).toBe('r1500')
		expect(s.rowAt(1000)).toBe(undefined)
		asked[1].answer()
		await settle()
		expect(s.rowAt(1000)).toBe('r1000')
		expect(s.rowAt(1500)).toBe('r1500')
		expect(s.positionOf('r1039')).toBe(1039)
	})

	it('drops an answer for a view state the user has left', async () => {
		const src = data(500)
		const { t, asked } = controlled(src)
		const s = new QuerySource('x', FIELDS, t, { pageSize: 50, prefetch: 0 })
		s.want(0, 40)
		await settle()
		const sorted = Q({ sorts: [{ field: 'n', dir: 'desc' }] })
		s.setQuery(sorted)
		await settle()
		const want = runQuery(src, { ...makeView(FIELDS), sorts: sorted.sorts }).rows
		// The sorted view's answer comes first, then the one for the view left behind.
		asked[asked.length - 1].answer()
		await settle()
		asked[0].answer()
		await settle()
		expect(s.rowAt(0)).toBe(want[0])
		expect(s.positionOf(want[10])).toBe(10)
	})

	it("wakes only the cells of a window's own rows when it arrives", async () => {
		const src = data(2000)
		const s = new QuerySource('x', FIELDS, instant(src), { pageSize: 50, prefetch: 0 })
		s.want(0, 40)
		await settle()
		let runs = 0
		const stop = $effect.root(() => {
			$effect(() => {
				void s.cell('r3', 'name')
				runs++
			})
		})
		flushSync()
		expect(runs).toBe(1)
		s.want(1000, 1040)
		await settle()
		expect(s.rowAt(1000)).toBe('r1000')
		expect(runs).toBe(1)
		stop()
	})
})

describe('select all over a query source', () => {
	const make = async () => {
		const src = data(1000)
		const source = new QuerySource('x', FIELDS, instant(src), { pageSize: 50, prefetch: 0 })
		const view = $state(makeView(source.fields, { kind: 'table' }))
		const vm = new ViewModel(source, view)
		void vm.order.length
		source.want(0, 40)
		await settle()
		return { vm, view, source }
	}

	it('selects every matching row, held or not, less the ones ticked off', async () => {
		const { vm } = await make()
		expect(vm.rowCount).toBe(1000)
		vm.sel.selectAllRows()
		expect(vm.sel.all).toBe(true)
		expect(vm.sel.count).toBe(1000)
		// A row not held is selected too: it's in the query.
		expect(vm.sel.isRow('r900')).toBe(true)
		// A stand-in isn't a row.
		const standIn = vm.order.at(900)!
		expect(isPendingRow(standIn)).toBe(true)
		expect(vm.sel.isRow(standIn)).toBe(false)
		vm.sel.pickRow('r3', 'toggle')
		expect(vm.sel.isRow('r3')).toBe(false)
		expect(vm.sel.count).toBe(999)
		// The ids the kit's commands act on: the held rows selected.
		expect(vm.sel.rows).toContain('r4')
		expect(vm.sel.rows).not.toContain('r3')
		expect(vm.sel.rows.length).toBeLessThan(100)
		vm.sel.pickRow('r3', 'toggle')
		expect(vm.sel.count).toBe(1000)
	})

	it('ends when the query changes, and when a row is picked on its own', async () => {
		const { vm, view } = await make()
		vm.sel.selectAllRows()
		view.search = 'row 1'
		void vm.order.length
		await settle()
		vm.sel.prune()
		expect(vm.sel.all).toBe(false)
		expect(vm.sel.count).toBe(0)
		vm.sel.selectAllRows()
		vm.sel.pickRow(vm.order.at(0)!)
		expect(vm.sel.all).toBe(false)
		expect(vm.sel.count).toBe(1)
	})
})
