import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import sqlite3InitModule from '@sqlite.org/sqlite-wasm'
import { nodeStorage } from './node-storage'
import { VaultLog } from './vault-log'

let sqlite3: Awaited<ReturnType<typeof sqlite3InitModule>>
beforeAll(async () => {
	sqlite3 = await sqlite3InitModule()
})
let log: VaultLog
beforeEach(() => {
	log = new VaultLog(nodeStorage(new sqlite3.oo1.DB(':memory:', 'c')))
	log.create()
})

describe('a workspace on the server', () => {
	it('numbers changes, and hands on only what is new', () => {
		expect(log.push('a', [{ key: 'rec:1', base: 0, value: '"one"' }, { key: 'rec:2', base: 0, value: '"two"' }])).toEqual({ done: [{ key: 'rec:1', seq: 1 }, { key: 'rec:2', seq: 2 }], refused: [], seq: 2 })
		log.push('a', [{ key: 'rec:1', base: 1, value: '"one, again"' }])
		expect(log.pull('b', 0).items).toEqual([{ key: 'rec:2', seq: 2, value: '"two"' }, { key: 'rec:1', seq: 3, value: '"one, again"' }])
		expect(log.pull('b', 2)).toEqual({ items: [{ key: 'rec:1', seq: 3, value: '"one, again"' }], seq: 3, more: false })
		expect(log.pull('a', 2).items).toEqual([{ key: 'rec:1', seq: 3, value: null, mine: true }])
		expect(log.pull('a', 2, true).items[0].value).toBe('"one, again"')
	})
	it('refuses a change made from an older one, and takes the rest', () => {
		log.push('a', [{ key: 'rec:1', base: 0, value: '1' }])
		log.push('b', [{ key: 'rec:1', base: 1, value: '2' }])
		expect(log.push('a', [{ key: 'rec:1', base: 1, value: '3' }, { key: 'rec:9', base: 0, value: '9' }])).toEqual({ done: [{ key: 'rec:9', seq: 3 }], refused: [{ key: 'rec:1', seq: 2, value: '2' }], seq: 3 })
	})
	it('takes the same change twice as one, and says when a later one is the device’s own', () => {
		log.push('a', [{ key: 'rec:1', base: 0, value: '1' }])
		expect(log.push('a', [{ key: 'rec:1', base: 0, value: '1' }])).toEqual({ done: [{ key: 'rec:1', seq: 1 }], refused: [], seq: 1 })
		expect(log.push('a', [{ key: 'rec:1', base: 0, value: '2' }]).refused).toEqual([{ key: 'rec:1', seq: 1, value: null, mine: true }])
	})
	it('keeps that an item was deleted', () => {
		log.push('a', [{ key: 'rec:1', base: 0, value: '1' }])
		log.push('a', [{ key: 'rec:1', base: 1, value: null }, { key: 'rec:2', base: 0, value: null }])
		expect(log.pull('b', 0).items).toEqual([{ key: 'rec:1', seq: 2, value: null }])
	})
	it('keeps a very long text whole, its emoji too, and replaces it', () => {
		const long = `x${'😀'.repeat(700_000)}`
		log.push('a', [{ key: 'text:1', base: 0, value: long }])
		expect(log.pull('b', 0).items[0].value).toBe(long)
		log.push('a', [{ key: 'text:1', base: 1, value: 'short' }])
		expect(log.pull('b', 0).items[0].value).toBe('short')
	})
	it('answers in parts', () => {
		log.push('a', Array.from({ length: 3 }, (_, i) => ({ key: `text:${i}`, base: 0, value: 'x'.repeat(1_000_000) })))
		const got: string[] = []
		for (let since = 0, more = true; more; ) {
			const page = log.pull('b', since)
			got.push(...page.items.map((i) => i.key))
			since = page.items.at(-1)!.seq
			more = page.more
		}
		expect(got).toEqual(['text:0', 'text:1', 'text:2'])
	})
	it('takes nothing from a batch with a bad change in it', () => {
		for (const bad of [{ key: 'no colon', base: 0, value: '1' }, { key: 'rec:1', base: -1, value: '1' }, { key: 'rec:1', base: 0, value: 5 as unknown as string }, { key: 'rec:1', base: 0, value: '1', media: ['../x'] }]) expect(() => log.push('a', [{ key: 'rec:0', base: 0, value: '1' }, bad])).toThrow()
		expect(log.pull('b', 0).items).toEqual([])
	})
	it('knows which files it has', () => {
		log.addMedia('a'.repeat(64), 10)
		expect(log.missing(['a'.repeat(64), 'b'.repeat(64)])).toEqual(['b'.repeat(64)])
		expect(log.media()).toEqual({ media: 1, mediaSize: 10 })
	})
	it('doesn’t exist until it is made', () => {
		expect(new VaultLog(nodeStorage(new sqlite3.oo1.DB(':memory:', 'c'))).exists()).toBe(false)
	})
})
