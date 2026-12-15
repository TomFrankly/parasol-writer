// Every layout over a query source that groups and calculates (supports.group, a device copy over
// core/sql): a board's columns come with their counts and first cards, Load more asks for more of
// one column, a folded group asks for none, a grouped table and a gallery show, a calendar asks only
// for the days it shows, calculations come from the source, and a card edited here (its change not
// yet arranged again) shows in the column its value puts it in.
import '@testing-library/jest-dom/vitest'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/svelte'
import { flushSync } from 'svelte'
import ViewHost from './ViewHost.svelte'
import { MemorySource } from './sources/memory.svelte'
import { QuerySource, type QueryTransport } from './sources/query.svelte'
import { ViewModel } from './view-model.svelte'
import { answerFromSource, makeView, type Field, type QueryRequest, type ViewKind } from './core'
import { loadAll } from './load-all'

beforeAll(loadAll)
afterEach(cleanup)
vi.setConfig({ testTimeout: 20_000 })

const STATUS = [
	{ id: 'todo', label: 'To do' },
	{ id: 'doing', label: 'Doing' },
	{ id: 'done', label: 'Done' },
]
const FIELDS: Field[] = [
	{ id: 'name', name: 'Name', type: 'text', primary: true },
	{ id: 'n', name: 'N', type: 'number' },
	{ id: 'status', name: 'Status', type: 'choice', options: STATUS },
	{ id: 'due', name: 'Due', type: 'date' },
]
const COUNT = 600
const data = () =>
	new MemorySource(
		structuredClone(FIELDS),
		Array.from({ length: COUNT }, (_, i) => ({ id: `r${i}`, values: { name: `Item ${i}`, n: i % 10, status: STATUS[i % 3].id, due: `2026-${String((i % 12) + 1).padStart(2, '0')}-${String((i % 28) + 1).padStart(2, '0')}` } })),
		{ raw: true },
	)
const settle = async () => {
	for (let i = 0; i < 10; i++) await Promise.resolve()
	flushSync()
}

function source() {
	const mem = data()
	const asked: QueryRequest[] = []
	const t: QueryTransport = {
		query: async (req) => (asked.push(req), answerFromSource(mem, req)),
		records: async (req) => ({ rows: req.ids.map((id) => ({ id, values: Object.fromEntries(mem.fields.map((f) => [f.id, mem.cell(id, f.id).value])) })), labels: {} }),
		write: async () => ({ rows: [], labels: {} }),
	}
	const s = new QuerySource('x', structuredClone(FIELDS), t, { supports: { group: true } })
	return { s, asked, mem }
}

function show(kind: ViewKind, group?: string) {
	const { s, asked, mem } = source()
	const view = $state(makeView(s.fields, { kind }))
	if (group) view.group = { field: group, collapsed: [] }
	render(ViewHost, { source: s, view })
	return { s, asked, view, mem }
}

describe('a source that arranges', () => {
	it('offers every layout and grouping', () => {
		const { s } = source()
		const vm = new ViewModel(s, makeView(s.fields))
		for (const k of ['table', 'list', 'gallery', 'board', 'calendar', 'graph'] as const) expect(vm.canShowAs(k)).toBe(true)
		expect(vm.canGroup).toBe(true)
		expect(vm.canCalculate).toBe(true)
	})

	it('a board: each column with its count and first 25 cards, Load more asks for 25 more of one', async () => {
		const { s, asked } = show('board', 'status')
		await settle()
		await settle()
		await vi.waitFor(() => expect(screen.getAllByTestId('load-more')).toHaveLength(3))
		const req = asked.at(-1)!
		expect(req.perGroup).toEqual({ limit: 25 })
		expect(s.arranged?.groups?.map((g) => [g.key, g.count])).toEqual([['todo', 200], ['doing', 200], ['done', 200]])
		expect(Object.values(s.arranged!.rows).map((r) => r.length)).toEqual([25, 25, 25])
		await fireEvent.click(screen.getAllByTestId('load-more')[1])
		await settle()
		await settle()
		expect(asked.at(-1)!.perGroup).toEqual({ limit: 25, limits: { doing: 50 } })
		expect(s.arranged!.rows.doing).toHaveLength(50)
		expect(s.arranged!.rows.todo).toHaveLength(25)
	})

	it('a folded group asks for no rows, and keeps its count', async () => {
		const { s, asked, view } = show('table', 'status')
		await settle()
		await settle()
		view.group = { field: 'status', collapsed: ['done'] }
		await settle()
		await settle()
		expect(asked.at(-1)!.perGroup?.skip).toEqual(['done'])
		expect(s.arranged!.rows.done).toBeUndefined()
		expect(s.arranged!.groups!.find((g) => g.key === 'done')!.count).toBe(200)
		// The table draws the groups' heads and their first rows, not every row.
		await vi.waitFor(() => expect(screen.getByTestId('table').querySelectorAll('[data-row-id]').length).toBe(100))
	})

	it("a table's calculations come from the source, flat or grouped", async () => {
		const { s } = source()
		const view = $state(makeView(s.fields, { summaries: { n: 'sum', status: 'unique' } }))
		const vm = new ViewModel(s, view)
		const cleanupRoot = $effect.root(() => {
			$effect(() => void vm.result)
		})
		flushSync()
		expect(vm.summaryOf(s.fields[1], 'sum')).toBe('')
		await settle()
		await settle()
		expect(vm.summaryOf(s.fields[1], 'sum')).toBe((Array.from({ length: COUNT }, (_, i) => i % 10).reduce((a, b) => a + b, 0)).toLocaleString())
		vm.view.group = { field: 'status', collapsed: [] }
		flushSync()
		await settle()
		await settle()
		expect(vm.arranges).toBe(true)
		expect(vm.summaryOf(s.fields[2], 'unique')).toBe('3')
		cleanupRoot()
	})

	it('a gallery holds its first cards with Load more', async () => {
		const { s } = show('gallery')
		await settle()
		await settle()
		expect(s.arranged!.rows['']).toHaveLength(50)
		await vi.waitFor(() => expect(screen.getByTestId('load-more')).toBeInTheDocument())
		await fireEvent.click(screen.getByTestId('load-more'))
		await settle()
		await settle()
		expect(s.arranged!.rows['']).toHaveLength(100)
	})

	it('a calendar asks only for the days it shows (and the undated rows)', async () => {
		const { asked } = show('calendar')
		await settle()
		await settle()
		await vi.waitFor(() => expect(asked.some((r) => JSON.stringify(r.query.filters).includes('cal-start'))).toBe(true))
		const req = asked.filter((r) => JSON.stringify(r.query.filters).includes('cal-start')).at(-1)!
		expect(req.query.sorts[0]).toEqual({ field: 'due', dir: 'asc' })
		// Up to 20,000 rows, in windows of 5,000 (a window's most).
		expect(req.windows?.map((w) => [w.offset, w.limit])).toEqual([
			[0, 5000],
			[5000, 5000],
			[10000, 5000],
			[15000, 5000],
		])
		const got = answerFromSource(data(), req).windows[0].rows
		// Only this month's rows (give or take the weeks either side).
		expect(got.length).toBeGreaterThan(0)
		expect(got.length).toBeLessThan(COUNT / 4)
	})

	it('a card edited here shows in the column its value puts it in, before the source arranges again', async () => {
		const { s } = source()
		const vm = new ViewModel(s, makeView(s.fields, { kind: 'board' }))
		vm.view.group = { field: 'status', collapsed: [] }
		const stop = $effect.root(() => {
			$effect(() => void vm.result)
		})
		flushSync()
		await settle()
		await settle()
		const first = vm.result.groups!.find((g) => g.key === 'todo')!.rows[0]
		// The value as the row cache holds it, as an edit waiting to sync shows it (an overlay), without the source asking again.
		s.applyChanges([])
		;(s as unknown as { write(e: unknown[]): void }).write([{ row: first, field: 'status', value: 'done' }])
		flushSync()
		const g = vm.result.groups!
		expect(g.find((x) => x.key === 'todo')!.rows).not.toContain(first)
		expect(g.find((x) => x.key === 'done')!.rows[0]).toBe(first)
		expect(g.find((x) => x.key === 'done')!.total).toBe(201)
		stop()
	})
})

describe('a board drawn over it', () => {
	it('shows the counts in the column heads', async () => {
		show('board', 'status')
		await settle()
		await settle()
		await vi.waitFor(() => expect(screen.getAllByTestId('load-more')).toHaveLength(3))
		const board = screen.getByTestId('board')
		expect(within(board).getAllByText(/^200\b/).length).toBeGreaterThanOrEqual(3)
	})
})
