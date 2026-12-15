// A view's search formats each field's distinct plain values once per search rather than once per
// row: numbers, days and choices repeat across rows, and formatting a number (toLocaleString) was
// most of a keystroke's cost at 10,000 rows.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { MemorySource } from '../sources/memory.svelte'
import { FIELDS, makeRows } from '../bench/fixture'
import { runQuery } from './query'
import { formatValue, TYPES } from './types'
import { makeView } from './view'
import type { DataSource } from './model'

/** The rows a search kept before: every row whose formatted text in any non-image field holds the query. */
function reference(source: DataSource, q: string): string[] {
	const fields = source.fields.filter((f) => f.type !== 'image')
	const t = q.trim().toLowerCase()
	return source.rows.filter((r) => fields.some((f) => formatValue(source.cell(r, f.id).value, f, source.kinds).toLowerCase().includes(t)))
}

function source(n = 600) {
	const rows = makeRows(n)
	rows.forEach((r, i) => {
		if (i % 7 === 0) r.values.type = []
		if (i % 11 === 0) r.values.seen = null
		if (i % 13 === 0) r.values.s1 = null
		if (i % 17 === 0) r.values.gen = null
	})
	return new MemorySource(structuredClone(FIELDS), rows)
}

describe('search', () => {
	afterEach(() => vi.restoreAllMocks())

	it('keeps the same rows as matching each row in turn', () => {
		const s = source(300)
		for (const q of ['mon 1', '12', '1,', 'gen 3', 'fire', 'yes', 'no', 'jan', 'zzz', ' Ice ']) {
			const view = makeView(s.fields, { search: q })
			expect(runQuery(s, view).rows, q).toEqual(reference(s, q))
		}
	})

	it('formats each distinct number once a search', () => {
		const s = source()
		const view = makeView(s.fields, { search: 'zzz' })
		// The number type's format (it keeps one Intl.NumberFormat, so toLocaleString isn't called).
		const spy = vi.spyOn(TYPES.number, 'format')
		expect(runQuery(s, view).rows).toEqual([])
		// `no` is unique per row; the six stats share 130 values.
		const distinct = new Set<string>()
		for (const r of s.rows) for (const f of ['no', 's0', 's1', 's2', 's3', 's4', 's5']) {
			const v = s.cell(r, f).value
			// Each distinct value, an empty one too, is formatted once.
			distinct.add(`${f}:${v}`)
		}
		expect(spy.mock.calls.length).toBe(distinct.size)
		expect(spy.mock.calls.length).toBeLessThan((s.rows.length * 7) / 2)
	})

	it('formats each distinct date once over a search typed key by key', () => {
		const s = source()
		const keys = ['j', 'ja', 'jan', 'jan ', 'ja']
		const want = keys.map((q) => reference(s, q))
		const spy = vi.spyOn(TYPES.date, 'format')
		keys.forEach((q, k) => expect(runQuery(s, makeView(s.fields, { search: q })).rows, q).toEqual(want[k]))
		const days = new Set(s.rows.map((r) => s.cell(r, 'seen').value))
		expect(spy.mock.calls.length).toBe(days.size)
	})

	it("finds rows by a field's new settings once they change", () => {
		const s = source()
		const gen = s.fields.find((f) => f.id === 'gen')!
		expect(runQuery(s, makeView(s.fields, { search: 'gen 3' })).rows).toEqual(reference(s, 'gen 3'))
		gen.options = gen.options!.map((o) => ({ ...o, label: o.label.replace('Gen', 'Wave') }))
		expect(runQuery(s, makeView(s.fields, { search: 'gen 3' })).rows).toEqual(reference(s, 'gen 3'))
		expect(runQuery(s, makeView(s.fields, { search: 'wave 3' })).rows).toEqual(reference(s, 'wave 3'))
	})

	it('gives the same list of rows when a key keeps the same rows, and a new one when they change', () => {
		const s = source()
		const sorts = [{ field: 'seen', dir: 'desc' as const }]
		// Every row's name starts "Mon ".
		const first = runQuery(s, makeView(s.fields, { search: 'm', sorts })).rows
		const again = runQuery(s, makeView(s.fields, { search: 'mon', sorts })).rows
		expect(again).toBe(first)
		s.removeRows!([first[0]])
		const after = runQuery(s, makeView(s.fields, { search: 'mon', sorts })).rows
		expect(after).toEqual(first.slice(1))
	})

	it("searches a field's new text when its settings change, with the same search typed again", () => {
		const s = source()
		const no = s.fields.find((f) => f.id === 'no')!
		expect(runQuery(s, makeView(s.fields, { search: '.00' })).rows).toEqual(reference(s, '.00'))
		no.decimals = 2
		const rows = runQuery(s, makeView(s.fields, { search: '.00' })).rows
		expect(rows).toEqual(reference(s, '.00'))
		expect(rows).toHaveLength(s.rows.length)
	})

	it('gives a new list when the source reorders its rows in place', () => {
		const s = source(50)
		const first = runQuery(s, makeView(s.fields, { search: 'mon' })).rows
		;(s.rows as string[]).reverse()
		const again = runQuery(s, makeView(s.fields, { search: 'mon' })).rows
		expect(again).not.toBe(first)
		expect(again).toEqual([...first].reverse())
	})
})
