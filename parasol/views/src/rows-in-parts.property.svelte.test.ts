// Rows in parts, at random: parts of any size, at the end or in the middle, edits, rows changed and
// taken away from outside, undo, groups folded and opened, between the parts, under twenty
// arrangements (folded groups, empty ones hidden, grouped by a date's month and by a number, groups
// held in order by count and set in order by hand, rows in two groups, a load limit, a board's sub-groups, among them). After every
// step a view over the rows in parts answers as a fresh source over the same rows does: its rows,
// groups, the rows it shows, its count and sum; and where a row is in the view's rows, the rows
// shown, its group and a grouped table's items is what a look through them would say. The values are made to trip the
// incremental paths: names that tie under the collator (case, accents), empty values, text where a
// number or a date goes, rows in two groups.
import { afterEach, describe, expect, it } from 'vitest'
import { MemorySource, type MemoryRow } from './sources/memory.svelte'
import { ViewModel } from './view-model.svelte'
import { FIELDS } from './bench/fixture'
import { addFilter, groupBy, makeView, sortBy, type ViewConfig } from './core/view'
import { placeInGroup } from './core/group-places'
import { allRows, placeOf, runQuery, visibleRows } from './core/query'
import { eachRowOnce } from './core/once-rows'
import { GroupedOrder } from './parts/grouped-order'
import type { Value } from './core'

const field = (id: string) => FIELDS.find((f) => f.id === id)!
const TYPES = ['grass', 'fire', 'water', 'bug']

const VIEWS: [string, () => ViewConfig][] = [
	['no arrangement', () => makeView(FIELDS)],
	['sorted by a name', () => sortedBy('name', 'asc')],
	['sorted by a name, down', () => sortedBy('name', 'desc')],
	['sorted by a number holding text', () => sortedBy('s0', 'asc')],
	['sorted by a date holding text', () => sortedBy('seen', 'desc')],
	['sorted by a multi-choice, then a number', () => {
		const v = sortedBy('type', 'asc')
		sortBy(v, 's1', 'desc', true)
		return v
	}],
	['filtered', () => {
		const v = makeView(FIELDS)
		addFilter(v, field('caught')).value = true
		return v
	}],
	['searched', () => makeView(FIELDS, { search: 'mon 1' })],
	['grouped by a choice', () => grouped('gen')],
	['grouped by a multi-choice', () => grouped('type')],
	['grouped and sorted by a name', () => {
		const v = grouped('gen')
		sortBy(v, 'name', 'asc')
		return v
	}],
	['filtered, grouped and sorted by a number', () => {
		const v = grouped('type')
		addFilter(v, field('caught')).value = true
		sortBy(v, 's0', 'desc')
		return v
	}],
	['grouped by a choice, two groups folded, empty ones hidden', () => {
		const v = grouped('gen')
		v.group!.collapsed = ['g2', 'g4']
		v.group!.hideEmpty = true
		return v
	}],
	['grouped by a multi-choice, a group folded', () => {
		const v = grouped('type')
		v.group!.collapsed = ['fire']
		return v
	}],
	["grouped by a date's month", () => grouped('seen')],
	['grouped by a number, a group folded, empty ones hidden, sorted by a name', () => {
		const v = grouped('s1')
		v.group!.collapsed = ['3']
		v.group!.hideEmpty = true
		sortBy(v, 'name', 'asc')
		return v
	}],
	// Group orders: held still while rows change (by count), set by hand, and a row in two groups.
	['grouped by a multi-choice, held in order by count', () => {
		const v = grouped('type')
		v.group!.order = { by: 'count', dir: 'desc' }
		return v
	}],
	['grouped by a choice, held in order by count, a group folded', () => {
		const v = grouped('gen')
		v.group!.order = { by: 'count', dir: 'asc' }
		v.group!.collapsed = ['g1']
		return v
	}],
	['grouped by a choice in a manual order', () => {
		const v = grouped('gen')
		v.group!.order = { by: 'manual', keys: ['g4', 'g1', 'g3'] }
		return v
	}],
	['grouped by a multi-choice in a manual order, sorted by a number', () => {
		const v = grouped('type')
		v.group!.order = { by: 'manual', keys: ['water', 'bug', 'grass'] }
		sortBy(v, 's1', 'asc')
		return v
	}],
	// A load limit: each group cut short, its count and sum still over every row.
	['grouped by a choice, 3 rows a group then Load more', () => ({ ...grouped('gen'), loadLimit: 3 })],
	['grouped by a multi-choice, 3 rows a group then Load more', () => ({ ...grouped('type'), loadLimit: 3 })],
	// A board's sub-groups: each column split by a second property, as each part comes.
	['a board grouped by a choice, sub-grouped by a multi-choice', () => subgrouped('gen', 'type')],
	['a board grouped by a multi-choice, sub-grouped by a choice, sorted by a number', () => {
		const v = subgrouped('type', 'gen')
		sortBy(v, 's1', 'asc')
		return v
	}],
]
function subgrouped(id: string, sub: string) {
	const v = grouped(id)
	v.kind = 'board'
	v.subgroup = { field: sub, collapsed: [] }
	return v
}
function sortedBy(id: string, dir: 'asc' | 'desc') {
	const v = makeView(FIELDS)
	sortBy(v, id, dir)
	return v
}
function grouped(id: string) {
	const v = makeView(FIELDS)
	groupBy(v, field(id))
	return v
}

/** A seeded run: the same steps every time for a seed. */
function run(seed: number, make: () => ViewConfig) {
	let s = seed * 7919 + 17
	const rnd = (m: number) => ((s = (s * 16807) % 2147483647), s % m)
	const pick = <T,>(a: readonly T[]): T => a[rnd(a.length)]
	let next = 0
	const names = ['Mon', 'mon', 'Mön', 'MON', 'Món']
	const value = (id: string): Value => {
		switch (id) {
			case 'name': return rnd(12) === 0 ? null : `${pick(names)} ${rnd(30)}`
			case 's0': return pick([null, '', 'n/a', 'twelve', rnd(50), rnd(50), rnd(50), -rnd(5), 1.5])
			case 's1': return rnd(6) === 0 ? null : rnd(20)
			case 'seen': return pick([null, 'soon', 'TBD', `2026-0${1 + rnd(9)}-1${rnd(9)}`, `2025-12-3${rnd(2)}`])
			case 'gen': return rnd(8) === 0 ? null : `g${1 + rnd(5)}`
			case 'type': return [pick(TYPES), ...(rnd(2) ? [pick(TYPES)] : [])].filter((t, j, a) => a.indexOf(t) === j)
			case 'caught': return rnd(2) === 0
			default: return null
		}
	}
	const row = (id: string): MemoryRow => ({ id, values: Object.fromEntries(['name', 's0', 's1', 'seen', 'gen', 'type', 'caught'].map((f) => [f, value(f)])) })

	// What the rows are now, in order: a fresh source over these is the answer.
	let model: MemoryRow[] = []
	const find = (id: string) => model.find((r) => r.id === id)!
	const parts = new MemorySource(FIELDS)
	parts.loading = true
	// As an app holds it: a group folded changes what the view shows.
	const view = $state(make())
	const vm = new ViewModel(parts, view)
	// Groups held still (an order by count) keep their order while rows change, where a fresh view sorts them anew.
	const held = !!view.group?.order && view.group.order.by === 'count'
	let steps = 0
	const check = (step: string) => {
		const v = vm.view
		const once = new MemorySource(FIELDS, structuredClone(model))
		const got = runQuery(parts, v)
		const want = runQuery(once, v)
		expect(got.rows, step).toEqual(want.rows)
		expect(got.groups?.map((g) => [g.key, g.collapsed, g.rows]), step).toEqual(want.groups?.map((g) => [g.key, g.collapsed, g.rows]))
		expect(visibleRows(got), step).toEqual(visibleRows(want))
		const cells = (q: typeof got) => q.subgroups?.map((x) => [x.key, x.rows, x.all, x.groups.map((g) => [g.key, g.rows])])
		expect(cells(got), step).toEqual(cells(want))
		const fresh = new ViewModel(once, v)
		const r = vm.result
		if (held) {
			// The same groups with the same rows, in the order the view holds.
			const byKey = (gs: typeof r.groups) => Object.fromEntries((gs ?? []).map((g) => [g.key, g.rows]))
			expect(byKey(r.groups), step).toEqual(byKey(fresh.result.groups))
		} else expect(vm.rows, step).toEqual(fresh.rows)
		// The rows shown, each once where it first shows, worked out by brute force from the groups shown.
		// A board's sub-groups are walked one after the other, each column by column.
		const columns = r.subgroups ? r.subgroups.flatMap((x) => (x.collapsed ? [] : x.groups)) : r.groups
		const shown = columns ? [...new Set(columns.flatMap((g) => (g.collapsed ? [] : g.rows)))] : r.rows
		expect(vm.rows, step).toEqual(shown)
		// Every row each once, as the calculations count them, groups cut short by a load limit or not.
		if (r.groups) expect(eachRowOnce({ ...r, groups: r.groups }), step).toEqual([...new Set(r.groups.flatMap(allRows))])
		// The summaries (the slowest to check) every fifth step and at the end.
		if (++steps % 5 === 0 || step.endsWith('the last part in'))
			for (const kind of ['count', 'sum'] as const) expect(vm.summaryOf(field('s1'), kind), `${step}: ${kind}`).toBe(fresh.summaryOf(field('s1'), kind))
		// A row's place in the view's rows, in the rows shown, and in its group, looked up at once, is
		// where it is; a row elsewhere isn't there.
		for (const list of [got.rows, r.rows, vm.rows]) {
			const place = placeOf(list)
			for (let t = 0; t < 5 && model.length; t++) {
				const id = pick(model).id
				expect(place(id), step).toBe(list.indexOf(id))
			}
		}
		for (const g of [...(got.groups ?? []), ...(r.groups ?? [])]) {
			if (!g.rows.length) continue
			for (let t = 0; t < 3; t++) {
				const id = pick(g.rows)
				expect(placeInGroup(g.rows, id), step).toBe(g.rows.indexOf(id))
				const other = pick(model).id
				expect(placeInGroup(g.rows, other), step).toBe(g.rows.indexOf(other))
			}
		}
		// A grouped table's items by place: each heading, then its rows unless folded.
		if (r.groups) {
			const order = new GroupedOrder(r.groups)
			expect(order.count, step).toBe(r.groups.reduce((n, g) => n + 1 + (g.collapsed ? 0 : g.rows.length), 0))
			for (let t = 0; t < 3 && model.length; t++) {
				const id = pick(model).id
				let first = -1
				r.groups.forEach((g, k) => {
					const j = g.collapsed ? -1 : g.rows.indexOf(id)
					expect(order.rowIn(k, id), step).toBe(j < 0 ? -1 : order.head(k) + 1 + j)
					if (j >= 0 && first < 0) first = k
				})
				expect(order.firstGroupOf(id), step).toBe(first)
			}
		}
	}
	for (let i = 0; i < 30; i++) {
		const what = rnd(12)
		const ids = model.map((r) => r.id)
		if (what === 11 && vm.result.groups?.length) {
			// A group folded or opened.
			const key = pick(vm.result.groups).key
			vm.toggleGroup(key)
			check(`seed ${seed}, step ${i}: ${key} folded or opened`)
		} else if (what < 5 || what === 11 || !ids.length) {
			const part = Array.from({ length: 1 + rnd(80) }, () => row(`r${next++}`))
			parts.put(structuredClone(part))
			model.push(...part)
			check(`seed ${seed}, step ${i}: a part of ${part.length}`)
		} else if (what === 10) {
			// New rows put in the middle, as the next page of a list can be.
			const part = Array.from({ length: 1 + rnd(20) }, () => row(`r${next++}`))
			const at = rnd(ids.length + 1)
			parts.put(structuredClone(part), { at })
			model.splice(at, 0, ...part)
			check(`seed ${seed}, step ${i}: ${part.length} put in at ${at}`)
		} else if (what < 7) {
			const id = pick(ids)
			const f = pick(['name', 's0', 'seen', 'gen', 'type', 'caught'])
			const v = value(f)
			parts.write([{ row: id, field: f, value: v }])
			find(id).values[f] = v
			check(`seed ${seed}, step ${i}: ${id}.${f} set`)
			if (rnd(2)) {
				parts.undo()
				// Undone: what the source holds is the answer.
				find(id).values[f] = parts.cell(id, f).value ?? null
				check(`seed ${seed}, step ${i}: ${id}.${f} undone`)
			}
		} else if (what < 9) {
			const changed = Array.from({ length: 1 + rnd(4) }, () => row(pick(ids)))
			parts.put(structuredClone(changed))
			for (const r of changed) find(r.id).values = r.values
			check(`seed ${seed}, step ${i}: ${changed.length} changed from outside`)
		} else {
			const gone = Array.from({ length: 1 + rnd(5) }, () => pick(ids))
			parts.drop(gone)
			model = model.filter((r) => !gone.includes(r.id))
			check(`seed ${seed}, step ${i}: ${gone.length} taken away`)
		}
	}
	parts.loading = false
	check(`seed ${seed}: the last part in`)
}

describe('rows in parts, at random', () => {
	// A task between tests: what `grown` notes it holds weakly (a WeakRef), and the engine keeps a
	// WeakRef's target until the task that made it ends, so the runs' every part would add up.
	afterEach(() => new Promise((done) => setTimeout(done)))
	// 40 runs a view, five to a test.
	for (const [what, make] of VIEWS)
		for (let from = 1; from <= 40; from += 5)
			it(`answers as the same rows loaded at once would: ${what}, runs ${from} to ${from + 4}`, () => {
				for (let seed = from; seed < from + 5; seed++) run(seed, make)
			})
})
