// A server-paged source: it asks for a window of rows at a time with the view's query,
// drops answers to a query that's been replaced, holds a bounded number of pages, and a sort,
// filter or search sent to the server comes back as the same rows the views would have shown.
import { describe, expect, it } from 'vitest'
import { flushSync } from 'svelte'
import { PagedSource } from './paged.svelte'
import { MemorySource } from './memory.svelte'
import { ViewModel } from '../view-model.svelte'
import { orderSlice } from '../core/model'
import { answerPage, makeView, pageParams, positionalOrder, pageQueryOf, readPageParams, runQuery, type Field, type PageAnswer, type PageQuery, type PageRequest, type ViewConfig } from '../core'

const opt = (id: string, label: string) => ({ id, label, hue: 'gray' as const })
const FIELDS: Field[] = [
	{ id: 'url', name: 'URL', type: 'text', primary: true },
	{ id: 'status', name: 'Status', type: 'choice', options: [opt('ok', 'OK'), opt('broken', 'Broken'), opt('redirect', 'Redirect')] },
	{ id: 'hits', name: 'Pages', type: 'number' },
	{ id: 'checked', name: 'Checked', type: 'date' },
]
const STATUSES = ['ok', 'broken', 'redirect']
/** `n` links, made the same way each time. */
const server = (n: number) =>
	new MemorySource(
		structuredClone(FIELDS),
		Array.from({ length: n }, (_, i) => ({
			id: `l${i}`,
			values: { url: `https://example.com/${(i * 7919) % n}`, status: STATUSES[i % 3], hits: (i * 31) % 17, checked: `2026-11-${String(1 + (i % 28)).padStart(2, '0')}` },
		})),
		{ raw: true },
	)

/** A fetcher whose answers the test hands out, in any order. */
function controlled(data: MemorySource) {
	const asked: { req: PageRequest; signal: AbortSignal; answer: () => void; fail: (e: Error) => void }[] = []
	const fetch = (req: PageRequest, signal: AbortSignal) =>
		new Promise<PageAnswer>((resolve, reject) => {
			asked.push({ req, signal, answer: () => resolve(answerPage(data, req)), fail: reject })
		})
	return { asked, fetch }
}
/** A fetcher that answers at once (a microtask later). */
const instant = (data: MemorySource, log: PageRequest[] = []) => (req: PageRequest) => {
	log.push(req)
	return Promise.resolve(answerPage(data, req))
}
const settle = async () => {
	for (let i = 0; i < 10; i++) await Promise.resolve()
	flushSync()
}
const q = (patch: Partial<PageQuery> = {}): PageQuery => ({ sorts: [], filters: [], match: 'all', search: '', ...patch })

/** Every row of the query by position: a held row's id, a stand-in's elsewhere (the views' RowOrder). */
const all = (s: PagedSource) => orderSlice(positionalOrder(s), 0, s.total ?? 0)
const walk = (vm: ViewModel) => orderSlice(vm.order, 0, vm.order.length)

describe('PagedSource', () => {
	it('fetches the first page, sizes its rows from the total, and draws the rest as stand-ins', async () => {
		const data = server(1000)
		const log: PageRequest[] = []
		const s = new PagedSource(structuredClone(FIELDS), instant(data, log), { pageSize: 50 })
		expect(s.total).toBe(null)
		s.setQuery(q())
		await settle()
		expect(s.total).toBe(1000)
		expect(all(s)).toHaveLength(1000)
		expect(all(s).slice(0, 3)).toEqual(['l0', 'l1', 'l2'])
		expect(s.cell('l1', 'status').value).toBe('broken')
		// The first page, then the one after the rows wanted (0–50) once the total said there is one.
		expect(log.map((r) => r.offset)).toEqual([0, 50])
		expect(s.isPending(all(s)[100])).toBe(true)
		expect(s.cell(all(s)[100], 'url').value).toBe(null)
	})

	it('fetches the pages near the screen as it scrolls, once each', async () => {
		const log: PageRequest[] = []
		const s = new PagedSource(structuredClone(FIELDS), instant(server(1000), log), { pageSize: 50 })
		s.setQuery(q())
		await settle()
		s.want(420, 470)
		s.want(420, 470)
		await settle()
		expect(log.map((r) => r.offset)).toEqual([0, 50, 400, 450, 500])
		expect(all(s)[425]).toBe('l425')
		expect(s.isPending(all(s)[300])).toBe(true)
	})

	it('drops an answer to a query that has been replaced, and cancels its request', async () => {
		const data = server(300)
		const { asked, fetch } = controlled(data)
		const s = new PagedSource(structuredClone(FIELDS), fetch, { pageSize: 50 })
		s.setQuery(q())
		const first = asked[0]
		s.setQuery(q({ filters: [{ id: 'f', field: 'status', op: 'is', value: 'broken' }] }))
		expect(first.signal.aborted).toBe(true)
		const second = asked[1]
		expect(second.req.filters).toHaveLength(1)
		// The broken links' answer comes first; the old query's answer comes late and changes nothing.
		second.answer()
		await settle()
		expect(s.total).toBe(100)
		first.answer()
		await settle()
		expect(s.total).toBe(100)
		expect(all(s).slice(0, 50).every((id) => !s.isPending(id) && s.cell(id, 'status').value === 'broken')).toBe(true)
	})

	it('drops an answer that comes back after a refresh asked again', async () => {
		const data = server(100)
		const { asked, fetch } = controlled(data)
		const s = new PagedSource(structuredClone(FIELDS), fetch, { pageSize: 50 })
		s.setQuery(q())
		asked[0].answer()
		await settle()
		s.want(50, 100)
		const before = asked.find((a) => a.req.offset === 50)!
		// The server changes, and the app refreshes before the old answer comes back.
		data.write([{ row: 'l60', field: 'url', value: 'changed' }])
		s.refresh()
		before.answer()
		await settle()
		expect(s.isPending(all(s)[60])).toBe(true)
		for (const a of asked.slice(asked.indexOf(before) + 1)) a.answer()
		await settle()
		expect(s.cell('l60', 'url').value).toBe('changed')
	})

	it('holds at most maxPages pages, dropping the one used longest ago and never one on screen', async () => {
		const log: PageRequest[] = []
		const s = new PagedSource(structuredClone(FIELDS), instant(server(2000), log), { pageSize: 50, maxPages: 4 })
		s.setQuery(q())
		await settle()
		for (const at of [200, 400, 600, 800, 1000]) {
			s.want(at, at + 30)
			await settle()
			expect(s.held.length).toBeLessThanOrEqual(4)
		}
		// On screen: 1000–1030, so page 20, and the one after it.
		expect(s.held).toContain(20)
		expect(s.held).toContain(21)
		// Rows of a dropped page are stand-ins again, values and all.
		expect(s.isPending(all(s)[0])).toBe(true)
		expect(s.cell('l0', 'url').value).toBe(null)
		// Going back asks again.
		const n = log.length
		s.want(0, 30)
		await settle()
		expect(log.slice(n).map((r) => r.offset)).toContain(0)
		expect(all(s)[0]).toBe('l0')
	})

	it('keeps a page in use: scrolling back and forth over held pages asks for nothing', async () => {
		const log: PageRequest[] = []
		const s = new PagedSource(structuredClone(FIELDS), instant(server(1000), log), { pageSize: 50, maxPages: 5 })
		s.setQuery(q())
		await settle()
		s.want(100, 130)
		await settle()
		const n = log.length
		s.want(0, 30)
		s.want(100, 130)
		s.want(60, 90)
		await settle()
		expect(log.length).toBe(n)
	})

	it('says a failed request, and asks again when the rows are wanted again', async () => {
		const data = server(100)
		let fail = true
		const s = new PagedSource(structuredClone(FIELDS), (req) => (fail ? Promise.reject(new Error('The server is down')) : Promise.resolve(answerPage(data, req))), { pageSize: 50 })
		s.setQuery(q())
		await settle()
		expect(s.error).toBe('The server is down')
		expect(s.total).toBe(null)
		fail = false
		s.want(0, 30)
		await settle()
		expect(s.error).toBe(null)
		expect(s.total).toBe(100)
	})

	it('never shows a row twice when the server moved it between two answers', async () => {
		// Page 0 says a, b; page 1 (asked after a row was added at the top) says b, c.
		const pages: Record<number, string[]> = { 0: ['a', 'b'], 2: ['b', 'c'] }
		const s = new PagedSource(structuredClone(FIELDS), (req) => Promise.resolve({ total: 4, rows: (pages[req.offset] ?? []).map((id) => ({ id, values: { url: id } })) }), { pageSize: 2 })
		s.setQuery(q())
		await settle()
		expect(new Set(all(s)).size).toBe(4)
		expect(all(s)[0]).toBe('a')
		expect(all(s)[1]).toBe('b')
		expect(s.isPending(all(s)[2])).toBe(true)
		expect(all(s)[3]).toBe('c')
	})
})

describe('a paged query, round trip', () => {
	const views: [string, Partial<ViewConfig>][] = [
		['a sort, descending, then another', { sorts: [{ field: 'hits', dir: 'desc' }, { field: 'url', dir: 'asc' }] }],
		['a filter', { filters: [{ id: 'f1', field: 'status', op: 'is', value: 'broken' }] }],
		['any of two rules, sorted by date', { match: 'any', filters: [{ id: 'f1', field: 'status', op: 'is', value: 'redirect' }, { id: 'f2', field: 'hits', op: '>', value: 14 }], sorts: [{ field: 'checked', dir: 'desc' }] }],
		['a nested group', { filters: [{ id: 'f1', field: 'status', op: 'is-not', value: 'ok' }, { id: 'g', match: 'any', rules: [{ id: 'f2', field: 'hits', op: '<', value: 3 }, { id: 'f3', field: 'url', op: 'contains', value: '/1' }] }] }],
		['a search', { search: 'com/12' }],
		['a scope and quick filter, with the view’s own filter', { scope: [{ id: 's', field: 'status', op: 'is-not', value: 'ok' }], quickFilters: [{ id: 'qf', field: 'hits', op: '≥', value: 5 }], match: 'any', filters: [{ id: 'f1', field: 'url', op: 'contains', value: '3' }, { id: 'f2', field: 'checked', op: 'after', value: '2026-11-20' }] }],
	]
	for (const [name, patch] of views) {
		it(`shows the rows the views would show: ${name}`, async () => {
			const data = server(600)
			const view = { ...makeView(data.fields), ...patch } as ViewConfig
			const expected = runQuery(data, view).rows
			// Through the address, as a server would read it.
			const viaUrl = (req: PageRequest) => Promise.resolve(answerPage(data, readPageParams(pageParams(req).toString(), { fields: data.fields })))
			const s = new PagedSource(structuredClone(FIELDS), viaUrl, { pageSize: 100, maxPages: 10 })
			s.setQuery(pageQueryOf(view, s.fields))
			await settle()
			s.want(0, expected.length)
			await settle()
			expect(s.total).toBe(expected.length)
			expect(all(s)).toEqual(expected)
		})
	}

	it('leaves out what the server can’t do and what doesn’t narrow yet', () => {
		const view = { ...makeView(FIELDS), sorts: [{ field: 'url', dir: 'asc' as const }, { field: 'hits', dir: 'desc' as const }, { field: 'gone', dir: 'asc' as const }], filters: [{ id: 'a', field: 'status', op: 'is', value: null }, { id: 'b', field: 'url', op: 'contains', value: 'x' }, { id: 'c', field: 'hits', op: '>', value: 3 }], search: ' find ' }
		const out = pageQueryOf(view, FIELDS, { sort: (f) => f.id !== 'url', filter: (f) => f.type !== 'number', search: false })
		expect(out.sorts).toEqual([{ field: 'hits', dir: 'desc' }])
		expect(out.filters).toEqual([{ id: 'r0', field: 'url', op: 'contains', value: 'x' }])
		expect(out.search).toBe('')
		expect(pageQueryOf({ ...view, search: ' find ' }, FIELDS).search).toBe('find')
	})

	it('writes and reads the address, capping the window', () => {
		const req: PageRequest = { offset: 200, limit: 100, sorts: [{ field: 'checked', dir: 'desc' }, { field: 'url', dir: 'asc' }], filters: [{ id: 'x', field: 'status', op: 'is', value: 'broken' }], match: 'any', search: 'example' }
		const p = pageParams(req)
		expect(p.get('sort')).toBe('-checked,url')
		expect(p.get('filter')).toBe('[["status","is","broken"]]')
		expect(p.get('match')).toBe('any')
		expect(p.get('q')).toBe('example')
		p.set('limit', '99999')
		const back = readPageParams(p.toString())
		expect(back.limit).toBe(500)
		expect(back.sorts).toEqual(req.sorts)
		expect(back.filters).toMatchObject([{ field: 'status', op: 'is', value: 'broken' }])
		expect(readPageParams('filter=nope&offset=-3').filters).toEqual([])
		expect(readPageParams('offset=-3').offset).toBe(0)
	})
})

describe('a view over a paged source', () => {
	it('sends the view’s sort, filter and search to the source, and shows its rows', async () => {
		const data = server(400)
		const log: PageRequest[] = []
		const source = new PagedSource(structuredClone(FIELDS), instant(data, log), { pageSize: 50 })
		const view = $state(makeView(source.fields, { kind: 'table' }))
		const vm = new ViewModel(source, view)
		void vm.order.length
		await settle()
		expect(walk(vm)).toHaveLength(400)
		expect(walk(vm)[0]).toBe('l0')
		view.sorts = [{ field: 'hits', dir: 'desc' }]
		void vm.order.length
		await settle()
		expect(log.at(-1)?.sorts).toEqual([{ field: 'hits', dir: 'desc' }])
		const expected = runQuery(data, { ...makeView(data.fields), sorts: [{ field: 'hits', dir: 'desc' }] }).rows
		expect(walk(vm).slice(0, 50)).toEqual(expected.slice(0, 50))
		// A stand-in row (not fetched yet) doesn't open.
		expect(vm.isPending(walk(vm)[399])).toBe(true)
		vm.open(walk(vm)[399])
		expect(vm.opened).toBe(null)
		view.filters = [{ id: 'f', field: 'status', op: 'is', value: 'ok' }]
		view.search = 'com/1'
		void vm.order.length
		await settle()
		expect(log.at(-1)).toMatchObject({ search: 'com/1', filters: [{ field: 'status', op: 'is', value: 'ok' }] })
		const narrowed = runQuery(data, { ...makeView(data.fields), sorts: view.sorts, filters: view.filters, search: 'com/1' }).rows
		expect(walk(vm)).toHaveLength(narrowed.length)
		// Grouping needs every row: the view doesn't group a paged source.
		view.group = { field: 'status', collapsed: [] }
		expect(vm.result.groups).toBe(null)
		expect(vm.paged).toBe(true)
	})

	describe('initial rows', () => {
		const first = (data: MemorySource, n: number, query = q()) => answerPage(data, { ...query, offset: 0, limit: n }).rows

		it('draws the rows it had before at once, then asks again quietly and takes the answer in their place', async () => {
			const data = server(300)
			const { asked, fetch } = controlled(data)
			const kept = first(data, 50).map((r, i) => (i === 0 ? { ...r, values: { ...r.values, url: 'old' } } : r))
			const s = new PagedSource(structuredClone(FIELDS), fetch, { pageSize: 50, initial: { total: 290, rows: kept, query: q() } })
			// The first frame: the total and the rows, no stand-ins, nothing asked yet.
			expect(s.total).toBe(290)
			expect(s.rows.length).toBe(50)
			expect(s.cell('l0', 'url').value).toBe('old')
			expect(s.stale).toBe(false)
			s.setQuery(q())
			s.want(0, 30)
			// Asked again quietly: the rows stay while it's on its way.
			expect(asked.map((a) => a.req.offset)).toEqual([0, 50])
			expect(s.rows.length).toBe(50)
			expect(s.cell('l0', 'url').value).toBe('old')
			asked[0].answer()
			await settle()
			expect(s.total).toBe(300)
			expect(s.cell('l0', 'url').value).toBe(data.cell('l0', 'url').value)
			expect(all(s).slice(0, 50)).toEqual(first(data, 50).map((r) => r.id))
		})

		it('are dropped for another query: the view starts over, as without them', async () => {
			const data = server(300)
			const { asked, fetch } = controlled(data)
			const s = new PagedSource(structuredClone(FIELDS), fetch, { pageSize: 50, initial: { total: 300, rows: first(data, 50), query: q() } })
			s.setQuery(q({ search: '7' }))
			expect(s.rows).toEqual([])
			expect(asked.length).toBeGreaterThan(0)
			expect(asked.every((a) => a.req.search === '7')).toBe(true)
		})

		it('without a query, are the first query’s, whatever it is; from an offset, start at its page', async () => {
			const data = server(300)
			const { asked, fetch } = controlled(data)
			const sorted = q({ sorts: [{ field: 'hits', dir: 'desc' }] })
			const rows = answerPage(data, { ...sorted, offset: 100, limit: 60 }).rows
			const s = new PagedSource(structuredClone(FIELDS), fetch, { pageSize: 50, initial: { total: 300, rows, offset: 100 } })
			expect(s.held).toEqual([2])
			expect(s.positionOf(rows[0].id)).toBe(100)
			s.want(100, 130)
			// It waits a moment for the view's query before asking.
			expect(asked.length).toBe(0)
			s.setQuery(sorted)
			expect(s.held).toEqual([2])
			expect(asked.map((a) => a.req.offset).sort()).toEqual([100, 150])
			expect(asked[0].req.sorts).toEqual(sorted.sorts)
		})
	})
})
