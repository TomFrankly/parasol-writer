// A query source fed by a sync engine: pending writes shown through
// `overlay` and never written into the row cache, and the authority's changes taken in through
// `applyChanges`, which patches held rows in place and asks the view again only when a change
// could move its rows (a delete, a row it doesn't hold, a field it filters, sorts or searches by).
import { describe, expect, it } from 'vitest'
import { QuerySource, type QueryTransport } from './query.svelte'
import { MemorySource } from './memory.svelte'
import { answerFromSource, type Field, type PageQuery, type QueryRequest, type Value } from '../core'

const FIELDS: Field[] = [
	{ id: 'name', name: 'Name', type: 'text', primary: true },
	{ id: 'n', name: 'N', type: 'number' },
]
const tick = () => new Promise((r) => setTimeout(r, 0))
const Q = (q: Partial<PageQuery> = {}): PageQuery => ({ sorts: [], filters: [], match: 'all', search: '', ...q })

function setup() {
	const src = new MemorySource(structuredClone(FIELDS), Array.from({ length: 300 }, (_, i) => ({ id: `r${i}`, values: { name: `row ${i}`, n: i } })), { raw: true })
	const asked: QueryRequest[] = []
	const writes: unknown[] = []
	// The pending layer, as an app's sync engine keeps it: row → values over the synced ones.
	let pending = $state<Record<string, Record<string, Value>>>({})
	const t: QueryTransport = {
		query: async (req) => (asked.push(req), answerFromSource(src, req)),
		write: async (req) => {
			writes.push(req)
			for (const e of req.edits) pending = { ...pending, [e.row]: { ...pending[e.row], [e.field]: e.value ?? null } }
			return { rows: [], labels: {} }
		},
	}
	const s = new QuerySource('x', FIELDS, t, { pageSize: 50, prefetch: 0, overlay: (row, v) => (v && pending[row] ? { ...v, ...pending[row] } : v) })
	return { s, src, asked, writes, setPending: (p: typeof pending) => (pending = p) }
}

describe('QuerySource with a sync overlay', () => {
	it('shows a write through the overlay and never writes it into the row cache', async () => {
		const { s, writes, setPending } = setup()
		s.want(0, 40)
		await tick()
		s.write([{ row: 'r3', field: 'n', value: 99 }])
		await tick()
		expect(writes).toHaveLength(1)
		expect(s.cell('r3', 'n').value).toBe(99)
		// The pending write is dropped (refused): the synced value shows again, with nothing to put back.
		setPending({})
		expect(s.cell('r3', 'n').value).toBe(3)
	})

	it('undo is a new write of the values shown before', async () => {
		const { s, writes } = setup()
		s.want(0, 40)
		await tick()
		s.write([{ row: 'r1', field: 'name', value: 'one' }])
		await tick()
		s.undo()
		await tick()
		expect(writes).toHaveLength(2)
		expect((writes[1] as { edits: unknown[] }).edits).toEqual([{ row: 'r1', field: 'name', value: 'row 1' }])
		expect(s.cell('r1', 'name').value).toBe('row 1')
	})

	it('patches a held row in place when the change cannot move it', async () => {
		const { s, asked } = setup()
		s.want(0, 40)
		await tick()
		const n = asked.length
		expect(s.applyChanges([{ row: 'r2', op: 'put', fields: { name: 'two' } }])).toBe(false)
		expect(s.cell('r2', 'name').value).toBe('two')
		await tick()
		expect(asked.length).toBe(n)
	})

	it('asks the view again, keeping its rows, when a change could move them', async () => {
		const { s, src, asked } = setup()
		s.want(0, 40)
		s.setQuery(Q({ sorts: [{ field: 'n', dir: 'desc' }] }))
		await tick()
		await tick()
		expect(s.rowAt(0)).toBe('r299')
		const n = asked.length
		src.write([{ row: 'r5', field: 'n', value: 1000 }])
		expect(s.applyChanges([{ row: 'r5', op: 'put', fields: { n: 1000 } }])).toBe(true)
		// Still drawn while it's asked again.
		expect(s.rowAt(0)).toBe('r299')
		await tick()
		await tick()
		expect(asked.length).toBe(n + 1)
		expect(asked[n].count).toBe(true)
		expect(s.rowAt(0)).toBe('r5')
	})

	it('a delete or a row it does not hold changes the count: asked again', async () => {
		const { s, src } = setup()
		s.want(0, 40)
		await tick()
		src.removeRows(['r0'])
		expect(s.applyChanges([{ row: 'r0', op: 'del' }])).toBe(true)
		await tick()
		await tick()
		expect(s.total).toBe(299)
		const id = src.addRow()
		expect(s.applyChanges([{ row: id, op: 'put', fields: { name: 'new' } }])).toBe(true)
		await tick()
		await tick()
		expect(s.total).toBe(300)
	})

	it('a change that comes while a window is on its way wins over that window', async () => {
		const { src } = setup()
		let release!: () => void
		const gate = new Promise<void>((r) => (release = r))
		const slow = new QuerySource('x', FIELDS, { query: async (req) => { const a = answerFromSource(src, req); await gate; return a } }, { pageSize: 50, prefetch: 0 })
		slow.want(0, 40)
		slow.setQuery(Q())
		await tick()
		// The answer was made before the change; the change comes first.
		slow.applyChanges([{ row: 'r4', op: 'put', fields: { name: 'four' } }])
		release()
		await tick()
		await tick()
		expect(slow.cell('r4', 'name').value).toBe('four')
		expect(slow.cell('r5', 'name').value).toBe('row 5')
	})

	it('refreshBodies swaps in a page that changed elsewhere, and leaves one that did not', async () => {
		const bodies: Record<string, unknown> = { r1: { type: 'doc', v: 1 } }
		const src = new MemorySource(structuredClone(FIELDS), [{ id: 'r1', values: { name: 'one', n: 1 } }], { raw: true })
		let asks = 0
		const s = new QuerySource('x', FIELDS, {
			query: async (req) => answerFromSource(src, req),
			records: async (req) => (asks++, { rows: req.ids.map((id) => ({ id, values: { name: 'one', n: 1 } })), labels: {}, bodies: req.body ? Object.fromEntries(req.ids.map((id) => [id, bodies[id] ?? null])) : undefined }),
		})
		expect(s.bodyLoaded('r1')).toBe(false)
		await tick()
		await tick()
		expect(s.body('r1')).toEqual({ type: 'doc', v: 1 })
		s.refreshBodies()
		await tick()
		expect(s.bodyLoaded('r1')).toBe(true)
		bodies.r1 = { type: 'doc', v: 2 }
		s.refreshBodies(['r1'])
		await tick()
		// Gone for a moment, so an editor that read the old page draws again.
		expect(s.bodyLoaded('r1')).toBe(false)
		await tick()
		expect(s.body('r1')).toEqual({ type: 'doc', v: 2 })
		expect(asks).toBeGreaterThanOrEqual(3)
	})

	it('a remembered view state the change could move is asked again when shown', async () => {
		const { s, asked } = setup()
		s.want(0, 40)
		s.setQuery(Q({ search: 'row 1' }))
		await tick()
		s.setQuery(Q())
		await tick()
		s.applyChanges([{ row: 'r1', op: 'put', fields: { name: 'renamed' } }])
		const n = asked.length
		s.setQuery(Q({ search: 'row 1' }))
		await tick()
		expect(asked.length).toBe(n + 1)
	})
})

describe('QuerySource with its own row cache (`rows`)', () => {
	it('keeps window rows, outside changes and evictions in the cache given, and asks it to track each cell read', async () => {
		const src = new MemorySource(structuredClone(FIELDS), Array.from({ length: 300 }, (_, i) => ({ id: `r${i}`, values: { name: `row ${i}`, n: i } })), { raw: true })
		const map = new Map<string, Record<string, Value>>()
		const tracked: string[] = []
		const rows = {
			get: (r: string) => map.get(r),
			set: (r: string, v: Record<string, Value>) => map.set(r, v),
			has: (r: string) => map.has(r),
			delete: (r: string) => map.delete(r),
			keys: () => [...map.keys()],
			get size() {
				return map.size
			},
			track: (r: string, f: string) => tracked.push(`${r}.${f}`),
		}
		const s = new QuerySource('x', FIELDS, { query: async (req) => answerFromSource(src, req) }, { pageSize: 50, prefetch: 0, maxPages: 3, cache: 0, rows })
		s.want(0, 40)
		await tick()
		expect(map.get('r3')).toEqual({ name: 'row 3', n: 3 })
		expect(s.cell('r3', 'n').value).toBe(3)
		expect(tracked).toEqual(['r3.n'])
		// The app's store changes a row: the source reads it from there.
		map.set('r3', { name: 'row 3', n: 33 })
		expect(s.cell('r3', 'n').value).toBe(33)
		s.applyChanges([{ row: 'r4', op: 'put', fields: { n: 44 } }])
		expect(map.get('r4')?.n).toBe(44)
		s.applyChanges([{ row: 'r5', op: 'del' }])
		expect(map.has('r5')).toBe(false)
		expect(s.valuesHeld).toBe(map.size)
	})
})
