// The query reads each field as a column (DataSource.column, core/columns) and works on rows'
// places: its results must be what the plain way gives (each row's cell, a comparator sort), on
// random data, before and after writes, added, removed and moved rows, undo, in deep and raw sources.
import { describe, expect, it } from 'vitest'
import { flushSync } from 'svelte'
import { MemorySource, type MemoryRow } from '../sources/memory.svelte'
import { FIELDS } from '../bench/fixture'
import { runQuery } from './query'
import { formatValue, isEmpty, typeOf } from './types'
import { makeView, groupBy, type SortRule, type FilterRule } from './view'
import type { DataSource, Field } from './model'
import { columnOf, dictGrewFrom, dictOf, grown } from './columns'

let seed = 11
const rnd = (m: number) => ((seed = (seed * 16807) % 2147483647), seed % m)
const TYPES = ['grass', 'fire', 'water', 'bug', 'normal']
const NAMES = ['Ann', 'bob', 'Cy', 'dee', 'Éva', 'fred', '', 'Ann 2', 'ann 10']

function rows(n: number, from = 0): MemoryRow[] {
	return Array.from({ length: n }, (_, k) => {
		const i = from + k
		const values: MemoryRow['values'] = {
			name: `${NAMES[rnd(NAMES.length)]} ${rnd(3) ? i : ''}`.trim(),
			no: rnd(5) ? rnd(40) : null,
			type: TYPES.filter(() => rnd(3) === 0),
			gen: rnd(6) ? `g${1 + rnd(5)}` : null,
			s0: rnd(4) ? rnd(9) : null,
			seen: rnd(3) ? `2026-0${1 + rnd(9)}-1${rnd(9)}` : null,
			caught: rnd(2) === 0,
		}
		// Some rows leave a value out altogether (no key), as typed rows do.
		if (rnd(7) === 0) delete values.s0
		return { id: `r${i}`, values }
	})
}

const fields = () => structuredClone(FIELDS).filter((f) => ['name', 'no', 'type', 'gen', 's0', 'seen', 'caught'].includes(f.id))

/** The plain way: every row's cell, a stable comparator sort with empty values last. */
function reference(s: DataSource, sorts: SortRule[], filters: FilterRule[], search: string): string[] {
	const byId = new Map(s.fields.map((f) => [f.id, f]))
	let out = s.rows.filter((r) =>
		filters.every((x) => {
			const f = byId.get(x.field)!
			const op = typeOf(f).ops.find((o) => o.id === x.op)!
			return op.test(s.cell(r, f.id).value, x.value ?? null, f)
		}),
	)
	const q = search.trim().toLowerCase()
	if (q) out = out.filter((r) => s.fields.some((f) => formatValue(s.cell(r, f.id).value, f).toLowerCase().includes(q)))
	const at = new Map(s.rows.map((r, i) => [r, i]))
	return out.slice().sort((a, b) => {
		for (const rule of sorts) {
			const f = byId.get(rule.field)!
			const va = s.cell(a, f.id).value
			const vb = s.cell(b, f.id).value
			if (isEmpty(va) !== isEmpty(vb)) return isEmpty(va) ? 1 : -1
			const c = typeOf(f).compare(va, vb, f) * (rule.dir === 'asc' ? 1 : -1)
			if (c) return c
		}
		return at.get(a)! - at.get(b)!
	})
}

const SORTS: SortRule[][] = [
	[],
	[{ field: 'name', dir: 'asc' }],
	[{ field: 'no', dir: 'desc' }],
	[{ field: 'type', dir: 'asc' }, { field: 'no', dir: 'desc' }],
	[{ field: 'gen', dir: 'desc' }, { field: 'seen', dir: 'asc' }, { field: 'name', dir: 'desc' }],
	[{ field: 'caught', dir: 'asc' }, { field: 's0', dir: 'asc' }],
]
const FILTERS: FilterRule[][] = [
	[],
	[{ id: 'a', field: 'no', op: '>', value: 12 }],
	[{ id: 'b', field: 'type', op: 'is', value: 'fire' }],
	[{ id: 'c', field: 'gen', op: 'is', value: 'g2' }, { id: 'd', field: 'caught', op: 'checked' }],
	[{ id: 'e', field: 's0', op: 'empty' }],
]
const SEARCHES = ['', 'an', 'ann', '12', 'fire', 'zz']

function check(s: MemorySource, label: string) {
	for (const sorts of SORTS)
		for (const filters of FILTERS)
			for (const search of SEARCHES) {
				const view = makeView(s.fields, { sorts, filters, search })
				expect(runQuery(s, view).rows, `${label} ${JSON.stringify({ sorts, filters, search })}`).toEqual(reference(s, sorts, filters, search))
			}
}

/** The groups the plain way: each row (in the result's order) under each group its value falls in. */
function referenceGroups(s: DataSource, rowsInOrder: string[], f: Field) {
	const t = typeOf(f)
	const by = new Map<string, string[]>()
	for (const r of rowsInOrder) {
		const keys = t.groups(s.cell(r, f.id).value, f)
		for (const k of keys.length ? keys.map((x) => x.key) : ['__none']) by.set(k, [...(by.get(k) ?? []), r])
	}
	return by
}

for (const raw of [false, true]) {
	describe(`the query over columns (${raw ? 'raw' : 'deep'} rows)`, () => {
		it('gives what the plain way gives, through writes, adds, removes, moves and undo', { timeout: 60_000 }, () => {
			const s = new MemorySource(fields(), rows(120), { raw })
			check(s, 'start')
			s.write(Array.from({ length: 30 }, (_, k) => ({ row: `r${rnd(160)}`, field: ['name', 'no', 'type', 'gen', 's0'][k % 5], value: k % 5 === 2 ? ['bug'] : k % 5 === 0 ? `Zed ${k}` : k % 5 === 3 ? 'g4' : k })))
			check(s, 'after writes')
			s.writeText([{ row: 'r3', field: 'no', text: '' }])
			check(s, 'after a revert')
			const added = s.addRow?.(5)
			s.write([{ row: added!, field: 'name', value: 'ann new' }])
			check(s, 'after an add')
			s.removeRows(['r7', 'r8', 'r100'])
			check(s, 'after a remove')
			s.moveRows(['r20', 'r21'], 2)
			check(s, 'after a move')
			s.undo()
			s.undo()
			check(s, 'after undo')
			s.redo()
			check(s, 'after redo')
			s.load(rows(120, 500))
			check(s, 'after new data')
		})

		it('keeps each column as the cells say, and the same array until its field or the rows change', () => {
			const s = new MemorySource(fields(), rows(50), { raw })
			const same = () => {
				for (const f of s.fields) expect(s.column(f.id), f.id).toEqual(s.rows.map((r) => s.cell(r, f.id).value))
			}
			same()
			const name = s.column('name')
			const no = s.column('no')
			expect(s.column('name')).toBe(name)
			s.write([{ row: 'r4', field: 'no', value: 99 }])
			expect(s.column('name')).toBe(name)
			expect(s.column('no')).not.toBe(no)
			// The column read before still says what was there.
			expect(no[4]).not.toBe(99)
			same()
			s.removeRows(['r1'])
			same()
			s.undo()
			same()
		})

		it('groups as the plain way does', () => {
			const s = new MemorySource(fields(), rows(200), { raw })
			for (const fid of ['type', 'gen', 'no', 'caught', 'name']) {
				const view = makeView(s.fields, { sorts: [{ field: 'name', dir: 'asc' }] })
				groupBy(view, s.fields.find((f) => f.id === fid)!)
				if (!view.group) continue
				const r = runQuery(s, view)
				const want = referenceGroups(s, reference(s, view.sorts, [], ''), s.fields.find((f) => f.id === fid)!)
				for (const g of r.groups!) expect(g.rows, `${fid} ${g.key}`).toEqual(want.get(g.key) ?? [])
			}
		})

		it('wakes a derived reading the query only when a field it reads changes', () => {
			const s = new MemorySource(fields(), rows(40), { raw })
			const view = $state(makeView(s.fields, { sorts: [{ field: 'no', dir: 'asc' }] }))
			let runs = 0
			let last: string[] = []
			const stop = $effect.root(() => {
				$effect(() => {
					last = runQuery(s, view).rows
					runs++
				})
			})
			flushSync()
			expect(runs).toBe(1)
			s.write([{ row: 'r2', field: 'name', value: 'x' }])
			flushSync()
			expect(runs).toBe(1)
			s.write([{ row: 'r2', field: 'no', value: -1 }])
			flushSync()
			expect(runs).toBe(2)
			expect(last[0]).toBe('r2')
			stop()
		})
	})
}

describe('the query over a source without columns', () => {
	it('reads its cells and gives what the plain way gives', { timeout: 60_000 }, () => {
		const m = new MemorySource(fields(), rows(80))
		const plain = { get fields() { return m.fields }, get rows() { return m.rows }, can: m.can, cell: (r: string, f: string) => m.cell(r, f), write: () => {}, writeText: () => {} } as unknown as MemorySource
		check(plain, 'no columns')
	})
})

describe('dictOf', () => {
	it('gives equal values one slot, lists of ids by their ids', () => {
		const d = dictOf([1, null, 'a', 1, ['x', 'y'], ['x', 'y'], null, { src: 'p' }, { src: 'p' }])
		expect(d.distinct).toEqual([1, null, 'a', ['x', 'y'], { src: 'p' }])
		expect([...d.slot]).toEqual([0, 1, 2, 0, 3, 3, 1, 4, 4])
	})

	it('adds a grown column\'s new values to the dict it grew from, without copying its distinct values', () => {
		const before = ['a', 'b', 'a']
		const d0 = dictOf(before)
		const after = grown(before, [...before, 'c', 'b', 'd'])
		const d1 = dictOf(after)
		// A part costs its own values: the list is taken over, not copied per part.
		expect(d1.distinct).toBe(d0.distinct)
		expect(d1.distinct).toEqual(['a', 'b', 'c', 'd'])
		expect([...d1.slot]).toEqual([0, 1, 0, 2, 1, 3])
		// The dict it grew from still reads its own rows.
		expect([...d0.slot].map((s) => d0.distinct[s])).toEqual(before)
		expect(dictGrewFrom(d1)).toBe(d0)
	})

	it('reads a source without columns by its cells', () => {
		const m = new MemorySource(fields(), rows(10))
		const plain: DataSource = { fields: m.fields, rows: m.rows, can: m.can, cell: (r, f) => m.cell(r, f), write: () => {}, writeText: () => {} }
		expect(columnOf(plain, 'no')).toEqual(m.rows.map((r) => m.cell(r, 'no').value))
	})
})
