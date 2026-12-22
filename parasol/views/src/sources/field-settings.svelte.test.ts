// persistSource's `only: 'settings'`: an app with its rows in its own database keeps what a person
// changed in the properties, and nothing the app ships.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MemorySource, type MemoryRow } from './memory.svelte'
import { persistSource, type SavedSource } from './persist.svelte'
import type { Field } from '../core/model'

const FIELDS: Field[] = [
	{ id: 'title', name: 'Title', type: 'text', primary: true },
	{ id: 'cover', name: 'Cover', type: 'image', pageCover: true, coverHeight: { size: 240 } },
	{ id: 'tag', name: 'Tag', type: 'choice', options: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }] },
	{ id: 'words', name: 'Words', type: 'number', unit: 'w' },
]
const ROWS: MemoryRow[] = [{ id: '1', values: { title: 'One', tag: 'a', words: 3 } }]

/** A store as an app's database is: JSON under a key, answered a moment later. */
function db(kept: Record<string, string> = {}) {
	const saves: SavedSource[] = []
	return {
		kept,
		saves,
		load: async (key: string): Promise<unknown> => JSON.parse(kept[key] ?? 'null'),
		save: async (key: string, saved: SavedSource) => {
			saves.push(structuredClone(saved))
			kept[key] = JSON.stringify(saved)
		},
		remove: async (key: string): Promise<void> => void delete kept[key],
	}
}
type Db = ReturnType<typeof db>
const start = (store: Db, fields = FIELDS, more: object = {}) =>
	persistSource(new MemorySource(structuredClone(fields), structuredClone(ROWS)), { key: 'n', only: 'settings', store, ...more })
async function open(store: Db, fields = FIELDS, more: object = {}) {
	const p = start(store, fields, more)
	await p.ready
	const field = (id: string) => $state.snapshot(p.source.fields.find((f) => f.id === id)) as Field
	return { ...p, field }
}
const settle = () => vi.advanceTimersByTimeAsync(400)

beforeEach(() => void vi.useFakeTimers())
afterEach(() => void vi.useRealTimers())

describe("persistSource's only: 'settings'", () => {
	it('saves only what differs from the app’s fields, and restores it over them', async () => {
		const store = db()
		const { source } = await open(store)
		source.updateField('cover', { coverHeight: { size: 320, ratio: 2 } })
		source.updateField('words', { numberFormat: 'plain', unit: undefined })
		source.updateField('title', { name: 'Name' })
		await settle()
		expect(store.saves).toMatchObject([
			{ v: 1, at: expect.any(Number), rows: [], settings: { title: { name: 'Name' }, cover: { coverHeight: { size: 320, ratio: 2 } }, words: { numberFormat: 'plain', unit: null } } },
		])
		const again = await open(store)
		expect(again.restored).toBe(true)
		expect(again.field('cover').coverHeight).toEqual({ size: 320, ratio: 2 })
		expect(again.field('words')).toMatchObject({ numberFormat: 'plain' })
		expect(again.field('words').unit).toBeUndefined()
		expect(again.field('title').name).toBe('Name')
		expect(again.source.data).toEqual(ROWS)
		expect(again.source.canUndo).toBe(false)
		await settle()
		expect(store.saves).toHaveLength(1)
	})

	it('saves again after undo and redo', async () => {
		const store = db()
		const { source } = await open(store)
		source.updateField('cover', { coverHeight: { size: 100 } })
		await settle()
		source.undo()
		await settle()
		expect(store.saves.at(-1)!.settings).toEqual({})
		expect((await open(store)).field('cover').coverHeight).toEqual({ size: 240 })
		source.redo()
		await settle()
		expect((await open(store)).field('cover').coverHeight).toEqual({ size: 100 })
	})

	it('sends nothing for an app just opened or a row edited', async () => {
		const store = db()
		const { source } = await open(store)
		source.write([{ row: '1', field: 'title', value: 'Two' }])
		await settle()
		expect(store.saves).toEqual([])
	})

	it('takes the app’s new defaults, new properties and new options, and keeps deleted options deleted', async () => {
		const store = db()
		const { source } = await open(store)
		source.updateField('tag', { options: [{ id: 'b', label: 'Bee' }] })
		await settle()
		const next = structuredClone(FIELDS)
		next[1].coverHeight = { size: 500 }
		next[2].options!.push({ id: 'c', label: 'C' })
		next.push({ id: 'new', name: 'New', type: 'text' })
		const { field, source: s } = await open(store, next)
		expect(field('cover').coverHeight).toEqual({ size: 500 })
		expect(field('tag').options!.map((o) => o.label)).toEqual(['Bee', 'C'])
		expect(s.fields.map((f) => f.id)).toEqual(['title', 'cover', 'tag', 'words', 'new'])
	})

	it('keeps the settings of a property the app dropped, unused, until it’s back', async () => {
		const store = db()
		const first = await open(store)
		first.source.updateField('words', { unit: 'words' })
		await settle()
		const without = await open(store, FIELDS.slice(0, 3))
		expect(without.source.fields).toHaveLength(3)
		without.source.updateField('title', { name: 'Name' })
		await settle()
		const back = await open(store)
		expect(back.field('words').unit).toBe('words')
		expect(back.field('title').name).toBe('Name')
	})

	it('a change made before the store answers keeps the other saved settings', async () => {
		const store = db()
		const first = await open(store)
		first.source.updateField('words', { unit: 'words' })
		await settle()
		const p = start(store)
		p.source.load([{ id: '2', values: { title: 'Late' } }])
		p.source.updateField('cover', { coverHeight: { size: 90 } })
		await p.ready
		await settle()
		expect(p.source.rows).toEqual(['2'])
		const { field } = await open(store)
		expect(field('words').unit).toBe('words')
		expect(field('cover').coverHeight).toEqual({ size: 90 })
	})

	it('goes over fields the app loads later', async () => {
		const { source, field } = await open(db())
		source.updateField('title', { name: 'Name' })
		const next = structuredClone(FIELDS)
		next[3].unit = 'words'
		source.load(ROWS, next)
		expect(field('title').name).toBe('Name')
		expect(field('words').unit).toBe('words')
	})

	it('leaves out what `skip` says the app keeps', async () => {
		const store = db()
		const skip = (f: string, s: string) => f === 'tag' && s === 'options'
		const { source } = await open(store, FIELDS, { skip })
		source.updateField('tag', { options: [], description: 'Mine' })
		await settle()
		expect(store.saves.at(-1)!.settings).toEqual({ tag: { description: 'Mine' } })
	})

	it('sends the change again after a save that failed, and forgets everything on clear()', async () => {
		const store = db()
		const save = store.save
		store.save = async () => {
			throw new Error('locked')
		}
		const p = start(store)
		await p.ready
		p.source.updateField('title', { name: 'Name' })
		await settle()
		expect(p.error).toBeInstanceOf(Error)
		store.save = save
		p.source.write([{ row: '1', field: 'title', value: 'Two' }])
		await settle()
		expect(p.error).toBe(null)
		expect(store.saves).toHaveLength(1)
		p.clear()
		await settle()
		expect((await open(store)).field('title').name).toBe('Title')
	})

	it('restores at once from localStorage, and leaves a whole source saved under the key alone', () => {
		const map = new Map<string, string>()
		const storage = { getItem: (k: string): string | null => map.get(k) ?? null, setItem: (k: string, v: string): void => void map.set(k, v), removeItem: (k: string): void => void map.delete(k) }
		const make = (only?: 'settings') => persistSource(new MemorySource(structuredClone(FIELDS), structuredClone(ROWS)), { key: 'n', storage, only })
		make('settings').source.updateField('title', { name: 'Name' })
		expect(make('settings').source.fields[0].name).toBe('Name')
		// Settings alone never replace a whole source's rows.
		expect(make().source.rows).toEqual(['1'])
		expect(make().restored).toBe(false)
	})
})
