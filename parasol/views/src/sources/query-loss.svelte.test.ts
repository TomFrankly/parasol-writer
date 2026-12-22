// Ways `QuerySource` could lose what a person wrote. Each test says what must survive; one that fails is a real loss.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { QuerySource, type QuerySourceOptions, type QueryTransport } from './query.svelte'
import type { Edit, Field, Value } from '../core/model'

const FIELDS: Field[] = [
	{ id: 'name', name: 'Name', type: 'text', primary: true },
	{ id: 'tags', name: 'Tags', type: 'multi', options: ['x', 'y', 'z'].map((id) => ({ id, label: id, hue: 'gray' as const })) },
]
const doc = (text: string) => ({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] })
const copy = <T>(v: T): T => (v === undefined ? v : JSON.parse(JSON.stringify(v)))

/** A database behind a network: each kind of call can be slow, refused, or done with its answer lost. */
class Server {
	rows = new Map<string, Record<string, Value>>([['a', { name: 'A', tags: [] }], ['b', { name: 'B', tags: [] }]])
	bodies = new Map<string, unknown>()
	/** How long the next saves take (ms). */
	delays: number[] = []
	refuse = false
	dead = false
	/** What the database keeps for a page it's sent. */
	clean: (doc: unknown) => unknown = (d) => d
	readFails = false
	log: string[] = []
	async #wait() {
		if (this.dead) return new Promise<void>(() => {})
		const ms = this.delays.shift()
		if (ms) await new Promise((r) => setTimeout(r, ms))
		if (this.refuse) throw new Error('offline')
	}
	transport: QueryTransport = {
		query: async () => ({ total: this.rows.size, windows: [{ rows: [...this.rows].map(([id, values]) => ({ id, values: copy(values) })) }], labels: {} }) as never,
		records: async ({ ids, body }) => {
			if (this.readFails) throw new Error('offline')
			return { rows: ids.filter((id) => this.rows.has(id)).map((id) => ({ id, values: copy(this.rows.get(id)!) })), labels: {}, ...(body ? { bodies: Object.fromEntries(ids.map((id) => [id, copy(this.bodies.get(id) ?? null)])) } : {}) }
		},
		write: async ({ edits }) => {
			const sent = copy(edits)
			await this.#wait()
			this.log.push(`write ${JSON.stringify(sent.map((e: Edit) => e.value))}`)
			for (const e of sent) if (this.rows.has(e.row)) this.rows.set(e.row, { ...this.rows.get(e.row), [e.field]: e.value ?? null })
			return { rows: [...new Set(sent.map((e: Edit) => e.row))].map((id) => ({ id, values: copy(this.rows.get(id)!) })), labels: {} }
		},
		saveBody: async ({ row, doc }) => {
			const sent = copy(doc)
			await this.#wait()
			this.log.push(`body ${JSON.stringify(sent)}`)
			this.bodies.set(row, this.clean(sent))
		},
		saveField: async () => void (await this.#wait()),
	}
}
const settle = () => vi.advanceTimersByTimeAsync(0)
const open = async (server: Server, options: QuerySourceOptions = {}) => {
	const s = new QuerySource('app', structuredClone(FIELDS), { ...server.transport }, options)
	s.want(0, 40)
	await settle()
	await s.loadBody('a')
	return s
}
const leave = () => window.dispatchEvent(new Event('pagehide'))
const kept = () => JSON.stringify(localStorage)

beforeEach(() => {
	localStorage.clear()
	vi.useFakeTimers()
})
afterEach(() => {
	vi.restoreAllMocks()
	vi.useRealTimers()
})

describe('QuerySource pages', () => {
	it('an older save that lands late doesn’t replace a newer one', async () => {
		const server = new Server()
		const s = await open(server)
		server.delays = [3000, 10]
		s.setBody('a', doc('first'))
		await vi.advanceTimersByTimeAsync(700)
		s.setBody('a', doc('first and second'))
		await vi.advanceTimersByTimeAsync(10_000)
		expect(s.error).toBe(null)
		expect(JSON.stringify(server.bodies.get('a'))).toContain('first and second')
	})
	it('a save that failed is tried again without another key', async () => {
		const server = new Server()
		const s = await open(server)
		server.refuse = true
		s.setBody('a', doc('the last thing typed'))
		await vi.advanceTimersByTimeAsync(1000)
		expect(s.error).toBeTruthy()
		server.refuse = false
		await vi.advanceTimersByTimeAsync(10 * 60_000)
		expect(JSON.stringify(server.bodies.get('a') ?? null)).toContain('the last thing typed')
	})
	it('while a page isn’t saved, scrolling the view doesn’t make the error go away', async () => {
		const server = new Server()
		const s = await open(server)
		server.refuse = true
		s.setBody('a', doc('text'))
		await vi.advanceTimersByTimeAsync(1000)
		expect(s.error).toBeTruthy()
		s.refresh()
		await vi.advanceTimersByTimeAsync(100)
		expect(s.error).toBeTruthy()
	})
	it('closing while a save keeps failing asks first, or keeps the text', async () => {
		const server = new Server()
		const s = await open(server)
		server.refuse = true
		s.setBody('a', doc('text'))
		await vi.advanceTimersByTimeAsync(1000)
		const e = new Event('beforeunload', { cancelable: true })
		window.dispatchEvent(e)
		expect(e.defaultPrevented || kept().includes('text')).toBe(true)
	})
	it('typing without a pause is saved now and then', async () => {
		const server = new Server()
		const s = await open(server)
		for (let i = 0; i < 300; i++) {
			s.setBody('a', doc(`${i} keys`))
			await vi.advanceTimersByTimeAsync(500)
		}
		expect(server.log.length).toBeGreaterThan(0)
	})
	it('typed into a page before its text came doesn’t get lost under the answer', async () => {
		const server = new Server()
		const s = await open(server)
		s.open('b')
		s.setBody('b', doc('typed'))
		await vi.advanceTimersByTimeAsync(5000)
		expect(JSON.stringify(s.body('b'))).toContain('typed')
		expect(JSON.stringify(server.bodies.get('b'))).toContain('typed')
	})
	it('a page whose row is deleted elsewhere while it’s being typed in: the text is still somewhere', async () => {
		const server = new Server()
		const s = await open(server, { keepUnsaved: 'k' })
		s.setBody('a', doc('an hour of work'))
		s.applyChanges([{ row: 'a', op: 'del' }])
		leave()
		await vi.advanceTimersByTimeAsync(1000)
		expect(!!s.error || (JSON.stringify([...server.bodies]) + kept()).includes('an hour of work')).toBe(true)
	})
})

describe('QuerySource values', () => {
	it('the last value typed is the one kept, however long each save takes', async () => {
		const server = new Server()
		const s = await open(server)
		server.delays = [500, 10]
		s.write([{ row: 'a', field: 'name', value: 'older' }])
		s.write([{ row: 'a', field: 'name', value: 'newer' }])
		await vi.advanceTimersByTimeAsync(2000)
		expect(server.rows.get('a')!.name).toBe('newer')
	})
	it('a tag added while the last one saves doesn’t take it away', async () => {
		const server = new Server()
		const s = await open(server)
		const add = (t: string) => s.write([{ row: 'a', field: 'tags', value: [...((s.cell('a', 'tags').value as string[]) ?? []), t] }])
		server.delays = [100, 100, 100]
		add('x')
		await vi.advanceTimersByTimeAsync(50)
		add('y')
		await vi.advanceTimersByTimeAsync(60) // The first answer comes, with the row as it was then.
		add('z')
		await vi.advanceTimersByTimeAsync(1000)
		expect(server.rows.get('a')!.tags).toEqual(['x', 'y', 'z'])
	})
	it('a refused save doesn’t take a newer value off the screen', async () => {
		const server = new Server()
		const s = await open(server)
		let fail!: () => void
		const slow = new Promise<never>((_, no) => (fail = () => no(new Error('busy'))))
		const real = server.transport.write!
		const t = { ...server.transport, write: vi.fn().mockImplementationOnce(() => slow).mockImplementation(real) } as QueryTransport
		const q = new QuerySource('app', structuredClone(FIELDS), t)
		q.want(0, 40)
		await settle()
		q.write([{ row: 'a', field: 'name', value: 'one' }])
		q.write([{ row: 'a', field: 'name', value: 'one two' }])
		await settle()
		fail()
		await settle()
		expect(server.rows.get('a')!.name).toBe('one two')
		expect(q.cell('a', 'name').value).toBe('one two')
		void s
	})
	it('what a person typed isn’t gone when the network drops for a moment', async () => {
		const server = new Server()
		const s = await open(server, { keepUnsaved: 'k' })
		server.refuse = true
		s.write([{ row: 'a', field: 'name', value: 'a long paragraph typed in a cell' }])
		await settle()
		server.refuse = false
		await vi.advanceTimersByTimeAsync(60_000)
		leave()
		const still = String(s.cell('a', 'name').value) + String(server.rows.get('a')!.name) + kept()
		expect(still).toContain('a long paragraph')
	})
	it('a request the browser cancels as the page goes is still kept for the next visit', async () => {
		// Leaving a page cancels its requests; a browser can say so to the page before `pagehide` (`beforeunload` first).
		const server = new Server()
		const s = await open(server, { keepUnsaved: 'k' })
		server.delays = [50]
		server.refuse = true // What a cancelled request looks like.
		s.write([{ row: 'a', field: 'name', value: 'last words' }])
		window.dispatchEvent(new Event('beforeunload', { cancelable: true }))
		expect(kept()).toContain('last words')
		await vi.advanceTimersByTimeAsync(60)
		leave()
		expect(kept()).toContain('last words')
	})
	it('a property’s setting that didn’t save is tried again', async () => {
		const server = new Server()
		const save = vi.fn(async () => {
			if (save.mock.calls.length === 1) throw new Error('offline')
		})
		const s = new QuerySource('app', structuredClone(FIELDS), { ...server.transport, saveField: save as never })
		s.updateField!('name', { name: 'Title' })
		await vi.advanceTimersByTimeAsync(10 * 60_000)
		expect(save.mock.calls.length).toBeGreaterThan(1)
	})
	it('undo after a refused save doesn’t write an old value over a newer one', async () => {
		const server = new Server()
		const s = await open(server)
		server.refuse = true
		s.write([{ row: 'a', field: 'name', value: 'refused' }])
		await settle()
		server.refuse = false
		// Another device writes, and the change comes in.
		server.rows.set('a', { name: 'written elsewhere', tags: [] })
		s.applyChanges([{ row: 'a', op: 'put', fields: { name: 'written elsewhere' } }])
		s.undo()
		await vi.advanceTimersByTimeAsync(100)
		expect(server.rows.get('a')!.name).toBe('written elsewhere')
	})
})

describe('QuerySource keepUnsaved', () => {
	const typed = async (server: Server, text = 'last words') => {
		const s = await open(server, { keepUnsaved: 'k' })
		s.setBody('a', doc('saved words'))
		await vi.advanceTimersByTimeAsync(1000)
		server.dead = true
		s.setBody('a', doc(text))
		leave()
		await settle()
		server.dead = false
		return s
	}
	it('puts back what a closed tab left', async () => {
		const server = new Server()
		await typed(server)
		await open(server, { keepUnsaved: 'k' })
		expect(JSON.stringify(server.bodies.get('a'))).toContain('last words')
	})
	it('works when the database tidies the pages it keeps', async () => {
		const server = new Server()
		// A server that gives each block an id, as many do.
		server.clean = (d) => ({ ...(d as object), content: ((d as { content: object[] }).content ?? []).map((b, i) => ({ ...b, attrs: { id: `b${i}` } })) })
		await typed(server)
		await open(server, { keepUnsaved: 'k' })
		expect(JSON.stringify(server.bodies.get('a')) + kept()).toContain('last words')
	})
	it('works when the database tidies values (a trimmed name)', async () => {
		const server = new Server()
		const write = server.transport.write!
		server.transport.write = async (r) => {
			const edits = r.edits.map((e) => (typeof e.value === 'string' ? { ...e, value: e.value.trim() } : e)) as Edit[]
			await write({ ...r, edits })
			return { rows: [], labels: {} }
		}
		const s = await open(server, { keepUnsaved: 'k' })
		s.write([{ row: 'a', field: 'name', value: 'Plan ' }])
		await vi.advanceTimersByTimeAsync(100)
		server.dead = true
		s.write([{ row: 'a', field: 'name', value: 'Plan for the week' }])
		leave()
		await settle()
		server.dead = false
		await open(server, { keepUnsaved: 'k' })
		expect(server.rows.get('a')!.name + kept()).toContain('Plan for the week')
	})
	it('when the page changed elsewhere meanwhile, what was typed here is still findable or said', async () => {
		const server = new Server()
		await typed(server)
		server.bodies.set('a', doc('other device'))
		const s = await open(server, { keepUnsaved: 'k' })
		expect(!!s.error || (JSON.stringify(server.bodies.get('a')) + kept()).includes('last words')).toBe(true)
	})
	it('is tried again in the same visit when the first try fails', async () => {
		const server = new Server()
		await typed(server)
		server.readFails = true
		const s = new QuerySource('app', structuredClone(FIELDS), { ...server.transport }, { keepUnsaved: 'k' })
		s.want(0, 40)
		await settle()
		server.readFails = false
		await vi.advanceTimersByTimeAsync(5 * 60_000)
		expect(JSON.stringify(server.bodies.get('a'))).toContain('last words')
	})
	it('a visit in which it failed doesn’t end it: typing on, then the next visit', async () => {
		const server = new Server()
		await typed(server)
		server.readFails = true
		const s = new QuerySource('app', structuredClone(FIELDS), { ...server.transport }, { keepUnsaved: 'k' })
		await settle()
		server.readFails = false
		await s.loadBody('a')
		s.setBody('a', doc(`${(s.body('a') as ReturnType<typeof doc>).content[0].content[0].text}, and one more`))
		await vi.advanceTimersByTimeAsync(1000)
		await open(server, { keepUnsaved: 'k' })
		expect(JSON.stringify(server.bodies.get('a')) + kept()).toContain('last words')
	})
	it('a slow request the closed tab sent doesn’t land over what the next visit put back', async () => {
		const server = new Server()
		const s = await open(server, { keepUnsaved: 'k' })
		server.delays = [3000]
		s.setBody('a', doc('first'))
		await vi.advanceTimersByTimeAsync(700) // On its way, and the server finishes it whether or not the tab is there.
		s.setBody('a', doc('first and second'))
		const send = server.transport.saveBody
		server.dead = true
		leave()
		await settle()
		server.dead = false
		server.transport.saveBody = send
		await open(server, { keepUnsaved: 'k' })
		expect(JSON.stringify(server.bodies.get('a'))).toContain('first and second')
		await vi.advanceTimersByTimeAsync(5000)
		expect(JSON.stringify(server.bodies.get('a'))).toContain('first and second')
	})
	it('two tabs closed with edits to one page: the later one wins', async () => {
		const server = new Server()
		const a = await open(server, { keepUnsaved: 'k' })
		const b = await open(server, { keepUnsaved: 'k' })
		server.dead = true
		a.setBody('a', doc('older'))
		await vi.advanceTimersByTimeAsync(5)
		b.setBody('a', doc('newer'))
		leave()
		await settle()
		server.dead = false
		await open(server, { keepUnsaved: 'k' })
		expect(JSON.stringify(server.bodies.get('a'))).toContain('newer')
	})
	it('never answers twice or puts an old write over a newer one, with writes to one cell in flight', async () => {
		const server = new Server()
		const s = await open(server, { keepUnsaved: 'k' })
		server.dead = true
		for (const v of ['one', 'two', 'three']) s.write([{ row: 'a', field: 'name', value: v }])
		leave()
		server.dead = false
		server.rows.set('a', { name: 'one', tags: [] }) // The first got there.
		await open(server, { keepUnsaved: 'k' })
		await vi.advanceTimersByTimeAsync(100)
		expect(server.rows.get('a')!.name).toBe('three')
	})
	it('keys that aren’t safe names (a field called __proto__) are kept', async () => {
		const server = new Server()
		const fields: Field[] = [...structuredClone(FIELDS), { id: '__proto__', name: 'P', type: 'text' }]
		const s = new QuerySource('app', fields, { ...server.transport })
		s.want(0, 40)
		await settle()
		s.write([{ row: 'a', field: '__proto__', value: 'x' }])
		expect(s.cell('a', '__proto__').value).toBe('x')
	})
})
