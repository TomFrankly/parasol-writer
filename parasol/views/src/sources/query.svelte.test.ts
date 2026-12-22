// A query source (docs/query-sources-plan.md): one request per view state with its count, windows
// asked as the screen moves (ahead in the direction of travel), view states remembered, the rows
// before kept on screen, writes shown at once and taken back when the server says no, undo, and a
// row's page loaded when opened and saved after a pause.
import { describe, expect, it, vi } from 'vitest'
import { QuerySource, type QueryTransport } from './query.svelte'
import { MemorySource } from './memory.svelte'
import { answerFromSource, runQuery, makeView, type Field, type PageQuery, type QueryRequest } from '../core'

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
const tick = () => new Promise((r) => setTimeout(r, 0))
const Q = (q: Partial<PageQuery> = {}): PageQuery => ({ sorts: [], filters: [], match: 'all', search: '', ...q })

function transport(src: MemorySource, opts: { failWrites?: boolean } = {}) {
	const asked: QueryRequest[] = []
	const saved: unknown[] = []
	const t: QueryTransport = {
		query: async (req) => (asked.push(req), answerFromSource(src, req)),
		records: async (req) => ({ rows: req.ids.map((id) => ({ id, values: Object.fromEntries(src.fields.map((f) => [f.id, src.cell(id, f.id).value])) })), labels: {}, bodies: req.body ? Object.fromEntries(req.ids.map((id) => [id, { type: 'doc', id }])) : undefined }),
		write: async (req) => {
			if (opts.failWrites) throw new Error('no')
			src.write(req.edits)
			return { rows: [], labels: {} }
		},
		saveBody: async (w) => void saved.push(w),
	}
	return { t, asked, saved }
}

describe('QuerySource', () => {
	it('asks once per view state, with the count, and shows the rows the memory query would', async () => {
		const src = data(1000)
		const { t, asked } = transport(src)
		const s = new QuerySource('x', FIELDS, t, { pageSize: 50, prefetch: 1 })
		s.want(0, 40)
		await tick()
		expect(asked).toHaveLength(1)
		expect(asked[0].count).toBe(true)
		expect(s.total).toBe(1000)
		s.setQuery(Q({ sorts: [{ field: 'n', dir: 'desc' }] }))
		await tick()
		await tick()
		const want = runQuery(src, { ...makeView(FIELDS), sorts: [{ field: 'n', dir: 'desc' }] }).rows.slice(0, 50)
		expect(s.rows.slice(0, 50)).toEqual(want)
		// The windows on screen and one ahead, in one request.
		expect(asked[1].windows).toEqual([{ offset: 0, limit: 100 }])
	})

	it('asks only for missing windows as it scrolls, ahead in the direction of travel', async () => {
		const { t, asked } = transport(data(1000))
		const s = new QuerySource('x', FIELDS, t, { pageSize: 50, prefetch: 1 })
		s.want(0, 40)
		await tick()
		await tick()
		const n = asked.length
		s.want(500, 540)
		await tick()
		expect(asked.slice(n).map((r) => r.windows)).toEqual([[{ offset: 500, limit: 100 }]])
		expect(asked[n].count).toBe(false)
		s.want(300, 340)
		await tick()
		// Going up: the window before is fetched ahead.
		expect(asked[asked.length - 1].windows).toEqual([{ offset: 250, limit: 100 }])
	})

	it('remembers view states: going back shows the rows at once without asking', async () => {
		const { t, asked } = transport(data(300))
		const s = new QuerySource('x', FIELDS, t, { pageSize: 50 })
		s.want(0, 40)
		await tick()
		s.setQuery(Q({ search: 'row 1' }))
		await tick()
		const n = asked.length
		s.setQuery(Q())
		expect(s.isPending(s.rows[0])).toBe(false)
		await tick()
		expect(asked.length).toBe(n)
	})

	it('keeps the rows before on screen until a new view state answers', async () => {
		const src = data(300)
		let release = () => {}
		const { t } = transport(src)
		const slow: QueryTransport = { ...t, query: (req, sig) => new Promise((r) => (release = () => r(t.query(req, sig)))) }
		const s = new QuerySource('x', FIELDS, slow, { pageSize: 50, keepPrevious: true })
		s.want(0, 40)
		release()
		await tick()
		await tick()
		const before = s.rows.slice(0, 5)
		s.setQuery(Q({ sorts: [{ field: 'n', dir: 'asc' }] }))
		expect(s.stale).toBe(true)
		expect(s.rows.slice(0, 5)).toEqual(before)
		release()
		await tick()
		await tick()
		expect(s.stale).toBe(false)
	})

	it('writes at once, takes a refused write back, and undoes', async () => {
		const src = data(100)
		const ok = new QuerySource('x', FIELDS, transport(src).t, { pageSize: 50 })
		ok.want(0, 40)
		await tick()
		const id = ok.rows[0]
		ok.write([{ row: id, field: 'n', value: 5000 }])
		expect(ok.cell(id, 'n').value).toBe(5000)
		await tick()
		expect(src.cell(id, 'n').value).toBe(5000)
		ok.undo()
		await tick()
		expect(src.cell(id, 'n').value).not.toBe(5000)

		const bad = new QuerySource('x', FIELDS, transport(data(100), { failWrites: true }).t, { pageSize: 50 })
		bad.want(0, 40)
		await tick()
		const was = bad.cell(bad.rows[0], 'n').value
		bad.write([{ row: bad.rows[0], field: 'n', value: 5000 }])
		expect(bad.cell(bad.rows[0], 'n').value).toBe(5000)
		await tick()
		await tick()
		expect(bad.cell(bad.rows[0], 'n').value).toBe(was)
		expect(bad.error).toMatch(/save/)
	})

	it('loadBody fetches a page without opening it, rejects when it can’t, and asks again next time', async () => {
		const { t } = transport(data(10))
		const records = vi.spyOn(t, 'records')
		const s = new QuerySource('x', FIELDS, t)
		await Promise.all([s.loadBody('r1'), s.loadBody('r1')])
		expect(s.body('r1')).toEqual({ type: 'doc', id: 'r1' })
		await s.loadBody('r1')
		expect(records).toHaveBeenCalledTimes(1)

		records.mockRejectedValueOnce(new Error('offline'))
		await expect(s.loadBody('r2')).rejects.toThrow('offline')
		await s.loadBody('r2')
		expect(s.body('r2')).toEqual({ type: 'doc', id: 'r2' })
		// Typed while it's asked again: what was typed stays.
		records.mockRejectedValueOnce(new Error('offline'))
		await expect(s.loadBody('r3')).rejects.toThrow('offline')
		const again = s.loadBody('r3')
		s.setBody('r3', { type: 'doc', typed: true })
		await again
		expect(s.body('r3')).toEqual({ type: 'doc', typed: true })
	})

	it('loads a page when opened and saves once after typing stops', async () => {
		vi.useFakeTimers()
		try {
			const { t, saved } = transport(data(10))
			const s = new QuerySource('x', FIELDS, t, { bodyDelay: 500 })
			expect(s.bodyLoaded('r1')).toBe(false)
			expect(s.body('r1')).toBe(null)
			await vi.runAllTimersAsync()
			expect(s.bodyLoaded('r1')).toBe(true)
			expect(s.body('r1')).toEqual({ type: 'doc', id: 'r1' })
			expect(s.has('r1')).toBe(true)
			for (let i = 0; i < 5; i++) s.setBody('r1', { type: 'doc', i })
			await vi.advanceTimersByTimeAsync(499)
			expect(saved).toHaveLength(0)
			await vi.advanceTimersByTimeAsync(2)
			expect(saved).toEqual([{ db: 'x', row: 'r1', doc: { type: 'doc', i: 4 } }])
		} finally {
			vi.useRealTimers()
		}
	})

	it('holds a bounded number of rows however far it scrolls', async () => {
		const { t } = transport(data(20000))
		const s = new QuerySource('x', FIELDS, t, { pageSize: 50, maxPages: 6, cache: 1 })
		for (let at = 0; at < 20000; at += 500) {
			s.want(at, at + 40)
			await tick()
		}
		expect(s.held.length).toBeLessThanOrEqual(6)
		expect(s.valuesHeld).toBeLessThanOrEqual((6 * 2 + 4) * 50)
	})
})

describe('QuerySource property settings and pictures', () => {
	it('keeps a property change at once and sends it to saveField; without it there is no updateField', async () => {
		const sent: unknown[] = []
		const s = new QuerySource('x', structuredClone(FIELDS), { ...transport(data(3)).t, saveField: async (w) => void sent.push(w) })
		s.updateField!('n', { coverHeight: { ratio: 2.5 } })
		expect(s.fields.find((f) => f.id === 'n')?.coverHeight).toEqual({ ratio: 2.5 })
		expect(sent).toEqual([{ db: 'x', field: { id: 'n', name: 'N', type: 'number', coverHeight: { ratio: 2.5 } }, patch: { coverHeight: { ratio: 2.5 } } }])
		expect(new QuerySource('x', FIELDS, transport(data(3)).t).updateField).toBeUndefined()
	})

	it('puts a picture through putImage and keeps the value it answers', async () => {
		const src = data(3)
		const stored = { src: 'https://files.example/a.png' }
		const putImage = vi.fn(async () => stored)
		const s = new QuerySource('x', FIELDS, { ...transport(src).t, putImage })
		s.setQuery(Q())
		s.want(0, 3)
		await vi.waitFor(() => expect(s.has('r0')).toBe(true))
		await s.putImage!('r0', 'name', new Blob(['x']))
		expect(putImage).toHaveBeenCalledWith(expect.objectContaining({ db: 'x', row: 'r0', field: 'name' }))
		expect(s.cell('r0', 'name').value).toEqual(stored)
	})
})
