// A random person: they type, delete, undo, hide the tab, close it and come back, while the store answers late, fails, takes
// a save whose answer never comes, or refuses one thing of many, and the browser's storage fills up. Whatever they did last
// must be there at the end, or kept as a copy, unless closing asked first. Each run is made from a seed; one that fails is
// cut down to the fewest steps that still fail, and printed with its seed (`SEED=123 RUNS=1` runs that one again;
// `RUNS=5000` looks further).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { changeTime, KeptCopies, saveQueue, SaveRefused, type Change, type SaveQueue } from '@parasolui/ui/unsaved'
import { MemorySource, type MemoryRow } from './memory.svelte'
import { persistSource, type PersistedSource, type SourceStore } from './persist.svelte'
import { QuerySource, type QueryTransport } from './query.svelte'
import type { Edit, Field, Value } from '../core/model'

const env = (name: string, or: number) => Number((globalThis as unknown as { process: { env: Record<string, string | undefined> } }).process.env[name] ?? or)
const SEED = env('SEED', 1)
const RUNS = env('RUNS', 150)

const random = (seed: number) => () => {
	seed = (seed + 0x6d2b79f5) | 0
	let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
	t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
	return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}
type Step = { do: string; n: number }
/** Runs `check` over many random lists of steps (each kind as likely as its weight) and throws the shortest failing one. */
async function explore(kinds: Record<string, number>, check: (steps: Step[]) => Promise<string | null>) {
	const bag = Object.entries(kinds).flatMap(([k, w]) => Array<string>(w).fill(k))
	for (let seed = SEED; seed < SEED + RUNS; seed++) {
		const r = random(seed)
		let steps: Step[] = Array.from({ length: 5 + Math.floor(r() * 30) }, () => ({ do: bag[Math.floor(r() * bag.length)], n: Math.floor(r() * 1000) }))
		let wrong = await check(steps)
		if (!wrong) continue
		for (let i = 0; i < steps.length; ) {
			const fewer = steps.filter((_, k) => k !== i)
			const still = await check(fewer)
			if (still) [steps, wrong, i] = [fewer, still, 0]
			else i++
		}
		throw new Error(`seed ${seed}: ${wrong}\n  ${steps.map((s) => `${s.do} ${s.n}`).join('\n  ')}`)
	}
}

/** How the store answers now. `lost`: it takes the save, but the answer never comes. */
type Mood = 'ok' | 'fail' | 'dead' | 'lost'
const never = () => new Promise<never>(() => {})
const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms)
const copy = <T>(v: T): T => JSON.parse(JSON.stringify(v))
const hide = () => {
	const spy = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
	document.dispatchEvent(new Event('visibilitychange'))
	spy.mockRestore()
}
/** Anything with "bad" in it is refused, with all it came with. */
const refuse = (sent: unknown) => {
	if (JSON.stringify(sent).includes('bad')) throw new SaveRefused('Not that one')
}
let isFull = false
/** Closes the tab: its events, `stop`, and nothing of it runs any more. True when the browser asked first. `atOnce`: what it still sends doesn't get there. */
const closing = async (p: { stop(): void; copies: KeptCopies }, atOnce = false) => {
	const e = new Event('beforeunload', { cancelable: true })
	window.dispatchEvent(e)
	window.dispatchEvent(new Event('pagehide'))
	if (atOnce) tab++
	p.stop()
	await pass(0)
	tab++
	vi.clearAllTimers()
	// A copy only this tab had is gone with it: let go of here with storage put back as it was.
	const was = Object.entries(localStorage)
	p.copies.discard()
	localStorage.clear()
	const room = isFull
	isFull = false
	for (const [k, v] of was) localStorage.setItem(k, v)
	isFull = room
	return e.defaultPrevented
}
const isKept = (text: string) => new KeptCopies('k').list.some((c) => JSON.stringify(c.value).includes(`"${text}"`))
const MOODS: Record<string, Mood> = { works: 'ok', fails: 'fail', hangs: 'dead', answerLost: 'lost' }

beforeEach(() => {
	localStorage.clear()
	vi.useFakeTimers()
	vi.setSystemTime(new Date('2030-01-01T12:00:00Z'))
	vi.spyOn(console, 'error').mockImplementation(() => {})
	const set = Storage.prototype.setItem
	vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, k: string, v: string) {
		// (Full storage still takes a shorter text in place of a longer one.)
		if (isFull && v.length > (this.getItem(k)?.length ?? -1)) throw new DOMException('full', 'QuotaExceededError')
		set.call(this, k, v)
	})
})
afterEach(() => {
	vi.restoreAllMocks()
	vi.useRealTimers()
})
const fresh = () => ((isFull = false), localStorage.clear(), vi.clearAllTimers())
/** The tab open now: what an earlier one sent and hadn't landed never does, unless `late`, when it lands as the next visit goes on. */
let tab = 0
/** Steps with a browser that runs out of room, and something typed that the server refuses. */
const FULL = { full: 1, room: 1 }
const REFUSED = { bad: 2 }

const PERSON = { type: 8, remove: 1, wait: 5, hide: 1, close: 2, works: 2 }

describe('saveQueue', () => {
	const check = async (steps: Step[]) => {
		fresh()
		const table = new Map<string, { value: unknown; at: number }>()
		let mood: Mood = 'ok'
		let slow = 0
		const save = (mine: number) => async (changes: Change[], left: boolean) => {
			if (mine !== tab) return never()
			const sent = copy(changes)
			const now = mood
			if (slow) await pass0(slow)
			if (mine !== tab) return never()
			if (now === 'dead') return never()
			if (now === 'fail') throw new Error('no')
			refuse(sent)
			for (const c of sent) if (!left || c.at > (table.get(c.id)?.at ?? 0)) table.set(c.id, { value: c.value, at: c.at })
			if (now === 'lost') return never()
		}
		const pass0 = (ms: number) => new Promise((r) => setTimeout(r, ms))
		const visit = (): SaveQueue<string> => saveQueue<string>({ key: 'k', save: save(++tab), saveAfter: 300 })
		const last = new Map<string, string | null>()
		/** When each was last changed: a thing deleted twice looks the same after the first. */
		const when = new Map<string, number>()
		const isThere = (id: string, v: string | null) => (v?.includes('bad') ? isKept(v) : (table.get(id)?.value ?? null) === v && (table.get(id)?.at ?? 0) >= when.get(id)!)
		const close = async (q: SaveQueue<string>) => {
			// Closed all the same: what wasn't kept anywhere yet is given up.
			if ((await closing(q)) && isFull) for (const [id, v] of last) if (!isThere(id, v)) last.delete(id)
		}
		let q = visit()
		await pass(0)
		let typed = 0
		for (const s of steps) {
			const id = `n${s.n % 3}`
			if (['type', 'bad', 'remove'].includes(s.do)) when.set(id, changeTime())
			if (s.do === 'type') (last.set(id, `${id} v${++typed}`), q.put(id, last.get(id)!))
			else if (s.do === 'bad') (last.set(id, `bad ${++typed}`), q.put(id, last.get(id)!))
			else if (s.do === 'full') isFull = true
			else if (s.do === 'room') isFull = false
			else if (s.do === 'remove') (last.set(id, null), q.remove(id))
			else if (s.do === 'wait') await pass(s.n)
			else if (s.do === 'hide') hide()
			else if (s.do === 'slow') slow = s.n
			else if (s.do === 'close') {
				await close(q)
				q = visit()
				await pass(0)
			} else mood = MOODS[s.do]
		}
		await close(q)
		mood = 'ok'
		slow = 0
		isFull = false
		const end = visit()
		await end.ready
		await close(end)
		for (const [id, v] of last) if (!isThere(id, v)) return `${id} is ${table.get(id)?.value}, last typed ${v}`
		return null
	}
	it('keeps the last thing typed, with a store that fails, hangs or loses its answer', () => explore({ ...PERSON, fails: 1, hangs: 1, answerLost: 1 }, check), 60_000)
	it('and with a slow store', () => explore({ ...PERSON, slow: 2, fails: 1 }, check), 60_000)
	it('and with a server that refuses some of it', () => explore({ ...PERSON, ...REFUSED, slow: 1, fails: 1, answerLost: 1 }, check), 60_000)
	it('and with no room in the browser', () => explore({ ...PERSON, ...REFUSED, ...FULL, slow: 1, fails: 1, hangs: 1 }, check), 60_000)
})

const FIELDS: Field[] = [
	{ id: 'name', name: 'Name', type: 'text', primary: true },
	{ id: 'n', name: 'N', type: 'number' },
]
const doc = (text: string) => ({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] })

describe('persistSource with a store', () => {
	const seed = (): MemoryRow[] => ['a', 'b', 'c'].map((id) => ({ id, values: { name: id } }))
	const check = async (steps: Step[]) => {
		fresh()
		let kept: string | null = null
		let mood: Mood = 'ok'
		let slow = 0
		const store = (mine: number): SourceStore => ({
			load: async () => (kept === null ? null : JSON.parse(kept)),
			save: async (_, stored) => {
				if (mine !== tab) return never()
				const json = JSON.stringify(stored)
				const now = mood
				if (slow) await new Promise((r) => setTimeout(r, slow))
				if (mine !== tab) return never()
				if (now === 'dead') return never()
				if (now === 'fail') throw new Error('no')
				kept = json
				if (now === 'lost') return never()
			},
		})
		const visit = async () => {
			const p = persistSource(new MemorySource(structuredClone(FIELDS), seed()), { key: 'k', store: store(++tab) })
			await p.ready
			return p
		}
		const look = (p: PersistedSource<MemorySource>) => JSON.stringify([p.source.data.map((r) => [r.id, r.values.name ?? null, r.values.n ?? null, p.source.body(r.id) ?? null]), p.source.fields.map((f) => [f.id, f.name])])
		const close = async (p: PersistedSource<MemorySource>) => (await closing(p)) && isFull
		let p = await visit()
		let typed = 0
		for (const s of steps) {
			const src = p.source
			const row = src.rows[s.n % Math.max(1, src.rows.length)]
			if (s.do === 'type' && row) {
				if (s.n % 2) src.write([{ row, field: s.n % 3 ? 'name' : 'n', value: s.n % 3 ? `v${++typed}` : ++typed }])
				else src.setBody(row, doc(`body ${++typed}`))
			} else if (s.do === 'remove' && row && src.rows.length > 1) src.removeRows([row])
			else if (s.do === 'add') src.write([{ row: src.addRow(), field: 'name', value: `new ${++typed}` }])
			else if (s.do === 'undo') src.undo()
			else if (s.do === 'redo') src.redo()
			else if (s.do === 'move' && row) src.moveRows([row], (s.n >> 2) % (src.rows.length + 1))
			else if (s.do === 'field') src.updateField('n', { name: `N${++typed}` })
			else if (s.do === 'wait') await pass(s.n)
			else if (s.do === 'hide') hide()
			else if (s.do === 'full') isFull = true
			else if (s.do === 'room') isFull = false
			else if (s.do === 'slow') slow = s.n
			else if (s.do === 'close') {
				const was = look(p)
				const gaveUp = await close(p)
				p = await visit()
				const got = look(p)
				if (got !== was && !gaveUp) {
					// (Left open, it would answer the next run's closing too.)
					await close(p)
					return `reopened as ${got}, was ${was}`
				}
			} else if (s.do in MOODS) mood = MOODS[s.do]
		}
		const was = look(p)
		const gaveUp = await close(p)
		mood = 'ok'
		slow = 0
		isFull = false
		const end = await visit()
		await end.flush()
		const got = look(end)
		await close(end)
		return got === was || gaveUp ? null : `ends as ${got}, was ${was}`
	}
	const acts = { ...PERSON, add: 2, undo: 1, redo: 1, move: 1, field: 1 }
	it('has everything back, with a store that fails, hangs or loses its answer', () => explore({ ...acts, fails: 1, hangs: 1, answerLost: 1 }, check), 60_000)
	it('and with a slow store', () => explore({ ...acts, slow: 2 }, check), 60_000)
	it('and with no room in the browser', () => explore({ ...acts, ...FULL, slow: 1, fails: 1, hangs: 1 }, check), 60_000)

	/** Two people type in the same pages: what either typed last over what they saw is in the page, or in a copy. */
	const shared = async (steps: Step[]) => {
		fresh()
		type Saved = { bodies: Record<string, unknown>; at: number; by: string }
		const first = { v: 1, fields: FIELDS, rows: seed(), bodies: Object.fromEntries(['a', 'b'].map((id) => [id, doc('first')])), at: 1, by: 'other' }
		let kept: string = JSON.stringify(first)
		let mood: Mood = 'ok'
		const visit = async () => {
			const mine = ++tab
			const store: SourceStore = {
				load: async () => (mine === tab ? JSON.parse(kept) : never()),
				save: async (_, stored) => {
					if (mine !== tab || mood === 'dead') return never()
					if (mood === 'fail') throw new Error('no')
					kept = JSON.stringify(stored)
				},
			}
			const p = persistSource(new MemorySource(structuredClone(FIELDS), seed()), { key: 'k', store })
			await p.ready
			return p
		}
		/** The texts that must be somewhere, by who typed them where. */
		const last = new Map<string, string>()
		const holds = (page: unknown, text: string | undefined) => JSON.stringify(page ?? null).includes(`"${text}"`)
		const isThere = (what: string, text: string) => holds((JSON.parse(kept) as Saved).bodies[what[0]], text) || isKept(text)
		const close = async (p: PersistedSource<MemorySource>) => {
			if ((await closing(p, true)) && isFull) for (const [what, text] of last) if (!isThere(what, text)) last.delete(what)
		}
		let p = await visit()
		let typed = 0
		for (const s of steps) {
			const row = s.n % 2 ? 'a' : 'b'
			const text = `v${++typed}`
			if (s.do === 'type') {
				if (holds(p.source.body(row), last.get(`${row} theirs`))) last.delete(`${row} theirs`)
				p.source.setBody(row, doc(text))
				last.set(`${row} mine`, text)
			} else if (s.do === 'other') {
				const now = JSON.parse(kept) as Saved
				if (holds(now.bodies[row], last.get(`${row} mine`))) last.delete(`${row} mine`)
				last.set(`${row} theirs`, text)
				kept = JSON.stringify({ ...now, bodies: { ...now.bodies, [row]: doc(text) }, at: Math.max(Date.now(), now.at + 1), by: 'other' })
			} else if (s.do === 'wait') await pass(s.n)
			else if (s.do === 'hide') hide()
			else if (s.do === 'full') isFull = true
			else if (s.do === 'room') isFull = false
			else if (s.do === 'close') {
				await close(p)
				p = await visit()
			} else if (s.do in MOODS) mood = MOODS[s.do]
		}
		await close(p)
		mood = 'ok'
		isFull = false
		const end = await visit()
		await end.flush()
		await close(end)
		for (const [what, text] of last) if (!isThere(what, text)) return `${what} is ${JSON.stringify((JSON.parse(kept) as Saved).bodies[what[0]])}, last typed ${text}`
		return null
	}
	it('keeps what two people typed in the same pages', () => explore({ ...PERSON, remove: 0, other: 4, fails: 1, hangs: 1 }, shared), 60_000)
	it('and with no room in the browser', () => explore({ ...PERSON, ...FULL, remove: 0, other: 4, fails: 1, hangs: 1 }, shared), 60_000)
})

describe('QuerySource with keepUnsaved', () => {
	const check = async (steps: Step[]) => {
		fresh()
		const rows = new Map<string, Record<string, Value>>([['a', { name: 'A' }], ['b', { name: 'B' }]])
		const bodies = new Map<string, unknown>()
		let mood: Mood = 'ok'
		let slow = 0
		const send = async (mine: number, sent: unknown, apply: () => void) => {
			if (mine !== tab) return never()
			const now = mood
			if (slow) await new Promise((r) => setTimeout(r, slow))
			if (mine !== tab) return never()
			if (now === 'dead') return never()
			if (now === 'fail') throw new Error('no')
			refuse(sent)
			apply()
			if (now === 'lost') return never()
		}
		const read = (ids: string[]) => ids.filter((id) => rows.has(id)).map((id) => ({ id, values: { ...rows.get(id) } }))
		const transport = (mine: number): QueryTransport => ({
			query: async () => ({ total: 2, windows: [{ rows: read(['a', 'b']) }], labels: {} }) as never,
			records: async ({ ids, body }) => ({ rows: read(ids), labels: {}, ...(body ? { bodies: Object.fromEntries(ids.map((id) => [id, copy(bodies.get(id) ?? null)])) } : {}) }),
			write: async ({ edits }) => {
				const sent = copy(edits) as Edit[]
				await send(mine, sent, () => sent.forEach((e) => rows.set(e.row, { ...rows.get(e.row), [e.field]: e.value ?? null })))
				return { rows: read([...new Set(sent.map((e) => e.row))]), labels: {} }
			},
			saveBody: async ({ row, doc }) => {
				const sent = copy(doc)
				await send(mine, sent, () => bodies.set(row, sent))
			},
		})
		const visit = async () => {
			const s = new QuerySource('app', structuredClone(FIELDS), transport(++tab), { keepUnsaved: 'k' })
			s.want(0, 10)
			await pass(0)
			const read = Promise.all([s.loadBody('a'), s.loadBody('b')])
			// (What was left is sent first, however long that takes: a person who waits for the page.)
			await pass(5000)
			await Promise.race([read, pass(5000)])
			return s
		}
		const last = new Map<string, string>()
		const now = (what: string) => JSON.stringify(what.startsWith('body') ? (bodies.get(what.at(-1)!) ?? null) : rows.get(what.at(-1)!)!.name)
		const isThere = (what: string, v: string) => (v.includes('bad') ? isKept(v) : now(what).includes(`"${v}"`))
		const close = async (s: QuerySource) => {
			if ((await closing(s)) && isFull) for (const [what, v] of last) if (!isThere(what, v)) last.delete(what)
		}
		let s = await visit()
		let typed = 0
		for (const step of steps) {
			const row = step.n % 2 ? 'a' : 'b'
			if (step.do === 'type' || step.do === 'bad') {
				// Nobody types in what isn't on screen yet.
				if (!s.has(row) || !s.bodyLoaded(row)) continue
				const v = `${step.do === 'bad' ? 'bad ' : 'v'}${++typed}`
				if (step.n % 5 === 0 && s.has('a') && s.has('b')) {
					// Both rows in one edit, the other one with a value that's fine.
					const other = row === 'a' ? 'b' : 'a'
					s.write([{ row, field: 'name', value: v }, { row: other, field: 'name', value: `${v}+`.replace('bad ', 'v') }])
					last.set(`name ${row}`, v).set(`name ${other}`, `${v}+`.replace('bad ', 'v'))
				} else if (step.n % 3) (s.setBody(row, doc(v)), last.set(`body ${row}`, v))
				else (s.write([{ row, field: 'name', value: v }]), last.set(`name ${row}`, v))
			} else if (step.do === 'wait') await pass(step.n)
			else if (step.do === 'hide') hide()
			else if (step.do === 'full') isFull = true
			else if (step.do === 'room') isFull = false
			else if (step.do === 'slow') slow = step.n
			else if (step.do === 'close') {
				await close(s)
				s = await visit()
			} else if (step.do in MOODS) mood = MOODS[step.do]
		}
		await close(s)
		mood = 'ok'
		slow = 0
		isFull = false
		await close(await visit())
		for (const [what, v] of last) if (!isThere(what, v)) return `${what} is ${now(what)}, last typed ${v}`
		return null
	}
	it('keeps the last thing typed, with a database that hangs or loses its answer', () => explore({ ...PERSON, remove: 0, hangs: 1, answerLost: 1 }, check), 60_000)
	it('and with one that fails', () => explore({ ...PERSON, remove: 0, fails: 1 }, check), 60_000)
	it('and with a slow one', () => explore({ ...PERSON, remove: 0, slow: 2 }, check), 60_000)
	it('and with one that refuses some of it', () => explore({ ...PERSON, ...REFUSED, remove: 0, slow: 1, fails: 1, answerLost: 1 }, check), 60_000)
	it('and with no room in the browser', () => explore({ ...PERSON, ...REFUSED, ...FULL, remove: 0, slow: 1, fails: 1, hangs: 1 }, check), 60_000)
})
