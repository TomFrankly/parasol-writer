// loadRows reads files of rows (newline-delimited JSON, an array, { rows } or { columns }), checks
// each against its SHA-256 when given one, and puts the rows into a source in parts, the source
// `loading` until the last is in.
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { MemoryRow } from '../sources/memory.svelte'
import { loadRows, parseJsonRows, parseNdjsonLines, sha256Hex, type RowSink } from './load-rows'

const rows = (n: number, from = 0): MemoryRow[] => Array.from({ length: n }, (_, i) => ({ id: `r${from + i + 1}`, values: { name: `Row ${from + i + 1}` } }))
const ndjson = (list: MemoryRow[]) => list.map((r) => JSON.stringify(r)).join('\n')

/** A source that notes what it's told: each part, and whether it was loading as each came. */
function sink(had: MemoryRow[] = []) {
	const parts: MemoryRow[][] = []
	const s: RowSink & { parts: MemoryRow[][]; rows: string[]; seen: { loading: boolean; total: number | null | undefined }[] } = {
		loading: false,
		total: null,
		error: null,
		rows: had.map((r) => r.id),
		parts,
		seen: [],
		put(r) {
			parts.push(r)
			this.rows = [...this.rows, ...r.map((x) => x.id)]
			this.seen.push({ loading: this.loading, total: this.total })
		},
	}
	return s
}

function serve(files: Record<string, string>) {
	vi.stubGlobal('fetch', async (url: string) => {
		const path = new URL(url).pathname
		return path in files ? new Response(files[path]) : new Response('', { status: 404 })
	})
}

afterEach(() => vi.unstubAllGlobals())

/**
 * performance.now() moved on only by what a part costs the view, as a busy-wait for that long would
 * move it, without the wait: what each part costs is then exactly what the test says. The real time
 * between doesn't move it, as other tests beside it on a busy machine stall a part at random.
 */
function slowClock() {
	const start = performance.now()
	let ahead = 0
	const spy = vi.spyOn(performance, 'now').mockImplementation((): number => start + ahead)
	return {
		spend: (ms: number): void => {
			ahead += ms
		},
		restore: (): void => spy.mockRestore(),
	}
}

describe('parsing rows', () => {
	it('reads every way a file of rows is written', () => {
		const want = rows(3)
		expect(parseNdjsonLines(ndjson(want).split('\n').concat(''))).toEqual(want)
		expect(parseJsonRows(JSON.stringify(want))).toEqual(want)
		expect(parseJsonRows(JSON.stringify({ rows: want }))).toEqual(want)
		expect(parseJsonRows(JSON.stringify({ columns: { id: ['r1', 'r2', 'r3'], name: ['Row 1', 'Row 2', 'Row 3'] }, count: 3 }))).toEqual(want)
		// A flat row: its id, and every other key a value.
		expect(parseJsonRows('[{"id":"r1","name":"Row 1"}]')).toEqual([want[0]])
	})
})

describe('loadRows', () => {
	it('puts every row in, file by file, loading until the last part', async () => {
		serve({ '/a.ndjson': ndjson(rows(1200)), '/b.json': JSON.stringify(rows(800, 1200)) })
		const s = sink()
		const n = await loadRows(s, [{ url: '/a.ndjson', rows: 1200 }, { url: '/b.json', rows: 800 }], { worker: false })
		expect(n).toBe(2000)
		expect(s.parts.flat().map((r) => r.id)).toEqual(rows(2000).map((r) => r.id))
		expect(s.parts.length).toBeGreaterThan(1)
		expect(s.seen.every((x) => x.loading && x.total === 2000)).toBe(true)
		expect(s.loading).toBe(false)
		expect(s.total).toBeNull()
	})

	it('takes larger parts, not smaller, when each costs the view more than a part should whatever its size', async () => {
		// A view whose answer to each part costs 30 ms however few rows came (one worked out over every
		// row): smaller parts would only pay it more often, and the load would cost far more than at once.
		serve({ '/a.ndjson': ndjson(rows(20_000)) })
		const s = sink()
		const put = s.put.bind(s)
		s.put = (r) => {
			const until = performance.now() + 30
			while (performance.now() < until);
			put(r)
		}
		await loadRows(s, [{ url: '/a.ndjson', rows: 20_000 }], { worker: false })
		expect(s.parts.flat()).toHaveLength(20_000)
		const sizes = s.parts.map((p) => p.length)
		// A few parts sized for their rows first (a busy machine makes what they cost vary), then
		// larger: a few dozen parts at most, where 100-row parts took 200.
		expect(s.parts.length, sizes.join(', ')).toBeLessThanOrEqual(30)
		expect(Math.max(...sizes), sizes.join(', ')).toBeGreaterThanOrEqual(2000)
	})

	it('keeps parts to a few milliseconds when they cost for their rows, not whatever their size', async () => {
		// A view whose answer costs 16 ms a part and 0.03 ms a row (sorting the part in), on a clock that
		// cost moves on, so a busy machine can't make a part look dearer than it is: larger parts
		// only cost more for their rows, so none should near a long task, however much the last ones cost.
		serve({ '/a.ndjson': ndjson(rows(20_000)) })
		const s = sink()
		const put = s.put.bind(s)
		const spent: number[] = []
		const clock = slowClock()
		s.put = (r) => {
			const cost = 16 + 0.03 * r.length
			clock.spend(cost)
			put(r)
			// What the part costs the view, not the real time around it: a busy machine running other
			// tests stalls it at random, which says nothing about how the part was sized.
			spent.push(cost)
		}
		await loadRows(s, [{ url: '/a.ndjson', rows: 20_000 }], { worker: false }).finally(clock.restore)
		expect(s.parts.flat()).toHaveLength(20_000)
		expect(Math.max(...spent), s.parts.map((p) => p.length).join(', ')).toBeLessThan(45)
	})

	it('takes few parts when each costs the view nearly what a part should, whatever its size', async () => {
		// 22 ms a part and next to nothing a row (the view's answer over every row): smaller parts
		// would save nothing and pay the 22 ms again each, so the parts grow and stay under a long task.
		serve({ '/a.ndjson': ndjson(rows(40_000)) })
		const s = sink()
		const put = s.put.bind(s)
		const spent: number[] = []
		const clock = slowClock()
		s.put = (r) => {
			const cost = 22 + 0.0005 * r.length
			clock.spend(cost)
			put(r)
			// What the part costs the view, not the real time around it: a busy machine running other
			// tests stalls it at random, which says nothing about how the part was sized.
			spent.push(cost)
		}
		await loadRows(s, [{ url: '/a.ndjson', rows: 40_000 }], { worker: false }).finally(clock.restore)
		expect(s.parts.flat()).toHaveLength(40_000)
		expect(s.parts.length, s.parts.map((p) => p.length).join(', ')).toBeLessThanOrEqual(20)
		expect(Math.max(...spent)).toBeLessThan(45)
	})

	it('takes fewer parts, never more, as what a part costs whatever its size goes up: no cliff', async () => {
		// More cost per part, however few rows, means fewer, bigger parts, never a sudden shrink to
		// small parts each paying it again (34 ms a part once took 167 parts, 37 ms 18).
		const ROWS = 60_000
		serve({ '/a.ndjson': ndjson(rows(ROWS)) })
		const got: { fixed: number; parts: number; took: number; most: number }[] = []
		for (const fixed of [0, 8, 16, 22, 26, 30, 34, 38, 46, 60]) {
			const s = sink()
			const put = s.put.bind(s)
			let most = 0
			const clock = slowClock()
			s.put = (r) => {
				const cost = fixed + 0.0005 * r.length
				clock.spend(cost)
				put(r)
				most = Math.max(most, cost)
			}
			const t0 = performance.now()
			try {
				await loadRows(s, [{ url: '/a.ndjson', rows: ROWS }], { worker: false })
				got.push({ fixed, parts: s.parts.length, took: Math.round(performance.now() - t0), most: Math.round(most) })
			} finally {
				clock.restore()
			}
		}
		const said = got.map((g) => `${g.fixed} ms: ${g.parts} parts, ${g.took} ms, largest ${g.most} ms`).join('; ')
		for (let k = 1; k < got.length; k++) {
			// A few parts' leeway for the first parts and timing; past that, never more parts for a dearer part.
			expect(got[k].parts, said).toBeLessThanOrEqual(got[k - 1].parts + 4)
			// And the load's time goes up with the fixed cost, by about its parts times the step, not a jump.
			expect(got[k].took, said).toBeLessThanOrEqual(1.5 * got[k - 1].took + 200)
		}
		for (const g of got) {
			// The load costs about its parts' fixed cost plus its rows' (and a frame's wait each): no cliff.
			expect(g.parts, said).toBeLessThanOrEqual(30)
			// Under a long task's 50 ms wherever the fixed cost leaves room (it can't past about 38 ms).
			if (g.fixed <= 34) expect(g.most, said).toBeLessThan(50)
		}
	}, 60_000)

	it("sizes parts by their own task, not by the frame that draws them after", async () => {
		// A slow machine: each part costs 10 ms and 0.003 ms a row, and the frame that draws it 80 ms. The
		// frame lands before the next timer after every other part (as a browser draws when a frame is
		// due), so a part measured to the next timer cost 10 ms one time and 90 ms the next.
		const ROWS = 60_000
		serve({ '/a.ndjson': ndjson(rows(ROWS)) })
		const clock = slowClock()
		const waiting: FrameRequestCallback[] = []
		let due = false
		let drawn = false
		const frame = () => {
			due = false
			for (const cb of waiting.splice(0)) cb(performance.now())
			if (drawn) clock.spend(80)
			drawn = false
		}
		const ask = () => {
			if (!due) (due = true), setTimeout(frame, 0)
		}
		vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => (waiting.push(cb), ask(), 0))
		const s = sink()
		const put = s.put.bind(s)
		const own: number[] = []
		s.put = (r) => {
			const t0 = performance.now()
			clock.spend(10 + 0.003 * r.length)
			put(r)
			own.push(performance.now() - t0)
			drawn = true
			if (own.length % 2) ask()
		}
		try {
			await loadRows(s, [{ url: '/a.ndjson', rows: ROWS }], { worker: false })
		} finally {
			clock.restore()
		}
		expect(s.parts.flat()).toHaveLength(ROWS)
		// Measured with its drawing one time in two, each part looked many times dearer than the one
		// before: the next was halved, again and again, to the fewest rows, each drawn again.
		const said = s.parts.map((p, i) => `${p.length}: ${Math.round(own[i])} ms`).join(', ')
		expect(s.parts.length, said).toBeLessThanOrEqual(30)
	})

	it('takes the next part half as big, not a few rows, after one part that cost far more than those before', async () => {
		// A view whose answer costs 16 ms a part and 0.01 ms a row, but 300 ms once (a column drawn afresh).
		serve({ '/a.ndjson': ndjson(rows(40_000)) })
		const s = sink()
		const put = s.put.bind(s)
		let n = 0
		s.put = (r) => {
			n += r.length
			const until = performance.now() + 16 + 0.01 * r.length + (n > 8000 && n - r.length <= 8000 ? 300 : 0)
			while (performance.now() < until);
			put(r)
		}
		await loadRows(s, [{ url: '/a.ndjson', rows: 40_000 }], { worker: false })
		const sizes = s.parts.map((p) => p.length)
		const at = sizes.findIndex((_, k) => sizes.slice(0, k + 1).reduce((a, b) => a + b, 0) > 8000)
		expect(sizes.flat().length).toBeGreaterThan(at + 1)
		expect(sizes[at + 1], sizes.join(', ')).toBeGreaterThanOrEqual(Math.floor(sizes[at] / 2))
	})

	it('hands on no row from a file whose SHA-256 is not the one given', async () => {
		const text = ndjson(rows(10))
		serve({ '/a.ndjson': text })
		const right = await sha256Hex(new TextEncoder().encode(text))
		const ok = sink()
		expect(await loadRows(ok, { url: '/a.ndjson', sha256: right }, { worker: false })).toBe(10)
		const bad = sink()
		await expect(loadRows(bad, { url: '/a.ndjson', sha256: '0'.repeat(64) }, { worker: false })).rejects.toThrow("doesn't match its SHA-256")
		expect(bad.parts).toEqual([])
		expect(bad.loading).toBe(false)
	})

	it('stops when asked, the rows in so far kept, and the source says it stopped', async () => {
		serve({ '/a.ndjson': ndjson(rows(5000)) })
		const s = sink()
		const stop = new AbortController()
		const load = loadRows(s, '/a.ndjson', { worker: false, signal: stop.signal, prepare: (r) => (stop.abort(), r) })
		await expect(load).rejects.toThrow()
		expect(s.parts.flat().length).toBeLessThan(5000)
		expect(s.loading).toBe(false)
		expect(s.error).toMatch(/^Loading stopped after [\d,]+ rows$/)
	})

	it('starts nothing for a signal stopped already, in a worker as on the page', async () => {
		serve({ '/a.ndjson': ndjson(rows(10)) })
		const made = vi.fn()
		vi.stubGlobal('Worker', class { constructor() { made() } })
		for (const worker of [true, false]) {
			const s = sink()
			const stop = new AbortController()
			stop.abort(new Error('Not now'))
			await expect(loadRows(s, '/a.ndjson', { worker, signal: stop.signal })).rejects.toThrow('Not now')
			expect(s.parts).toEqual([])
			expect(s.loading).toBe(false)
		}
		expect(made).not.toHaveBeenCalled()
	})

	it('says when a file is missing, in the source for the views to show', async () => {
		serve({})
		const s = sink()
		await expect(loadRows(s, '/gone.ndjson', { worker: false })).rejects.toThrow("Couldn't load")
		expect(s.error).toMatch(/^Some rows didn't load: Couldn't load/)
	})

	it('counts the rows in already in the total', async () => {
		serve({ '/a.ndjson': ndjson(rows(300, 50)) })
		const s = sink(rows(50))
		await loadRows(s, { url: '/a.ndjson', rows: 300 }, { worker: false })
		expect(s.seen.every((x) => x.total === 350)).toBe(true)
	})

	it('adds up two loads into one source at once, loading until both are in', async () => {
		serve({ '/a.ndjson': ndjson(rows(1500)), '/b.ndjson': ndjson(rows(400, 1500)) })
		const s = sink()
		const a = loadRows(s, { url: '/a.ndjson', rows: 1500 }, { worker: false })
		const b = loadRows(s, { url: '/b.ndjson', rows: 400 }, { worker: false })
		expect(s.total).toBe(1900)
		const [na, nb] = await Promise.all([a, b])
		expect(na + nb).toBe(1900)
		expect(s.parts.flat().length).toBe(1900)
		// Loading the whole time: one load ending doesn't end the other's.
		expect(s.seen.every((x) => x.loading && x.total === 1900)).toBe(true)
		expect(s.loading).toBe(false)
		expect(s.total).toBeNull()
	})

	it("reads on the page when the worker doesn't start", async () => {
		serve({ '/a.ndjson': ndjson(rows(700)) })
		vi.stubGlobal(
			'Worker',
			class {
				onerror: ((e: Partial<ErrorEvent>) => void) | null = null
				onmessage: unknown = null
				postMessage() {
					// A blocked script: an error and no message.
					setTimeout(() => this.onerror?.({ message: '' }), 0)
				}
				terminate() {}
			},
		)
		const s = sink()
		expect(await loadRows(s, '/a.ndjson')).toBe(700)
		expect(s.parts.flat().length).toBe(700)
		expect(s.error).toBeNull()
	})

	it('goes on while the tab is hidden, which draws no frames', async () => {
		serve({ '/a.ndjson': ndjson(rows(3000)) })
		vi.stubGlobal('requestAnimationFrame', () => 0)
		vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
		const s = sink()
		expect(await loadRows(s, '/a.ndjson', { worker: false })).toBe(3000)
		vi.restoreAllMocks()
	})
})
