// What opening a calendar view (a month) and moving three months costs at 1,000 and 100,000 rows,
// drawn in jsdom: ms (median of 7), and the cell reads and date texts parsed per open. Off in the
// normal run; run it with
//   BENCH=1 npx vitest run packages/views/src/bench/calendar.svelte.test.ts   (BENCH_N=100000 for one size,
//   BENCH_DEEP=1 for a source whose rows are deep state)
import { afterAll, beforeAll, describe, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/svelte'
import { flushSync } from 'svelte'
import ViewHost from '../ViewHost.svelte'
import { MemorySource, type MemoryRow } from '../sources/memory.svelte'
import { makeView, type Field } from '../core'
import { addDays, todayKey } from '@parasolui/ui/date-picker'
import { loadAll } from '../load-all'

const FIELDS: Field[] = [
	{ id: 'plan', name: 'Plan', type: 'text', primary: true },
	{ id: 'start', name: 'Start', type: 'date' },
	{ id: 'end', name: 'End', type: 'date' },
]

/** Rows over four years around today: a third with a time, some running several days, a few undated. */
function rowsOf(n: number): MemoryRow[] {
	let seed = 7
	const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647
	const from = addDays(todayKey(), -730)
	return Array.from({ length: n }, (_, i) => {
		const r = rand()
		const day = addDays(from, Math.floor(rand() * 1460))
		const start = r < 0.05 ? null : r < 0.35 ? `${day}T${String(Math.floor(rand() * 24)).padStart(2, '0')}:${rand() < 0.5 ? '00' : '30'}` : day
		const end = start && rand() < 0.3 ? addDays(day, Math.floor(rand() * 5)) : null
		return { id: `r${i}`, values: { plan: `Plan ${i}`, start, end } }
	})
}

let cells = 0
class Counting extends MemorySource {
	cell(row: string, field: string) {
		cells++
		return super.cell(row, field)
	}
}

const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[xs.length >> 1]

for (const n of process.env.BENCH_N ? [Number(process.env.BENCH_N)] : [1_000, 100_000]) {
	describe.skipIf(!process.env.BENCH)(`calendar, ${n} rows`, () => {
		beforeAll(loadAll)
		afterAll(() => vi.restoreAllMocks())
		it('opens a month and moves three months', { timeout: 300_000 }, () => {
			const source = new Counting(FIELDS, rowsOf(n), process.env.BENCH_DEEP ? { raw: false } : {})
			const parse = vi.spyOn(Date, 'parse')
			const open: number[] = []
			const move: number[] = []
			let openCells = 0
			let openParses = 0
			let moveParses = 0
			const runs = 7
			for (let i = 0; i <= runs; i++) {
				const view = $state(makeView(FIELDS, { kind: 'calendar' }))
				view.calendar = { field: 'start', end: 'end' }
				const c0 = cells
				const p0 = parse.mock.calls.length
				let t = performance.now()
				render(ViewHost, { source, view })
				flushSync()
				const opened = performance.now() - t
				const c1 = cells
				const p1 = parse.mock.calls.length
				t = performance.now()
				for (let m = 0; m < 3; m++) {
					void fireEvent.click(screen.getByTestId('calendar-next'))
					flushSync()
				}
				const moved = performance.now() - t
				// The first run warms up.
				if (i) {
					open.push(opened)
					move.push(moved)
					openCells += c1 - c0
					openParses += p1 - p0
					moveParses += parse.mock.calls.length - p1
				}
				cleanup()
			}
			console.log(
				`${n} rows: open median ${median(open).toFixed(1)}ms  [${open.map((x) => x.toFixed(0)).join(' ')}]` +
					`, three months median ${median(move).toFixed(1)}ms  [${move.map((x) => x.toFixed(0)).join(' ')}]` +
					`\n   per open: cell reads ${(openCells / runs).toFixed(0)}, Date.parse calls ${(openParses / runs).toFixed(0)}; per three moves: Date.parse calls ${(moveParses / runs).toFixed(0)}`,
			)
		})

		it('takes the first and second arrow key, and opens the sidebar', { timeout: 600_000 }, async () => {
			const source = new MemorySource(FIELDS, rowsOf(n))
			const first: number[] = []
			const second: number[] = []
			const runs = 5
			for (let i = 0; i <= runs; i++) {
				const view = $state(makeView(FIELDS, { kind: 'calendar' }))
				view.calendar = { field: 'start', end: 'end' }
				render(ViewHost, { source, view })
				flushSync()
				// What an idle moment after the calendar draws would run.
				await new Promise((r) => setTimeout(r, 50))
				flushSync()
				const item = screen.getAllByTestId('calendar-item')[0]
				item.dispatchEvent(Object.assign(new Event('pointerdown', { bubbles: true }), { button: 0, metaKey: true }))
				flushSync()
				const press = () => {
					const t = performance.now()
					void fireEvent.keyDown(screen.getByTestId('calendar'), { key: 'ArrowRight' })
					flushSync()
					return performance.now() - t
				}
				const a = press()
				const b = press()
				if (i) {
					first.push(a)
					second.push(b)
				}
				cleanup()
			}
			// The sidebar draws every row (jsdom runs out of memory at 100,000), so it's timed up to 10,000.
			let side = NaN
			if (n <= 10_000) {
				const view = $state(makeView(FIELDS, { kind: 'calendar' }))
				view.calendar = { field: 'start', end: 'end' }
				render(ViewHost, { source, view })
				flushSync()
				await new Promise((r) => setTimeout(r, 50))
				const t = performance.now()
				void fireEvent.click(screen.getByTestId('calendar-sidebar-toggle'))
				flushSync()
				side = performance.now() - t
				cleanup()
			}
			console.log(
				`${n} rows: first arrow key median ${median(first).toFixed(1)}ms  [${first.map((x) => x.toFixed(0)).join(' ')}]` +
					`, second ${median(second).toFixed(1)}ms  [${second.map((x) => x.toFixed(0)).join(' ')}]` +
					`, sidebar open (once) ${side.toFixed(0)}ms`,
			)
		})
	})
}
