// A source filled in parts (DataSource `loading`, MemorySource `put` at the end): each part is
// added to what's kept for the rows before (ids, each id's place, each column and its distinct
// values) rather than all of it made again, and every answer is the one the same rows loaded at
// once would give. A view draws a stand-in for each row still to come.
import { describe, expect, it, vi } from 'vitest'
import { flushSync } from 'svelte'
import { MemorySource } from './sources/memory.svelte'
import { ViewModel } from './view-model.svelte'
import { FIELDS, makeRows } from './bench/fixture'
import { addFilter, groupBy, makeView, sortBy, type ViewConfig } from './core/view'
import { runQuery, placeOf } from './core/query'
import { dictOf, grown, grownFrom, positionsOf } from './core/columns'
import { isPendingRow, pendingRowId } from './core/paged'
import { isFilling, rowsToCome } from './core/model'
import { TYPES } from './core/types'
import { grown as grownEntry, isGrown, type DataSource, type Value } from './core'
import { dictGrewFrom } from './core/columns'
import type { MemoryRow } from './sources/memory.svelte'

const ROWS = makeRows(1200)
const PART = 250
const field = (id: string) => FIELDS.find((f) => f.id === id)!

const views: [string, () => ViewConfig][] = [
	['no arrangement', () => makeView(FIELDS)],
	['sorted by a date', () => {
		const v = makeView(FIELDS)
		sortBy(v, 'seen', 'desc')
		return v
	}],
	['sorted by a multi-choice, then a number', () => {
		const v = makeView(FIELDS)
		sortBy(v, 'type', 'asc')
		sortBy(v, 's0', 'desc', true)
		return v
	}],
	['filtered', () => {
		const v = makeView(FIELDS)
		addFilter(v, field('caught')).value = true
		return v
	}],
	['sorted by a text with a value per row', () => {
		const v = makeView(FIELDS)
		sortBy(v, 'name', 'asc')
		return v
	}],
	['searched', () => makeView(FIELDS, { search: 'mon 11' })],
	['searched and sorted by a text', () => {
		const v = makeView(FIELDS, { search: 'mon 1' })
		sortBy(v, 'name', 'desc')
		return v
	}],
	['grouped', () => {
		const v = makeView(FIELDS)
		groupBy(v, field('gen'))
		return v
	}],
]

describe('rows in parts', () => {
	for (const [what, make] of views)
		it(`answers as the same rows loaded at once would: ${what}`, () => {
			const parts = new MemorySource(FIELDS)
			parts.loading = true
			parts.total = ROWS.length
			const view = make()
			for (let n = PART; n <= ROWS.length; n += PART) {
				parts.put(ROWS.slice(n - PART, n))
				const got = runQuery(parts, view)
				const want = runQuery(new MemorySource(FIELDS, ROWS.slice(0, n)), view)
				expect(got.rows, `${n} rows`).toEqual(want.rows)
				expect(got.groups?.map((g) => [g.key, g.rows]), `${n} rows`).toEqual(want.groups?.map((g) => [g.key, g.rows]))
				expect(parts.column('seen')).toEqual(ROWS.slice(0, n).map((r) => r.values.seen))
			}
		})

	it('sorts a number property holding text, and a date property holding other text, as the same rows loaded at once', () => {
		// Text where a number or a date goes (an import's "n/a"): it sorts after the numbers and dates, by its text.
		const odd = ['n/a', 7, 'twelve', 3, null, '?', 7, 'n/a', 1.5, -2, 'zero', '']
		const days = ['2026-03-01', 'soon', '2025-12-31', 'never', null, '2026-03-01', 'TBD', '2024-02-29']
		const rows: MemoryRow[] = Array.from({ length: 96 }, (_, i) => ({ id: `m${i}`, values: { ...ROWS[i].values, s0: odd[(i * 5) % odd.length] as Value, seen: days[(i * 3) % days.length] as Value } }))
		for (const [by, dir] of [['s0', 'asc'], ['s0', 'desc'], ['seen', 'asc'], ['seen', 'desc']] as const) {
			const view = makeView(FIELDS)
			sortBy(view, by, dir)
			const parts = new MemorySource(FIELDS)
			parts.loading = true
			for (let n = 8; n <= rows.length; n += 8) {
				parts.put(rows.slice(n - 8, n))
				runQuery(parts, view)
			}
			const once = runQuery(new MemorySource(FIELDS, rows), view).rows
			expect(runQuery(parts, view).rows, `${by} ${dir}`).toEqual(once)
			// Numbers (dates) in order, then the text, then the empty values.
			const values = once.map((id) => rows.find((r) => r.id === id)!.values[by])
			const kinds = values.map((v) => (v === null || v === '' ? 2 : typeof v === 'number' || /^\d{4}-/.test(String(v)) ? 0 : 1))
			if (dir === 'asc') expect(kinds).toEqual([...kinds].sort())
		}
	})

	it('sorts and searches only the new values of a part, not every value again', () => {
		const rows = makeRows(4000)
		const s = new MemorySource(FIELDS)
		s.loading = true
		const view = makeView(FIELDS, { search: 'mon' })
		sortBy(view, 'name', 'asc')
		s.put(rows.slice(0, 3800))
		runQuery(s, view)
		const compare = vi.spyOn(TYPES.text, 'compare')
		const lower = vi.spyOn(String.prototype, 'toLowerCase')
		s.put(rows.slice(3800))
		const got = runQuery(s, view)
		// 200 new names: sorted (about 200 × 8 compares) and placed among 3,800 (about 200 × 12), not 4,000 × 12 again.
		expect(compare.mock.calls.length).toBeLessThan(200 * 25)
		// Each new value of each field lowercased once at most, none of the old ones again.
		expect(lower.mock.calls.length).toBeLessThanOrEqual(200 * FIELDS.length)
		compare.mockRestore()
		lower.mockRestore()
		expect(got.rows).toEqual(runQuery(new MemorySource(FIELDS, rows), view).rows)
	})

	it("adds each part to the rows' ids, and the source's index of them, rather than making them again", () => {
		const s = new MemorySource(FIELDS)
		s.loading = true
		s.put(ROWS.slice(0, PART))
		const before = s.rows
		const at = positionsOf(before)
		s.put(ROWS.slice(PART, 2 * PART))
		expect(grownFrom(s.rows)).toBe(before)
		expect(positionsOf(s.rows)).toBe(at)
		expect(at.get(`p${PART + 1}`)).toBe(PART)
		expect(s.cell(`p${PART + 1}`, 'no').value).toBe(PART + 1)
	})

	it("adds a grown column's new values to its distinct values, keeping each one's slot", () => {
		const a = ['x', 'y', 'x']
		const da = dictOf(a)
		const b = grown(a, [...a, 'z', 'y'])
		const db = dictOf(b)
		expect(db.distinct.slice(0, da.distinct.length)).toEqual(da.distinct)
		expect([...db.slot].map((s) => db.distinct[s])).toEqual(b)
	})

	it('finds a sorted row by id as indexOf would', () => {
		const s = new MemorySource(FIELDS, ROWS.slice(0, 300))
		const v = makeView(FIELDS)
		sortBy(v, 'seen', 'asc')
		const rows = runQuery(s, v).rows
		const place = placeOf(rows)
		for (const id of ['p1', 'p150', 'p300', 'nope']) expect(place(id)).toBe(rows.indexOf(id))
	})

	it('places a grouped table or list by its groups while the rows fill, and keeps doing so once they are in', () => {
		for (const kind of ['table', 'list'] as const) {
			const s = new MemorySource(FIELDS)
			s.loading = true
			s.total = ROWS.length
			s.put(ROWS.slice(0, 600))
			const v = makeView(FIELDS, { kind })
			groupBy(v, field('gen'))
			const vm = new ViewModel(s, v)
			expect(vm.fills, kind).toBe(true)
			expect(vm.positional).toBe(true)
			// Which group a row still to come falls in isn't known: no stand-ins.
			expect(vm.toCome).toBe(0)
			expect(vm.order.length).toBe(600)
			// Grouped by a choice, each row shows once: the view's rows are the groups' rows as they are, not looked through again.
			expect(vm.rows).toBe(vm.result.rows)
			s.put(ROWS.slice(600))
			s.loading = false
			expect(vm.fills).toBe(true)
			expect(vm.order.length).toBe(ROWS.length)
			expect(vm.rows).toEqual(vm.result.groups!.flatMap((g) => g.rows))
		}
	})

	it('copies only the groups a part adds rows to, and leaves the groups before as they were', () => {
		const s = new MemorySource(FIELDS)
		s.loading = true
		const v = makeView(FIELDS)
		groupBy(v, field('gen'))
		// Rows 0 to 239 are Gen 1, 240 to 479 Gen 2: the second part adds to Gen 2 only.
		s.put(ROWS.slice(0, 300))
		const before = runQuery(s, v)
		const kept = before.groups!.map((g) => ({ key: g.key, rows: g.rows, copy: [...g.rows] }))
		expect(kept.find((g) => g.key === 'g1')!.rows).toHaveLength(240)
		s.put(ROWS.slice(300, 400))
		const after = runQuery(s, v)
		for (const { key, rows, copy } of kept) {
			// What the view showed before is as it was: a part never adds to a group's rows in place.
			expect(rows, key).toEqual(copy)
			const now = after.groups!.find((g) => g.key === key)!.rows
			if (key === 'g2') {
				expect(now).not.toBe(rows)
				expect(now).toEqual([...copy, ...ROWS.slice(300, 400).map((r) => r.id)])
			} else if (rows.length) expect(now, key).toBe(rows)
		}
	})

	it('counts a row in two groups once, grouped by a multi-choice, as the rows fill', () => {
		const s = new MemorySource(FIELDS)
		s.loading = true
		s.put(ROWS.slice(0, 600))
		const v = makeView(FIELDS, { kind: 'table' })
		groupBy(v, field('type'))
		const vm = new ViewModel(s, v)
		expect(vm.positional).toBe(true)
		expect(vm.result.rows.length).toBeGreaterThan(600)
		expect(vm.rows).toHaveLength(600)
		expect(new Set(vm.rows).size).toBe(600)
		expect(vm.summaryOf(field('name'), 'count')).toBe('600')
	})

	it('draws a stand-in for each row to come, counted in the order', () => {
		const s = new MemorySource(FIELDS)
		s.loading = true
		s.total = 1000
		s.put(ROWS.slice(0, 100))
		expect(isFilling(s)).toBe(true)
		expect(rowsToCome(s)).toBe(900)
		const vm = new ViewModel(s, makeView(FIELDS))
		expect(vm.filling).toBe(true)
		expect(vm.positional).toBe(true)
		expect(vm.order.length).toBe(1000)
		expect(vm.order.at(99)).toBe('p100')
		expect(vm.order.at(100)).toBe(pendingRowId(100))
		expect(vm.isPending(vm.order.at(500))).toBe(true)
		expect(vm.order.indexOf(pendingRowId(500))).toBe(500)
		s.put(ROWS.slice(100, 1000))
		s.loading = false
		flushSync()
		expect(vm.filling).toBe(false)
		expect(vm.order.length).toBe(1000)
		expect(isPendingRow(vm.order.at(999))).toBe(false)
	})

	for (const [what, narrow] of [
		['a filter', (v: ViewConfig) => (addFilter(v, field('caught')).value = true)],
		// Every row so far has a name: the count would drop with the first row a part brings without one.
		['a filter every row so far passes', (v: ViewConfig) => (addFilter(v, field('name')).op = 'filled')],
		['a search', (v: ViewConfig) => (v.search = 'mon')],
	] as const)
		it(`draws no stand-ins under ${what}, which can't say how many of the rows to come it lets in`, () => {
			const s = new MemorySource(FIELDS)
			s.loading = true
			s.total = 1000
			s.put(ROWS.slice(0, 100))
			const v = makeView(FIELDS)
			narrow(v)
			const vm = new ViewModel(s, v)
			expect(vm.order.length).toBe(vm.rows.length)
			expect(vm.filling).toBe(true)
		})

	it('selects the rows in so far on select all while rows fill, and the count says as many', () => {
		const s = new MemorySource(FIELDS)
		s.loading = true
		s.total = 1000
		s.put(ROWS.slice(0, 100))
		const vm = new ViewModel(s, makeView(FIELDS))
		vm.sel.selectAllRows()
		expect(vm.sel.count).toBe(100)
		expect(vm.sel.rows.length).toBe(100)
		expect(vm.sel.isRow(pendingRowId(500))).toBe(false)
		s.put(ROWS.slice(100, 200))
		flushSync()
		expect(vm.sel.isRow('p150')).toBe(false)
		expect(vm.sel.count).toBe(100)
	})

	for (const open of ['while the rows came', 'after they came'])
		it(`leaves rows added after select all unselected, with the view open ${open}`, () => {
			const s = new MemorySource(FIELDS)
			s.loading = true
			s.total = 400
			let vm = open === 'while the rows came' ? new ViewModel(s, makeView(FIELDS)) : null
			for (let n = 100; n <= 400; n += 100) {
				s.put(ROWS.slice(n - 100, n))
				flushSync()
				// What a drawn view reads as each part comes.
				expect(vm?.order.length ?? 400).toBe(400)
			}
			s.loading = false
			s.total = null
			flushSync()
			vm ??= new ViewModel(s, makeView(FIELDS))
			vm.sel.selectAllRows()
			expect(vm.sel.count).toBe(400)
			// A row from outside after the load: sync, another tab, someone else.
			s.put(ROWS[400])
			flushSync()
			expect(vm.sel.isRow(ROWS[400].id)).toBe(false)
			expect(vm.sel.count).toBe(400)
			expect(vm.sel.rows).not.toContain(ROWS[400].id)
		})

	it('keeps the undo history as parts come, and an undo leaves the rows that came since', () => {
		for (const raw of [true, false]) {
			const s = new MemorySource(FIELDS, [], { raw })
			s.loading = true
			s.put(ROWS.slice(0, 100))
			s.write([{ row: 'p1', field: 'name', value: 'Changed' }])
			s.put(ROWS.slice(100, 200))
			expect(s.canUndo, `raw ${raw}`).toBe(true)
			s.undo()
			expect(s.cell('p1', 'name').value).toBe(ROWS[0].values.name)
			expect(s.rows.length).toBe(200)
			expect(s.cell('p150', 'no').value).toBe(ROWS[149].values.no)
			s.redo()
			expect(s.cell('p1', 'name').value).toBe('Changed')
			expect(s.rows.length).toBe(200)
			// A part that changes a row's values clears it: the step would put the old values back.
			s.put({ ...ROWS[1], values: { ...ROWS[1].values, name: 'From outside' } })
			expect(s.canUndo).toBe(false)
		}
	})

	it('lets any source fill in parts at the cost of each part, with grown from @parasolui/views/core', () => {
		/** A source of its own (not MemorySource): rows and columns, a new array per part made with `grown`. */
		class PartsSource implements DataSource {
			fields = FIELDS
			rows: string[] = []
			can = { edit: false }
			loading = true
			total: number | null = ROWS.length
			#cols = new Map<string, readonly Value[]>()
			#byId = new Map<string, MemoryRow>()
			put(part: MemoryRow[]) {
				this.rows = grownEntry(this.rows, [...this.rows, ...part.map((r) => r.id)]) as string[]
				for (const f of this.fields) {
					const was = this.#cols.get(f.id) ?? []
					this.#cols.set(f.id, grownEntry(was, [...was, ...part.map((r) => r.values[f.id] ?? null)]))
				}
				for (const r of part) this.#byId.set(r.id, r)
			}
			column(field: string) {
				return this.#cols.get(field) ?? []
			}
			cell(row: string, field: string) {
				return { value: this.#byId.get(row)?.values[field] ?? null, origin: 'typed' as const }
			}
			write() {}
			writeText() {}
		}
		const s = new PartsSource()
		const view = makeView(FIELDS, { search: 'mon' })
		sortBy(view, 'name', 'asc')
		s.put(ROWS.slice(0, 1000))
		runQuery(s, view)
		const at = positionsOf(s.rows)
		const name = dictOf(s.column('name'))
		const compare = vi.spyOn(TYPES.text, 'compare')
		s.put(ROWS.slice(1000))
		const got = runQuery(s, view)
		// What was kept for the rows before is added to, not made again: each id's place, the distinct values, the ranks.
		expect(isGrown(s.rows)).toBe(true)
		expect(positionsOf(s.rows)).toBe(at)
		expect(dictGrewFrom(dictOf(s.column('name')))).toBe(name)
		expect(compare.mock.calls.length).toBeLessThan(200 * 25)
		compare.mockRestore()
		expect(got.rows).toEqual(runQuery(new MemorySource(FIELDS, ROWS), view).rows)
		// And the view draws stand-ins for the rest, as over a MemorySource.
		s.total = ROWS.length + 300
		const vm = new ViewModel(s, makeView(FIELDS))
		expect(vm.order.length).toBe(ROWS.length + 300)
	})
})
