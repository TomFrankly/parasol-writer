// The pure pipeline's cost per interaction, at 1,000 and 10,000 rows of the catalog's #/perf fixture:
// ms (median of 5), cell reads and effect runs per step. Off in the normal run; run it with
//   BENCH=1 npx vitest run packages/views/src/bench   (BENCH_N=10000 for one size)
import { describe, it } from 'vitest'
import { flushSync } from 'svelte'
import { ViewModel } from '../view-model.svelte'
import { MemorySource } from '../sources/memory.svelte'
import { makeView, groupBy } from '../core/view'
import { FIELDS, makeRows } from './fixture'

function time(label: string, fn: () => void, runs = 5) {
	const out: number[] = []
	for (let i = 0; i < runs; i++) {
		const t = performance.now()
		fn()
		out.push(performance.now() - t)
	}
	out.sort((a, b) => a - b)
	console.log(`${label.padEnd(44)} median ${out[out.length >> 1].toFixed(2)}ms  [${out.map((x) => x.toFixed(1)).join(' ')}]`)
}

for (const n of (process.env.BENCH_N ? [Number(process.env.BENCH_N)] : [1000, 10000])) {
	describe.skipIf(!process.env.BENCH)(`${n} rows`, () => {
		it('pipeline', { timeout: 120_000 }, () => {
			let cells = 0
			class Counting extends MemorySource {
				cell(row: string, field: string) {
					cells++
					return super.cell(row, field)
				}
			}
			const rows = makeRows(n)
			let source!: Counting
			let vm!: ViewModel
			let view!: ReturnType<typeof makeView>
			let fresh = 0
			const stop = $effect.root(() => {
				time('construct source', () => (source = new Counting(structuredClone(FIELDS), structuredClone(rows))), 1)
				const v = $state(makeView(source.fields, { name: 'All', kind: 'table', sorts: [{ field: 'no', dir: 'asc' }] }))
				view = v
				vm = new ViewModel(source, view)
				$effect(() => {
					void vm.result
					void vm.rows
					void vm.selection
					fresh++
				})
				$effect(() => vm.sync())
			})
			const step = (label: string, fn: (i: number) => void, runs = 5) => {
				let i = 0
				const c0 = cells
				const f0 = fresh
				time(label, () => {
					fn(i++)
					flushSync()
				}, runs)
				console.log(`   cell reads/run ${((cells - c0) / runs).toFixed(0)}, effect runs/run ${((fresh - f0) / runs).toFixed(1)}`)
			}
			step('first read', () => {}, 1)
			step('write one cell (s1, not sorted)', (i) => source.write([{ row: 'p' + (20 + i), field: 's1', value: i }]))
			step('write sorted cell (no)', (i) => source.write([{ row: 'p' + (20 + i), field: 'no', value: 5000 + i }]))
			step('select a row', (i) => vm.sel.pickRow('p' + (30 + i)))
			step('select all', () => vm.sel.selectAllRows())
			step('clear selection', () => vm.sel.clear())
			step('type a search char', (i) => (view.search = 'Mon 1'.slice(0, i + 1)))
			step('clear search', () => (view.search = ''))
			step('add a filter', (i) => { view.filters = [...view.filters, { id: 'f' + i, field: 's2', op: '>', value: 30 + i }] })
			step('remove filters', () => { view.filters = [] })
			step('change sort', (i) => { view.sorts = [{ field: i % 2 ? 'name' : 's3', dir: 'asc' }] })
			step('sort by multi', (i) => { view.sorts = [{ field: 'type', dir: i % 2 ? 'asc' : 'desc' }] })
			step('sort by date', (i) => { view.sorts = [{ field: 'seen', dir: i % 2 ? 'asc' : 'desc' }] })
			step('group by gen', (i) => groupBy(view, i % 2 ? null : FIELDS[3]))
			step('group by type', (i) => groupBy(view, i % 2 ? null : FIELDS[2]))
			groupBy(view, FIELDS[2])
			flushSync()
			step('grouped: write one cell', (i) => source.write([{ row: 'p' + (20 + i), field: 's1', value: i + 100 }]))
			step('grouped: select a row', (i) => vm.sel.pickRow('p' + (30 + i)))
			step('grouped: select all', () => vm.sel.selectAllRows())
			step('switch view (new ViewModel)', () => {
				vm = new ViewModel(source, makeView(source.fields, { name: 'X', kind: 'table', sorts: [{ field: 'name', dir: 'asc' }] }))
				void vm.result
				void vm.rows
			})
			stop()
		})
	})
}
