import { expect, test } from 'vitest'
import { SettingsSync } from './settings-sync'
import type { SavedSetting } from './types'

function setup(rows: SavedSetting[], local: Record<string, string> = {}) {
	const kept = new Map(Object.entries(local))
	const errors: string[] = []
	let fails = false
	const store = {
		load: async () => rows,
		save: async (name: string, value: string, id: string | null) => {
			if (fails) throw new Error('No access')
			const to = id ?? `new-${rows.length}`
			rows = [...rows.filter((r) => r.id !== to), { id: to, name, value }]
			return to
		},
	}
	const sync = new SettingsSync(store, { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => void kept.set(k, v), removeItem: (k) => void kept.delete(k) }, (m) => errors.push(m))
	return { sync, kept, errors, rows: () => rows, fail: (on: boolean) => (fails = on) }
}

test('rows go in storage, a setting with no row goes back to its default, and nothing else is touched', async () => {
	const s = setup([{ id: 'a', name: 'Theme', value: '{"choice":"light"}' }], { 'parasol-writer:look': '{}', 'writer-notion-test:token': 'secret' })
	await s.sync.load()
	expect(Object.fromEntries([...s.kept].filter(([k]) => k !== 'writer-notion:sent'))).toEqual({ 'parasol-writer:theme': '{"choice":"light"}', 'writer-notion-test:token': 'secret' })
	await s.sync.send()
	expect(s.rows()).toHaveLength(1)
})

test('a change goes to its row, a new setting gets one row, and the token is never sent', async () => {
	const s = setup([{ id: 'a', name: 'Theme', value: '{"choice":"light"}' }])
	await s.sync.load()
	s.kept.set('parasol-writer:theme', '{"choice":"dark"}').set('parasol:writing', '{"a":1}').set('writer-notion-test:token', 'secret')
	await Promise.all([s.sync.send(), s.sync.send()])
	s.kept.set('parasol:writing', '{"a":2}')
	await s.sync.send()
	expect(s.rows().map((r) => [r.name, r.value])).toEqual([['Theme', '{"choice":"dark"}'], ['Editor', '{"a":2}']])
})

test('a save that failed says so and is tried again', async () => {
	const s = setup([])
	await s.sync.load()
	s.kept.set('parasol:writing', '{"a":1}')
	s.fail(true)
	await s.sync.send()
	expect(s.errors.at(-1)).toContain('No access')
	s.fail(false)
	await s.sync.send()
	expect(s.errors.at(-1)).toBe('')
	expect(s.rows()).toHaveLength(1)
})

test('a row edited into something that isn’t JSON is left alone', async () => {
	const s = setup([{ id: 'a', name: 'Theme', value: 'oops' }])
	await s.sync.load()
	await s.sync.send()
	expect(s.kept.has('parasol-writer:theme')).toBe(false)
	expect(s.rows()[0].value).toBe('oops')
})

test('a second visit keeps what changed here, and takes what changed somewhere else', async () => {
	const first = setup([{ id: 'a', name: 'Theme', value: '1' }, { id: 'b', name: 'Look', value: '1' }])
	await first.sync.load()
	first.kept.set('parasol-writer:theme', '2')
	const taken: string[] = []
	const rows = [{ id: 'a', name: 'Theme', value: '1' }, { id: 'b', name: 'Look', value: '3' }]
	const saved: string[] = []
	const sync = new SettingsSync(
		{ load: async () => rows, save: async (name, value, id) => (saved.push(`${name}=${value}`), id ?? 'new') },
		{ getItem: (k) => first.kept.get(k) ?? null, setItem: (k, v) => void first.kept.set(k, v), removeItem: (k) => void first.kept.delete(k) },
		() => {},
		(key, was, now) => taken.push(`${key} ${was} ${now}`),
	)
	expect(sync.known).toBe(true)
	await sync.send()
	expect(saved).toEqual([])
	await sync.load()
	await sync.send()
	expect(taken).toEqual(['parasol-writer:look 1 3'])
	expect(saved).toEqual(['Theme=2'])
})
