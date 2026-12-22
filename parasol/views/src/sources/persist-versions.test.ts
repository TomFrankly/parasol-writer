/**
 * persistSource between two versions of an app: the data one version saved, opened by another. A
 * person never picks when this happens: a deploy does it, or a tab (or an offline copy) that's still
 * on the old version.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Field } from '../core/model'
import { MemorySource } from './memory.svelte'
import { persistSource, type PersistOptions, type SavedSource } from './persist.svelte'

afterEach(() => localStorage.clear())

const NAME: Field = { id: 'name', name: 'Name', type: 'text', primary: true }
const DUE: Field = { id: 'due', name: 'Due', type: 'date' }
const seed = () => [{ id: 'seed', values: { name: 'Welcome' } }]
const mine = { rows: [{ id: 'mine', values: { name: 'My work' } }], fields: [NAME] }

/** One visit of a version of the app. `store` is a database that answers later. */
function app(over: Partial<PersistOptions> = {}, fields: Field[] = [NAME]) {
	return persistSource(new MemorySource(fields, seed()), { key: 'tasks', ...over })
}
const database = (at?: unknown) => {
	const kept = new Map<string, unknown>(at === undefined ? [] : [['tasks', at]])
	return { kept, load: (key: string) => (kept.get(key) ?? null) as SavedSource | null, save: (key: string, value: unknown): void => void kept.set(key, structuredClone(value)) }
}
const texts = (saved: unknown) => JSON.stringify(saved)

describe('a new version of the app with data saved by the old one', () => {
	it('the version raised with no `migrate`: the work is still in storage after an edit, or the app is told', () => {
		localStorage.setItem('tasks', texts({ v: 1, ...mine }))
		const onError = vi.fn()
		const kept = app({ version: 2, onError })
		kept.source.write([{ row: 'seed', field: 'name', value: 'Hello' }])
		const all = Object.values(localStorage).join()
		expect(all.includes('My work') || !!kept.error || onError.mock.calls.length > 0).toBe(true)
	})

	it('a property the new version adds in its code is there', () => {
		localStorage.setItem('tasks', texts({ v: 1, ...mine }))
		const { source } = app({}, [NAME, DUE])
		expect(source.data.map((r) => r.id)).toEqual(['mine'])
		expect(source.fields.map((f) => f.id)).toContain('due')
	})

	it('a `migrate` that throws leaves the old data in storage', () => {
		localStorage.setItem('tasks', texts({ v: 1, ...mine }))
		const kept = app({
			version: 2,
			migrate: () => {
				throw new Error('Bug in the new version')
			},
		})
		expect(kept.error).toBeInstanceOf(Error)
		kept.source.write([{ row: 'seed', field: 'name', value: 'Hello' }])
		expect(Object.values(localStorage).join()).toContain('My work')
	})

	it('a `migrate` that throws with a `store` leaves the old data there', async () => {
		const store = database({ v: 1, ...mine })
		const kept = app({
			version: 2,
			store,
			migrate: () => {
				throw new Error('Bug in the new version')
			},
		})
		await kept.ready.catch(() => {})
		kept.source.write([{ row: 'seed', field: 'name', value: 'Hello' }])
		await kept.flush().catch(() => {})
		expect(texts([...store.kept.values()])).toContain('My work')
	})

	it('a `migrate` carries it over', () => {
		localStorage.setItem('tasks', texts({ v: 1, ...mine }))
		const { source } = app({ version: 2, migrate: (saved) => ({ ...(saved as SavedSource), fields: [NAME, DUE] }) }, [NAME, DUE])
		expect(source.data.map((r) => r.id)).toEqual(['mine'])
		expect(source.fields.map((f) => f.id)).toEqual(['name', 'due'])
	})
})

describe('an old version of the app (a tab left open, an offline copy) with data the new one saved', () => {
	it('localStorage: an edit in it doesn’t replace the new version’s data', () => {
		localStorage.setItem('tasks', texts({ v: 2, ...mine }))
		const { source } = app()
		source.write([{ row: 'seed', field: 'name', value: 'Hello' }])
		expect(Object.values(localStorage).join()).toContain('My work')
	})

	it('a store: an edit in it doesn’t replace the new version’s data', async () => {
		const store = database({ v: 2, ...mine })
		const kept = app({ store })
		await kept.ready
		kept.source.write([{ row: 'seed', field: 'name', value: 'Hello' }])
		await kept.flush().catch(() => {})
		expect(texts([...store.kept.values()])).toContain('My work')
	})

	it('it says it can’t read it (`error`), so the app doesn’t show an empty app', async () => {
		const kept = app({ store: database({ v: 2, ...mine }) })
		await kept.ready
		expect(kept.error).toBeTruthy()
	})
})

it('data that isn’t JSON is kept when the person goes on', () => {
	localStorage.setItem('tasks', texts({ v: 1, ...mine }).slice(0, -2))
	const { source } = app()
	source.write([{ row: 'seed', field: 'name', value: 'Hello' }])
	expect(Object.values(localStorage).join()).toContain('My work')
})
