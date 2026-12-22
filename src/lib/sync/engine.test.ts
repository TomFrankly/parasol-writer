import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import sqlite3InitModule from '@sqlite.org/sqlite-wasm'
import { TestCloud } from '../../../server/test-cloud'
import { PageStore } from '../blocks/page-store'
import { SyncEngine, type SyncStatus } from './engine'
import { Api, SyncProblem, type Transport } from './transport'
import { VaultSync } from './vault-sync'

/** The whole of sync but the network: each device's vault and engine, and the private copy's own code with SQLite in memory. */
let sqlite3: Awaited<ReturnType<typeof sqlite3InitModule>>
beforeAll(async () => {
	sqlite3 = await sqlite3InitModule()
	// Loaded when it's first needed, which takes longer than these tests' clock knows of.
	await import('./merge-text')
}, 60_000)
/** Time goes by, with a moment at each step for what isn't a timer (a hash being worked out). */
async function pass(ms: number) {
	const step = Math.max(500, ms / 40)
	for (let t = 0; t < ms; t += step) {
		await vi.advanceTimersByTimeAsync(Math.min(step, ms - t))
		for (let i = 0; i < 12; i++) await new Promise((r) => setImmediate(r))
	}
}
const clock = () => vi.useFakeTimers({ now: 1_700_000_000_000, toFake: ['setTimeout', 'clearTimeout', 'Date'] })
const DB = '11111111-1111-4111-8111-111111111111'
const ID = '22222222-2222-4222-8222-222222222222'
const p = (id: string, text: string) => ({ type: 'paragraph', attrs: { id }, content: text ? [{ type: 'text', text }] : [] })
const doc = (...blocks: object[]) => ({ type: 'doc', content: blocks })
const fields = [{ id: 'name', type: 'text', primary: true }, { id: 'edited', type: 'date', auto: 'edited' }]

class Cloud extends TestCloud {
	asked: string[] = []
	/** What the next requests run into. */
	trouble: SyncProblem | number | null = null
	/** This many answers get lost on their way back. */
	lost = 0
	constructor() {
		super(sqlite3)
	}
	transport: Transport = {
		send: async ({ method, path, body, file }) => {
			this.asked.push(`${method} ${path.replace(/^workspaces\/[^/]+/, 'w').replace(/\?.*/, '')}`)
			if (this.trouble instanceof SyncProblem) throw this.trouble
			if (this.trouble) return { status: this.trouble, text: '{}' }
			const r = await this.ask(method, path, body)
			if (this.lost && method === 'POST' && path.includes('changes')) {
				this.lost--
				throw new SyncProblem('offline', 'lost')
			}
			return file && r.ok ? { status: r.status, bytes: new Uint8Array(await r.arrayBuffer()) } : { status: r.status, text: await r.text() }
		},
		live: (path, on) => {
			if (this.trouble) {
				setTimeout(() => on.close(1006))
				return { send() {}, close() {} }
			}
			const line = this.connect(path, { message: (text) => void setTimeout(() => on.message(text)), close: (code) => void setTimeout(() => on.close(code)) })
			return { send: (text) => !this.trouble && line.send(text), close: line.close }
		},
	}
}
class Device {
	store = new PageStore(new sqlite3.oo1.DB(':memory:', 'c'), () => Date.now())
	sync = new VaultSync(this.store)
	took: string[] = []
	said: SyncStatus[] = []
	names = { here: 'Journal', synced: 'Journal' as string | undefined }
	engine: SyncEngine
	constructor(cloud: Cloud, files = false) {
		const call = async <T,>(op: string, ...args: unknown[]): Promise<T> => {
			await null
			const of = op.startsWith('sync.') ? this.sync : this.store
			return structuredClone(await (of as unknown as Record<string, (...a: unknown[]) => unknown>)[op.replace('sync.', '')]!(...structuredClone(args))) as T
		}
		this.engine = new SyncEngine({
			api: new Api(cloud.transport),
			call,
			flush: async () => {},
			took: (keys) => void this.took.push(...keys),
			changed: (s) => this.said.push(s),
			name: { here: () => this.names.here, synced: () => this.names.synced, rename: (name) => (this.names = { here: name, synced: name }), shape: 'notes' },
			files,
		})
		opened.push(this)
	}
	note(id: string, name: string, ...blocks: object[]) {
		this.store.change(DB, { rows: [{ id, values: { name }, body: doc(...blocks), base: this.store.texts(DB, [id])[id]?.rev }] })
		this.engine.wrote()
	}
	text = (id: string) => (this.store.texts(DB, [id])[id]?.doc as { content: { content?: { text: string }[] }[] } | undefined)?.content.map((b) => b.content?.[0]?.text ?? '')
	get state() {
		return this.engine.status.state
	}
}
const opened: Device[] = []
afterEach(() => {
	for (const d of opened.splice(0)) d.engine.stop()
	vi.useRealTimers()
})
async function pair() {
	clock()
	const cloud = new Cloud()
	const a = new Device(cloud)
	a.store.put([{ id: DB, parent: null, order: 'a0', kind: 'database', title: 'Notes', folder: true }])
	a.store.change(DB, { v: 1, fields, rows: [{ id: 'one', values: { name: 'One' }, body: doc(p('b1', 'first'), p('b2', 'second')) }], order: ['one'] })
	await new Api(cloud.transport).put(ID, { name: 'Journal', shape: 'notes', version: 1 })
	a.sync.turnOn(ID)
	await a.engine.start()
	const b = new Device(cloud)
	b.names.synced = undefined
	b.sync.turnOn(ID, true)
	await b.engine.start()
	await pass(1000)
	cloud.asked.length = 0
	return { cloud, a, b }
}

describe('sync', () => {
	it('brings a workspace to another device, and a change a few seconds after it’s made', async () => {
		const { cloud, a, b } = await pair()
		expect(b.text('one')).toEqual(['first', 'second'])
		expect([a.state, b.state]).toEqual(['on', 'on'])
		a.note('one', 'One', p('b1', 'first'), p('b2', 'changed'))
		await pass(1000)
		expect(cloud.asked).toEqual([])
		await pass(2000)
		expect(b.text('one')).toEqual(['first', 'changed'])
		expect(b.took).toContain(`text:${DB}/one`)
		// One push, one pull, and quiet after.
		expect(cloud.asked).toEqual(['POST w/changes', 'GET w/changes'])
		await pass(600_000)
		expect(cloud.asked).toHaveLength(2)
	})
	it('sends at least every eight seconds while someone types', async () => {
		const { cloud, a } = await pair()
		for (let i = 0; i < 20; i++) {
			a.note('one', 'One', p('b1', `typing ${i}`))
			await pass(1000)
		}
		const pushes = cloud.asked.filter((x) => x === 'POST w/changes').length
		expect(pushes).toBeGreaterThanOrEqual(2)
		expect(pushes).toBeLessThanOrEqual(4)
	})
	it('puts edits made on both while offline together', async () => {
		const { cloud, a, b } = await pair()
		cloud.trouble = new SyncProblem('offline', 'No connection')
		a.note('one', 'One', p('b1', 'first, on a'), p('b2', 'second'))
		b.note('one', 'One', p('b1', 'first'), p('b2', 'second, on b'))
		b.note('two', 'Two', p('b3', 'new on b'))
		await pass(20_000)
		expect([a.state, b.state]).toEqual(['offline', 'offline'])
		expect(a.engine.status.message).toBe('No connection')
		cloud.trouble = null
		await a.engine.now()
		await b.engine.now()
		await pass(10_000)
		for (const d of [a, b]) {
			expect(d.text('one')).toEqual(['first, on a', 'second, on b'])
			expect(d.text('two')).toEqual(['new on b'])
			expect(d.engine.status).toMatchObject({ state: 'on', waiting: 0, message: null })
		}
	})
	it('tries again by itself, and a lost answer changes nothing', async () => {
		const { cloud, a, b } = await pair()
		cloud.lost = 2
		a.note('one', 'One', p('b1', 'sent twice'))
		await pass(60_000)
		expect(a.state).toBe('on')
		expect(b.text('one')).toEqual(['sent twice'])
		expect(a.text('one')).toEqual(['sent twice'])
		expect(a.store.versions(`${DB}/one`).filter((v) => v.label)).toEqual([])
	})
	it('carries pictures and recordings, and gets recordings where they’re all kept', async () => {
		const { cloud, a, b } = await pair()
		const picture = `data:image/png;base64,${Buffer.from(Uint8Array.from({ length: 4000 }, (_, i) => (i * 7) % 256)).toString('base64')}`
		a.note('one', 'One', { type: 'image', attrs: { id: 'i1', src: picture } })
		a.store.putFile('rec1', 'Recording.m4a', 'audio/mp4', new Uint8Array(5000).fill(9))
		a.engine.wrote()
		await pass(10_000)
		expect(JSON.stringify(b.store.texts(DB, ['one']).one!.doc)).toContain(picture)
		expect(b.store.file('rec1')!.data).toHaveLength(0)
		expect(cloud.files.size).toBe(2)
		const c = new Device(cloud, true)
		c.sync.turnOn(ID, true)
		await c.engine.start()
		expect(c.store.file('rec1')!.data).toHaveLength(5000)
	})
	it('takes a new name both ways', async () => {
		const { a, b } = await pair()
		a.names.here = 'Diary'
		await a.engine.renamed()
		expect(a.names).toEqual({ here: 'Diary', synced: 'Diary' })
		await b.engine.renamed()
		expect(b.names.here).toBe('Diary')
	})
	it('says when it’s signed out, deleted, at the day’s limit or too old, and goes on after', async () => {
		const { cloud, a, b } = await pair()
		cloud.trouble = 401
		await a.engine.now()
		expect(a.state).toBe('signin')
		cloud.trouble = 429
		await a.engine.now()
		expect(a.state).toBe('limit')
		cloud.trouble = null
		a.note('one', 'One', p('b1', 'after the limit'))
		await pass(16 * 60_000)
		expect(a.state).toBe('on')
		expect(b.text('one')).toEqual(['after the limit'])
		await new Api(cloud.transport).put(ID, { name: 'Journal', shape: 'notes', version: 2 })
		const c = new Device(cloud)
		c.sync.turnOn(ID, true)
		await c.engine.start()
		expect(c.state).toBe('older')
		expect(c.text('one')).toBeUndefined()
		await new Api(cloud.transport).delete(ID)
		await a.engine.now()
		expect(a.state).toBe('gone')
		expect(a.text('one')).toEqual(['after the limit'])
		expect(await new Api(cloud.transport).workspaces()).toEqual([])
	})
	it('downloads a workspace once, and says how far it is', async () => {
		const { cloud } = await pair()
		const c = new Device(cloud)
		c.sync.turnOn(ID, true)
		const parts: number[] = []
		cloud.trouble = new SyncProblem('offline', 'No connection')
		await expect(c.engine.bring((p) => parts.push(p))).rejects.toThrow('No connection')
		cloud.trouble = null
		await c.engine.bring((p) => parts.push(p))
		expect(parts.at(-1)).toBe(1)
		expect(c.text('one')).toEqual(['first', 'second'])
	})
	it('sends a big workspace in parts', async () => {
		clock()
		const cloud = new Cloud()
		const [a, b] = [new Device(cloud), new Device(cloud)]
		a.store.put([{ id: DB, parent: null, order: 'a0', kind: 'database', title: 'Notes', folder: true }])
		const ids = Array.from({ length: 1200 }, (_, i) => `n${i}`)
		a.store.change(DB, { v: 1, fields, rows: ids.map((id) => ({ id, values: { name: id }, body: doc(p('b', `text of ${id}`)) })), order: ids })
		await new Api(cloud.transport).put(ID, { name: 'Big', shape: 'notes', version: 1 })
		a.sync.turnOn(ID)
		await a.engine.start()
		b.sync.turnOn(ID, true)
		await b.engine.start()
		expect(b.store.openDb(DB)!.rows.map((r) => r.id)).toEqual(ids)
		expect(b.text('n1199')).toEqual(['text of n1199'])
		expect(cloud.asked.filter((x) => x === 'POST w/changes').length).toBeLessThan(10)
	})
})
