import { beforeAll, describe, expect, it } from 'vitest'
import sqlite3InitModule from '@sqlite.org/sqlite-wasm'
import { nodeStorage } from '../../../server/node-storage'
import { VaultLog } from '../../../server/vault-log'
import { PageStore } from '../blocks/page-store'
import { merge3 } from './merge'
import { ELSEWHERE, mergeText } from './merge-text'
import type { Item } from './protocol'
import { VaultSync, type Taken } from './vault-sync'

let sqlite3: Awaited<ReturnType<typeof sqlite3InitModule>>
beforeAll(async () => {
	sqlite3 = await sqlite3InitModule()
})
const DB = '11111111-1111-4111-8111-111111111111'
const ID = '22222222-2222-4222-8222-222222222222'
const p = (id: string, text: string) => ({ type: 'paragraph', attrs: { id }, content: text ? [{ type: 'text', text }] : [] })
const doc = (...blocks: object[]) => ({ type: 'doc', content: blocks })
const fields = [{ id: 'name', type: 'text', primary: true }, { id: 'tags', type: 'multi', options: [] as object[] }, { id: 'created', type: 'date', auto: 'created' }, { id: 'edited', type: 'date', auto: 'edited' }]
const PNG = `data:image/png;base64,${Buffer.from(Uint8Array.from({ length: 3000 }, (_, i) => (i * 7) % 256)).toString('base64')}`

let clock = 1_000_000
class Server {
	log = new VaultLog(nodeStorage(new sqlite3.oo1.DB(':memory:', 'c')))
	files = new Map<string, Uint8Array>()
	/** Answers that never arrive. */
	drop = 0
	constructor() {
		this.log.create()
	}
}
class Device {
	raw = new sqlite3.oo1.DB(':memory:', 'c')
	store = new PageStore(this.raw, () => (clock += 1000))
	sync = new VaultSync(this.store)
	changed: string[] = []
	fetched: string[] = []
	constructor(private server: Server, join = false) {
		if (join) this.sync.turnOn(ID, true)
	}
	/** The app closed and opened again. */
	reopen() {
		this.store = new PageStore(this.raw, () => (clock += 1000))
		this.sync = new VaultSync(this.store)
	}
	private settle(t: Taken): Taken {
		this.changed.push(...t.changed)
		for (const c of t.conflicts) {
			const m = mergeText(c)
			this.settle(this.sync.settle(c, m.doc, m.lost))
		}
		return t
	}
	private async fetch(items: Item[]) {
		for (const h of await this.sync.need(items)) this.fetched.push(h), this.sync.give(h, this.server.files.get(h)!)
	}
	async pull() {
		const { device } = this.sync.state()!
		for (let whole = false; ; ) {
			const since = this.sync.state()!.seq
			const page = this.server.log.pull(device, since, whole)
			await this.fetch(page.items)
			const t = this.settle(this.sync.take(page.items, page.items.at(-1)?.seq ?? page.seq))
			if (t.again) whole = true
			else if (!page.more) break
		}
		this.sync.repair()
	}
	async push(): Promise<void> {
		for (let round = 0; round < 20; round++) {
			const { changes } = await this.sync.collect()
			if (!changes.length) return
			for (const h of this.server.log.missing(changes.flatMap((c) => c.media ?? []))) this.server.files.set(h, this.sync.bytesOf(h)!.slice()), this.server.log.addMedia(h, 1)
			const answer = this.server.log.push(this.sync.state()!.device, changes)
			if (this.server.drop) return void this.server.drop--
			await this.fetch(answer.refused)
			this.settle(this.sync.pushed(answer))
		}
		throw new Error('Never done')
	}
	async go() {
		await this.pull()
		await this.push()
	}
	note(id: string, name: string, ...blocks: object[]) {
		this.store.change(DB, { rows: [{ id, values: { name }, body: blocks.length ? doc(...blocks) : undefined, base: this.store.texts(DB, [id])[id]?.rev }] })
	}
	text(id: string) {
		return ((this.store.texts(DB, [id])[id]?.doc as { content: { content?: { text?: string }[] }[] } | undefined)?.content ?? []).map((b) => (b.content ?? []).map((t) => t.text).join(''))
	}
	/** Everything sync keeps the same on every device. */
	all() {
		return {
			pages: this.raw.selectObjects('SELECT id, parent, ord, kind, title, trashed, extra, doc, created FROM pages ORDER BY id'),
			records: this.raw.selectObjects('SELECT db, id, vals, doc, created, trashed FROM records ORDER BY db, id'),
			order: this.raw.selectValues('SELECT id FROM records WHERE trashed IS NULL ORDER BY db, pos'),
			kept: this.raw.selectObjects('SELECT * FROM kept ORDER BY key'),
			blocks: this.raw.selectObjects('SELECT * FROM blocks ORDER BY page, pos'),
			openings: this.raw.selectObjects('SELECT db, id, doc, size FROM openings ORDER BY db, id'),
			labels: this.raw.selectObjects('SELECT page, at, label, doc FROM versions WHERE label IS NOT NULL ORDER BY page, at'),
			settings: this.raw.selectObjects("SELECT * FROM meta WHERE key LIKE 'setting:%'"),
		}
	}
}
/** Two devices with the same workspace: one folder, two notes. */
async function pair() {
	const server = new Server()
	const a = new Device(server)
	a.store.put([{ id: DB, parent: null, order: 'a0', kind: 'database', title: 'Notes', folder: true }])
	a.store.change(DB, { v: 1, fields, rows: [{ id: 'one', values: { name: 'One', tags: ['x'] }, body: doc(p('b1', 'first'), p('b2', 'second')) }, { id: 'two', values: { name: 'Two' } }], order: ['one', 'two'] })
	a.store.keep(`views:${DB}`, [{ id: 'v1', name: 'Notes' }])
	a.sync.turnOn(ID)
	await a.go()
	const b = new Device(server, true)
	await b.go()
	return { server, a, b }
}
async function both(a: Device, b: Device) {
	for (const d of [a, b, a, b]) await d.go()
	expect(b.all()).toEqual(a.all())
	expect([a.sync.state()!.waiting, b.sync.state()!.waiting]).toEqual([0, 0])
}

describe('a synced workspace on two devices', () => {
	it('is the same on both, and nothing goes up for what came down', async () => {
		const { server, a, b } = await pair()
		expect(b.all()).toEqual(a.all())
		expect(b.store.search('second').hits.map((h) => h.id)).toEqual([`${DB}/one`])
		const { seq } = server.log.pull('', 0)
		await both(a, b)
		expect(server.log.pull('', 0).seq).toBe(seq)
	})
	it('sends an edit, a new note, the Trash and Delete Forever', async () => {
		const { a, b } = await pair()
		a.note('one', 'One, renamed', p('b1', 'first'), p('b2', 'changed'))
		a.note('three', 'Three', p('b3', 'new'))
		a.store.trashRecords(DB, [{ id: 'two', values: { name: 'Two' } }])
		await both(a, b)
		expect(b.text('one')).toEqual(['first', 'changed'])
		expect(b.store.trashedRecords().map((r) => r.id)).toEqual(['two'])
		b.store.purgeRecords(DB, ['two'])
		await both(a, b)
		expect(a.store.trashedRecords()).toEqual([])
	})
	it('typing in a note sends its text alone, and moves Last edited there too', async () => {
		const { server, a, b } = await pair()
		const before = server.log.pull('', 0).seq
		a.note('one', 'One', p('b1', 'first, typed'), p('b2', 'second'))
		a.store.change(DB, { rows: [{ id: 'one', values: { name: 'One', tags: ['x'] } }] })
		await a.go()
		expect(server.log.pull('', before).items.map((i) => i.key)).toEqual([`text:${DB}/one`])
		await b.go()
		const at = (d: Device) => d.raw.selectValue("SELECT modified FROM records WHERE id = 'one'")
		expect(at(b)).toBeGreaterThan(1_000_000)
	})
	it('joins changes to different paragraphs of one note', async () => {
		const { a, b } = await pair()
		a.note('one', 'One', p('b1', 'first, from a'), p('b2', 'second'))
		b.note('one', 'One', p('b1', 'first'), p('b2', 'second, from b'), p('b9', 'added on b'))
		await both(a, b)
		expect(a.text('one')).toEqual(['first, from a', 'second, from b', 'added on b'])
		expect(a.all().labels).toEqual([])
	})
	it('keeps the later of two versions of one paragraph, and the other in Page History on both', async () => {
		const { a, b } = await pair()
		a.note('one', 'One', p('b1', 'from a'), p('b2', 'second'))
		b.note('one', 'One', p('b1', 'from b, later'), p('b2', 'second'))
		await both(a, b)
		expect(a.text('one')).toEqual(['from b, later', 'second'])
		const kept = a.all().labels as { label: string; doc: string }[]
		expect(kept.map((v) => v.label)).toEqual([ELSEWHERE])
		expect(kept[0].doc).toContain('from a')
	})
	it('joins a note’s properties, tags and a folder’s properties', async () => {
		const { a, b } = await pair()
		a.store.change(DB, { rows: [{ id: 'one', values: { name: 'Renamed', tags: ['x', 'a'] } }], fields: [...fields, { id: 'due', type: 'date', name: 'Due' }], v: 1 })
		b.store.change(DB, { rows: [{ id: 'one', values: { name: 'One', tags: ['x', 'b'], pinned: true } }], fields: [...fields, { id: 'who', type: 'text', name: 'Who' }], v: 1 })
		await both(a, b)
		const vals = JSON.parse(a.raw.selectValue("SELECT vals FROM records WHERE id = 'one'") as string) as { tags: string[] }
		expect({ ...vals, tags: vals.tags.sort() }).toEqual({ name: 'Renamed', pinned: true, tags: ['a', 'b', 'x'] })
		expect(a.store.fieldsOf(DB).map((f) => f.id).sort()).toEqual(['created', 'due', 'edited', 'name', 'tags', 'who'])
	})
	it('an edit outlives a deletion elsewhere, whichever comes first', async () => {
		for (const first of ['edit', 'delete']) {
			const { a, b } = await pair()
			a.store.change(DB, { removed: ['one'] })
			b.note('one', 'One', p('b1', 'still wanted'))
			if (first === 'edit') await b.go()
			await both(a, b)
			expect(a.text('one'), first).toEqual(['still wanted'])
			expect(a.raw.selectValue("SELECT json_extract(vals, '$.name') FROM records WHERE id = 'one'"), first).toBe('One')
		}
	})
	it('a property changed elsewhere brings a deleted note back with its text', async () => {
		const { a, b } = await pair()
		a.store.change(DB, { removed: ['one'] })
		b.store.change(DB, { rows: [{ id: 'one', values: { name: 'Still wanted' } }] })
		await b.go()
		await both(a, b)
		expect(a.text('one')).toEqual(['first', 'second'])
	})
	it('a lost answer, and a close in the middle, lose nothing and make no conflict', async () => {
		const { server, a, b } = await pair()
		a.note('one', 'One', p('b1', 'sent'), p('b2', 'second'))
		server.drop = 1
		await a.push()
		a.reopen()
		a.note('one', 'One', p('b1', 'sent, and more'), p('b2', 'second'))
		await both(a, b)
		expect(b.text('one')).toEqual(['sent, and more', 'second'])
		expect(a.all().labels).toEqual([])
	})
	it('a change made while a push is on its way goes with the next', async () => {
		const { server, a, b } = await pair()
		a.note('one', 'One', p('b1', 'v1'), p('b2', 'second'))
		const { changes } = await a.sync.collect()
		a.note('one', 'One', p('b1', 'v2'), p('b2', 'second'))
		a.sync.pushed(server.log.push(a.sync.state()!.device, changes))
		expect(a.sync.state()!.waiting).toBeGreaterThan(0)
		await both(a, b)
		expect(b.text('one')).toEqual(['v2', 'second'])
	})
	it('a copy that went back in time takes its own changes back', async () => {
		const { a, b } = await pair()
		const old = sqlite3.capi.sqlite3_js_db_export(a.raw.pointer!)
		a.note('one', 'One', p('b1', 'saved, then lost here'), p('b2', 'second'))
		await a.go()
		a.raw = new sqlite3.oo1.DB(':memory:', 'c')
		const at = sqlite3.wasm.allocFromTypedArray(old)
		sqlite3.capi.sqlite3_deserialize(a.raw.pointer!, 'main', at, old.byteLength, old.byteLength, sqlite3.capi.SQLITE_DESERIALIZE_FREEONCLOSE | sqlite3.capi.SQLITE_DESERIALIZE_RESIZEABLE)
		a.reopen()
		await both(a, b)
		expect(a.text('one')).toEqual(['saved, then lost here', 'second'])
	})
	it('sends a picture’s bytes once, apart from the text, and never fetches them again for an edit', async () => {
		const { server, a, b } = await pair()
		const image = { type: 'image', attrs: { id: 'i1', src: PNG } }
		a.note('one', 'One', p('b1', 'with a picture'), image)
		await a.go()
		expect(server.files.size).toBe(1)
		expect(server.log.pull('', 0).items.some((i) => i.value?.includes('base64,iVB') || (i.value?.length ?? 0) > 3000)).toBe(false)
		await b.go()
		expect(b.fetched).toHaveLength(1)
		a.note('one', 'One', p('b1', 'with a picture, and more'), image)
		await both(a, b)
		expect(b.fetched).toHaveLength(1)
		expect(JSON.stringify(b.store.texts(DB, ['one']).one.doc)).toContain(PNG)
	})
	it('a recording comes without its bytes, which are fetched on their own', async () => {
		const { server, a, b } = await pair()
		a.store.putFile('rec1', 'Memo.m4a', 'audio/mp4', Uint8Array.of(1, 2, 3))
		await both(a, b)
		const hash = b.sync.fileWanted('rec1')!
		b.sync.fileGot('rec1', server.files.get(hash)!)
		expect(b.store.file('rec1')).toMatchObject({ name: 'Memo.m4a', data: Uint8Array.of(1, 2, 3) })
		expect(b.sync.fileWanted('rec1')).toBe(null)
		await both(a, b)
		a.store.dropFile('rec1')
		await both(a, b)
		expect(b.store.file('rec1')).toBe(null)
	})
	it('sends an order only when rows moved', async () => {
		const { server, a, b } = await pair()
		const before = server.log.pull('', 0).seq
		a.store.change(DB, { rows: [{ id: 'three', values: { name: 'Three' } }], order: ['one', 'two', 'three'] })
		await both(a, b)
		expect(server.log.pull('', before).items.map((i) => i.key)).toEqual([`rec:${DB}/three`])
		b.store.change(DB, { order: ['three', 'one', 'two'] })
		await both(a, b)
		expect(a.all().order).toEqual(['three', 'one', 'two'])
	})
	it('two folders each moved into the other, and a page inside one deleted elsewhere, come out on top', async () => {
		const { a, b } = await pair()
		const page = (id: string, parent: string | null) => ({ id, parent, order: 'a1', kind: 'page', title: id })
		a.store.put([page('p', null), page('q', null), page('r', null)])
		await both(a, b)
		a.store.put([page('p', 'q')])
		b.store.put([page('q', 'p')])
		a.store.drop(['r'])
		b.store.put([page('s', 'r')])
		await both(a, b)
		const parents = Object.fromEntries((a.all().pages as { id: string; parent: string | null }[]).map((x) => [x.id, x.parent]))
		expect(parents.s).toBe(null)
		expect([parents.p, parents.q].filter((x) => x === null).length).toBeGreaterThan(0)
	})
	it('stops when it is turned off, and leaves the workspace as it was', async () => {
		const { a } = await pair()
		const was = a.all()
		a.sync.turnOff()
		a.note('one', 'After')
		expect(a.sync.state()).toBe(null)
		expect(a.raw.selectValues("SELECT name FROM sqlite_master WHERE name LIKE 'sync%'")).toEqual([])
		expect(a.all().pages).toEqual(was.pages)
	})
	it('comes out the same after any mix of changes', async () => {
		let seed = 7
		const pick = (n: number) => (seed = (seed * 1103515245 + 12345) % 2147483648) % n
		for (let run = 0; run < 25; run++) {
			const { a, b } = await pair()
			for (let i = 0; i < 25; i++) {
				const d = pick(2) ? a : b
				const id = ['one', 'two', 'three', 'four'][pick(4)]
				const here = d.raw.selectValue('SELECT 1 FROM records WHERE id = ? AND trashed IS NULL', [id])
				const what = pick(8)
				if (what < 4) d.note(id, `${id} ${pick(3)}`, ...['b1', 'b2', 'b3'].slice(0, 1 + pick(3)).map((x) => p(x, `${x} ${pick(4)}`)))
				else if (what === 4 && here) d.store.trashRecords(DB, [{ id, values: { name: id } }])
				else if (what === 5) d.store.restoreRecords(DB, [id])
				else if (what === 6 && here) d.store.change(DB, { removed: [id] })
				else await (pick(3) ? d.go() : d.pull())
			}
			for (const d of [a, b, a, b, a]) await d.go()
			expect(b.all(), `run ${run}`).toEqual(a.all())
		}
	})
})

describe('putting two values together', () => {
	it('keeps each side’s changes', () => {
		expect(merge3({ a: 1, b: 1 }, { a: 2, b: 1 }, { a: 1, c: 3 })).toEqual({ a: 2, c: 3 })
		expect(merge3(['x', 'y'], ['x', 'y', 'm'], ['y', 't'])).toEqual(['y', 't', 'm'])
		expect(merge3([{ id: 'a' }, { id: 'b' }], [{ id: 'b' }, { id: 'a' }], [{ id: 'a', n: 1 }, { id: 'b' }, { id: 'c' }])).toEqual([{ id: 'b' }, { id: 'c' }, { id: 'a', n: 1 }])
		expect(merge3({ a: 1 }, { a: 2 }, { a: 3 })).toEqual({ a: 2 })
	})
})
