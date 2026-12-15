// A view's sort ranks each rule's distinct values once (sortRows), rather than calling the type's
// compare for every pair of rows: the same order as comparing row by row, at a fraction of the cost
// (a multi-choice sort of 10,000 rows went from 1.5s to about 0.1s in the pipeline bench).
import { describe, expect, it } from 'vitest'
import { MemorySource } from '../sources/memory.svelte'
import { FIELDS, makeRows } from '../bench/fixture'
import { rowComparator, runQuery, sortRows } from './query'
import { isEmpty, typeOf } from './types'
import { groupBy, makeView, type SortRule } from './view'
import type { DataSource } from './model'

/** The order a view's sort gave before ranking: the type's compare for every pair, empty values last, then the source's order. */
function pairwise(source: DataSource, rows: string[], rules: SortRule[]): string[] {
	const at = new Map(source.rows.map((r, i) => [r, i]))
	const sorts = rules.flatMap((s) => {
		const f = source.fields.find((x) => x.id === s.field)
		return f ? [{ f, dir: s.dir === 'asc' ? 1 : -1 }] : []
	})
	return [...rows].sort((a, b) => {
		for (const { f, dir } of sorts) {
			const va = source.cell(a, f.id).value
			const vb = source.cell(b, f.id).value
			if (isEmpty(va) !== isEmpty(vb)) return isEmpty(va) ? 1 : -1
			const c = typeOf(f, source.kinds).compare(va, vb, f)
			if (c) return c * dir
		}
		return at.get(a)! - at.get(b)!
	})
}

function source(n = 400) {
	const rows = makeRows(n)
	// Some empty values in every column, and a few names that tie.
	rows.forEach((r, i) => {
		if (i % 7 === 0) r.values.type = []
		if (i % 11 === 0) r.values.seen = null
		if (i % 13 === 0) r.values.s1 = null
		if (i % 17 === 0) r.values.gen = null
		if (i % 5 === 0) r.values.name = `Mon ${i % 3}`
	})
	return new MemorySource(structuredClone(FIELDS), rows)
}

const CASES: SortRule[][] = [
	[{ field: 'name', dir: 'asc' }],
	[{ field: 'name', dir: 'desc' }],
	[{ field: 's1', dir: 'asc' }],
	[{ field: 's1', dir: 'desc' }],
	[{ field: 'type', dir: 'asc' }],
	[{ field: 'type', dir: 'desc' }],
	[{ field: 'seen', dir: 'desc' }],
	[{ field: 'gen', dir: 'asc' }],
	[{ field: 'caught', dir: 'asc' }],
	[
		{ field: 'gen', dir: 'desc' },
		{ field: 'type', dir: 'asc' },
		{ field: 's2', dir: 'desc' },
	],
	[
		{ field: 'caught', dir: 'desc' },
		{ field: 'name', dir: 'asc' },
	],
	[{ field: 'gone', dir: 'asc' }],
]

describe('sortRows', () => {
	for (const rules of CASES) {
		const name = rules.map((r) => `${r.field} ${r.dir}`).join(', ')
		it(`gives the order pairwise comparison gave: ${name}`, () => {
			const s = source()
			expect(sortRows(s, s.rows, rules)).toEqual(pairwise(s, s.rows, rules))
			// Over some of the rows (a filter's), as runQuery hands it.
			const some = s.rows.filter((_, i) => i % 3 !== 1)
			expect(sortRows(s, some, rules)).toEqual(pairwise(s, some, rules))
		})
	}

	it('orders a view, and its groups, as before', () => {
		const s = source()
		const view = makeView(s.fields, { sorts: [{ field: 'type', dir: 'desc' }] })
		expect(runQuery(s, view).rows).toEqual(pairwise(s, s.rows, view.sorts))
		groupBy(view, s.fields.find((f) => f.id === 'gen')!)
		const groups = runQuery(s, view).groups!
		for (const g of groups) expect(g.rows).toEqual(pairwise(s, g.rows, view.sorts))
	})

	it('rowComparator compares as the view sorts, a row the source lacks last', () => {
		const s = source(120)
		const rules: SortRule[] = [{ field: 'seen', dir: 'asc' }]
		const cmp = rowComparator(s, rules)
		expect([...s.rows].sort(cmp)).toEqual(pairwise(s, s.rows, rules))
		expect(['nope', s.rows[0]].sort(cmp)).toEqual([s.rows[0], 'nope'])
	})

	// Through runQuery, which ranks each column's values once and keeps the ranks with it.
	it('orders a search\'s few rows of a column of many values as it orders them all', () => {
		const s = source()
		const sorts: SortRule[] = [{ field: 'seen', dir: 'desc' }, { field: 'no', dir: 'asc' }]
		const few = (q: string) => runQuery(s, makeView(s.fields, { search: q, sorts })).rows
		const matched = (q: string) => s.rows.filter((r) => String(s.cell(r, 'name').value).toLowerCase().includes(q))
		expect(few('mon 33')).toEqual(pairwise(s, matched('mon 33'), sorts))
		expect(matched('mon 33').length * 4).toBeLessThan(new Set(s.rows.map((r) => s.cell(r, 'seen').value)).size)
		// Ranking only the few's values first leaves the whole column's order right, and the other way round.
		expect(runQuery(s, makeView(s.fields, { sorts })).rows).toEqual(pairwise(s, s.rows, sorts))
		expect(few('mon 22')).toEqual(pairwise(s, matched('mon 22'), sorts))
	})

	it("orders by a field's new settings once they change", () => {
		const s = source()
		const sorts: SortRule[] = [{ field: 'gen', dir: 'asc' }]
		expect(runQuery(s, makeView(s.fields, { sorts })).rows).toEqual(pairwise(s, s.rows, sorts))
		const gen = s.fields.find((f) => f.id === 'gen')!
		gen.options = [...gen.options!].reverse()
		expect(runQuery(s, makeView(s.fields, { sorts })).rows).toEqual(pairwise(s, s.rows, sorts))
	})

	it('reads each value once', () => {
		const s = source(300)
		let reads = 0
		const counted = new Proxy(s, { get: (t, p) => (p === 'cell' ? (r: string, f: string) => (reads++, t.cell(r, f)) : Reflect.get(t, p, t)) })
		sortRows(counted, s.rows, [
			{ field: 'type', dir: 'asc' },
			{ field: 'seen', dir: 'asc' },
		])
		expect(reads).toBe(600)
	})
})
