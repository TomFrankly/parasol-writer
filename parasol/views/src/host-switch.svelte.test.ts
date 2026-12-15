// An app shows the open database's current view through a $derived (`view={shown}`). After the
// database changed, picking another of its views changed nothing on screen. A cleanup reading the
// model on the way out worked the new view out from outside any effect, and Svelte (before 5.58.1)
// then stopped telling the app's $derived about its views' changes. ViewHost now reads its view and
// source props in one effect only.
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { cleanup, render } from '@testing-library/svelte'
import { flushSync, tick } from 'svelte'
import HostSwitchFixture from './HostSwitchFixture.svelte'
import { loadAll } from './load-all'
import type { ViewKind } from './core'

beforeAll(loadAll)
afterEach(() => {
	cleanup()
	localStorage.clear()
})
const settle = async () => {
	flushSync()
	await tick()
	await new Promise((r) => setTimeout(r, 0))
	flushSync()
}

const KINDS: ViewKind[] = ['table', 'list', 'gallery', 'board', 'calendar', 'graph']

describe('a $derived view after the database changes', () => {
	for (const keyed of [false, true])
	for (const first of KINDS) {
		const other = first === 'list' ? 'table' : 'list'
		it(`follows its views from a ${first}${keyed ? ', a new host per database' : ''}`, async () => {
			const api: { go?: (id: string) => void; select?: (db: string, view: string) => void; shown?: string } = {}
			render(HostSwitchFixture, { props: { kinds: [first, other], keyed, api } })
			await settle()
			api.go!('b')
			await settle()
			expect(api.shown).toBe('b0')
			api.select!('b', 'b1')
			await settle()
			expect(api.shown).toBe('b1')
			api.go!('a')
			await settle()
			api.select!('a', 'a1')
			await settle()
			expect(api.shown).toBe('a1')
		})
	}
})
