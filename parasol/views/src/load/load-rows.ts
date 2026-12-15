/**
 * Fills a source with the rows in one or more files, in parts, without holding up the page: the
 * files are fetched, checked and parsed in a worker, and their rows go into the source a part at a
 * time, each part sized to take a few milliseconds, so the view draws the first rows at once and
 * stays smooth to scroll, sort and type in while the rest come.
 *
 *   const source = new MemorySource(fields)
 *   await loadRows(source, [{ url: '/data/works.ndjson', sha256: '…', rows: 100_000 }])
 *
 * The source is any with `put` and the loading state (DataSource `loading`, `total`): MemorySource
 * is one. While the rows come the source says it's `loading`, and `total` is the rows to expect
 * when the files say (`rows`) or `total` is given; the views draw stand-ins for those not in yet.
 *
 * How to choose between holding every row, filling in parts and paging: docs/fast-apps.md, "Whole,
 * in parts, or by query". A Content-Security-Policy needs `worker-src 'self'` for the worker;
 * without it the rows are read on the page, a batch at a time.
 */
import type { MemoryRow } from '../sources/memory.svelte'
import { readRows, type RowFile } from './read-rows'
import type { FromWorker, ToWorker } from './read-rows.worker'

export type { RowFile } from './read-rows'
export { readRows, parseJsonRows, parseNdjsonLines, sha256Hex } from './read-rows'

/** A source rows go into in parts: MemorySource, or any with `put` and the loading state. */
export interface RowSink {
	/** Rows are still on their way (DataSource `loading`). */
	loading: boolean
	/** How many rows there will be, when known (DataSource `total`). */
	total?: number | null
	/** Why the rows stopped coming, if they did (DataSource `error`): set when a load fails or is stopped. */
	error?: string | null
	/** The rows in already, which `total` counts too. */
	readonly rows?: readonly unknown[]
	/** Adds rows after those in. */
	put(rows: MemoryRow[]): unknown
}

export interface LoadRowsOptions {
	/** How many rows the files hold; by default their `rows` added up, when every file says. */
	total?: number
	/** Turns each row as read into the row the source holds (on the page, as its part goes in). */
	prepare?: (row: MemoryRow) => MemoryRow
	/** Stops the load: the rows in so far stay, the source says it stopped, and the promise rejects with the signal's reason. */
	signal?: AbortSignal
	/** Read in a worker (the default where there is one); false reads on the page, a batch at a time. */
	worker?: boolean
}

/** How long a part should take to go in, past what any part costs: well inside a frame, leaving room for the rest. */
const PART_MS = 12
/** The most a part should take while what any part costs leaves PART_MS for rows under it: under a long task (50 ms), with room for a busy machine. */
const PART_MOST_MS = 36
/** The first part's rows: few, so the view draws something at once. */
const FIRST_PART = 500
/** The fewest and most rows a part holds, whatever the last one cost. */
const MIN_PART = 100
const MAX_PART = 20_000
/** The longest a part waits for a frame: a tab hidden meanwhile draws none, and the load goes on without. */
const FRAME_WAIT_MS = 250

const hidden = () => typeof document !== 'undefined' && document.hidden
/** The next frame, or a moment when the tab is hidden (it draws no frames, and the rows still go in). */
const nextFrame = () =>
	new Promise<void>((r) => {
		if (typeof requestAnimationFrame !== 'function' || hidden()) return void setTimeout(r, 0)
		const t = setTimeout(r, FRAME_WAIT_MS)
		requestAnimationFrame(() => {
			clearTimeout(t)
			r()
		})
	})
/**
 * What a part costs whatever its size: where the parts' costs against their rows meet no rows (a
 * straight line through them), or the least of them when they were all the fewest rows. Not the least
 * alone: larger parts cost more for their rows, and that isn't a cost smaller parts would save.
 */
function fixedCost(sizes: readonly number[], costs: readonly number[]): number {
	const n = sizes.length
	const least = Math.min(...costs)
	const ms = sizes.reduce((a, b) => a + b, 0) / n
	const mc = costs.reduce((a, b) => a + b, 0) / n
	let across = 0
	let spread = 0
	for (let i = 0; i < n; i++) (across += (sizes[i] - ms) * (costs[i] - mc)), (spread += (sizes[i] - ms) ** 2)
	// All one size: what they cost is all for their size only when they can't be smaller; otherwise
	// nothing says yet, and the parts are sized for their rows until they differ.
	if (!spread) return sizes.every((s) => s <= MIN_PART) ? least : 0
	if (across <= 0) return least
	return Math.max(0, Math.min(least, mc - (across / spread) * ms))
}
const afterTask = () => new Promise<void>((r) => setTimeout(r, 0))
/**
 * When the task that is running ends: the next task's start, or the next frame's where the page
 * draws first. Not after the frame: drawing the part is a task of its own, and a part sized by the
 * two together comes out too small on a slow machine, many more parts each drawn again.
 */
const taskEnd = () =>
	new Promise<number>((r) => {
		let done = false
		const end = () => {
			if (done) return
			done = true
			r(performance.now())
		}
		setTimeout(end, 0)
		if (typeof requestAnimationFrame === 'function' && !hidden()) requestAnimationFrame(end)
	})

function workerFor(): Worker | null {
	if (typeof Worker === 'undefined') return null
	try {
		return new Worker(new URL('./read-rows.worker.ts', import.meta.url), { type: 'module' })
	} catch {
		// Not allowed here (a Content-Security-Policy without worker-src 'self'): read on the page.
		return null
	}
}

/** The loads under way into each source, so two at once add up their rows and the last one to end ends `loading`. */
const underWay = new WeakMap<RowSink, { loads: number }>()

/**
 * Loads the rows in `files` into `into`, in parts, and resolves with how many there were once the
 * last part is in. The source is `loading` from the start until then, with `total` the rows in
 * already and those the files hold, when that's known; loads into the same source at once add up.
 * A problem, or the signal, stops it and rejects: the rows in so far stay, and the source's `error`
 * says what happened, which the views show.
 */
export async function loadRows(into: RowSink, files: string | RowFile | (string | RowFile)[], options: LoadRowsOptions = {}): Promise<number> {
	const signal = options.signal
	if (signal?.aborted) throw signal.reason
	const list = (Array.isArray(files) ? files : [files]).map((f): RowFile => {
		const file = typeof f === 'string' ? { url: f } : f
		return { ...file, url: typeof location === 'undefined' ? file.url : new URL(file.url, location.href).href }
	})
	const counted = list.every((f) => typeof f.rows === 'number') ? list.reduce((n, f) => n + f.rows!, 0) : null
	const expected = options.total ?? counted
	let state = underWay.get(into)
	if (!state) underWay.set(into, (state = { loads: 0 }))
	const first = state.loads === 0
	state.loads++
	// The rows to expect: those in already (or already expected, by a load under way) and these.
	const before = first ? (into.rows?.length ?? 0) : into.total
	into.total = expected === null || before === null || before === undefined ? null : before + expected
	if (first) into.error = null
	into.loading = true

	const queue: MemoryRow[][] = []
	let read = false
	let problem: unknown = null
	let wake: (() => void) | null = null
	const arrived = () => {
		wake?.()
		wake = null
	}
	const take = (rows: MemoryRow[]) => {
		queue.push(rows)
		arrived()
	}
	const fail = (err: unknown) => {
		problem ??= err
		arrived()
	}
	const onPage = () =>
		readRows(list, take, signal).then(
			() => ((read = true), arrived()),
			fail,
		)
	let worker = options.worker === false ? null : workerFor()
	const stop = () => {
		worker?.terminate()
		fail(signal?.reason ?? new Error('Stopped'))
	}
	signal?.addEventListener('abort', stop, { once: true })
	if (worker) {
		let heard = false
		worker.onmessage = (e: MessageEvent<FromWorker>) => {
			heard = true
			const m = e.data
			if ('rows' in m) take(m.rows as MemoryRow[])
			else if ('error' in m) fail(new Error(m.error))
			else (read = true), arrived()
		}
		worker.onerror = (e) => {
			if (heard) return fail(new Error(e.message || 'The worker reading the rows failed'))
			// The worker didn't start (module workers unsupported, or a policy that blocks its script): read on the page.
			e.preventDefault?.()
			worker?.terminate()
			worker = null
			void onPage()
		}
		worker.postMessage({ files: list } satisfies ToWorker)
	} else void onPage()

	let count = 0
	let size = FIRST_PART
	/** What the last few parts cost, and their rows: the least of them is about what a part costs whatever its size (the view's answer over every row, drawing the rows that changed). */
	const costs: number[] = []
	const sizes: number[] = []
	try {
		for (;;) {
			if (problem) throw problem
			if (!queue.length) {
				if (read) break
				await new Promise<void>((r) => (wake = r))
				continue
			}
			// One part a frame, put in after the frame is drawn, in a task of its own: the part and the
			// view's answer to it, then the drawing of it in the next frame, rather than both in one.
			await nextFrame()
			const frame = performance.now()
			await afterTask()
			// Drawing the last part took long (rows sorted in on screen, scrolled down a sorted view):
			// as long again before the next, so the page draws and answers in between.
			const drawn = count && !hidden() ? performance.now() - frame : 0
			if (drawn > PART_MS) await new Promise((r) => setTimeout(r, drawn))
			if (problem) throw problem
			// A hidden tab draws nothing: the rows go in as fast as they come.
			const most = hidden() ? MAX_PART : size
			const part: MemoryRow[] = []
			while (queue.length && part.length < most) {
				const head = queue[0]
				const room = most - part.length
				if (head.length <= room) part.push(...queue.shift()!)
				else (part.push(...head.slice(0, room)), (queue[0] = head.slice(room)))
			}
			const t0 = performance.now()
			into.put(options.prepare ? part.map(options.prepare) : part)
			// What the part cost the page: putting it in, and the view working out its answer.
			const spent = Math.max(1, (await taskEnd()) - t0)
			count += part.length
			// One part costing far more than the part before, whatever its size (a column the view draws
			// afresh, a group's first rows): the next is half as big, not sized by it. Sized by it, the parts
			// would shrink to a few rows each, every one paying what any part costs, and take many times as long.
			const spike = most === size && spent > 2 * PART_MOST_MS && costs.length > 0 && spent > 4 * costs[costs.length - 1]
			if (spike) size = Math.max(MIN_PART, Math.round(part.length / 2))
			// The first part pays for the view's first drawing too, which no part after it does: the next
			// is as big, and the parts are sized from what that one costs.
			else if (count === part.length) size = part.length
			else if (most === size) {
				costs.push(spent)
				sizes.push(part.length)
				if (costs.length > 8) (costs.shift(), sizes.shift())
				// What a part costs whatever its size (fixedCost), and what each of its rows costs past that.
				const fixed = fixedCost(sizes, costs)
				const perRow = Math.max(0, spent - fixed) / part.length
				// What a part costs whatever its size leaves less than PART_MS for rows under PART_MOST_MS:
				// smaller parts would pay it more often. Twice the rows each time instead, until the rows
				// cost PART_MS past it, so a part costs at most that cost and PART_MS.
				if (fixed + PART_MS > PART_MOST_MS) size = Math.round(Math.min(MAX_PART, 2 * part.length, Math.max(part.length, (part.length * PART_MS) / Math.max(1, spent - fixed))))
				else {
					// Past the fixed cost, not the whole: else a costly view shrinks parts to the fewest rows.
					const aim = Math.min(PART_MOST_MS, Math.max(fixed + PART_MS, 2 * fixed))
					const fits = perRow > 0 ? (aim - fixed) / perRow : Infinity
					size = Math.round(Math.min(MAX_PART, 2 * part.length, Math.max(MIN_PART, fits)))
				}
			}
		}
	} catch (err) {
		// The rows this load won't bring aren't to come any more.
		if (typeof into.total === 'number' && expected !== null) into.total = Math.max(0, into.total - Math.max(0, expected - count))
		const aborted = signal?.aborted && err === signal.reason
		into.error = aborted ? `Loading stopped after ${count.toLocaleString()} ${count === 1 ? 'row' : 'rows'}` : `Some rows didn't load: ${err instanceof Error ? err.message : String(err)}`
		throw err
	} finally {
		signal?.removeEventListener('abort', stop)
		worker?.terminate()
		state.loads--
		if (!state.loads) {
			underWay.delete(into)
			into.loading = false
			// Every row is in: the count is the rows' own again, and follows any added or deleted.
			into.total = null
		}
	}
	return count
}
