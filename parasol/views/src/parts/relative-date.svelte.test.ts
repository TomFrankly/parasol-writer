// A date field with Notion's Relative format (Field.dateFormat, flourish 62) shows its value
// from now with RelativeTime; without it, the date as before.
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { cleanup, render } from '@testing-library/svelte'
import ViewHost from '../ViewHost.svelte'
import { MemorySource } from '../sources/memory.svelte'
import { makeView } from '../core'
import type { Field } from '../core/model'
import { loadAll } from '../load-all'

// The layouts, the page's editor and the rich text field load on first use; these tests draw them at once.
beforeAll(loadAll)

afterEach(() => {
	cleanup()
	vi.useRealTimers()
})

describe('relative dates', () => {
	it('shows a Relative date from now, and a plain date as a date', () => {
		vi.useFakeTimers({ now: new Date(2026, 10, 24, 16, 12), toFake: ['Date'] })
		const fields: Field[] = [
			{ id: 'name', name: 'Name', type: 'text', primary: true },
			{ id: 'edited', name: 'Edited', type: 'date', dateFormat: 'relative' },
			{ id: 'due', name: 'Due', type: 'date' },
		]
		const source = new MemorySource(fields, [{ id: 'a', values: { name: 'A', edited: new Date(2026, 10, 24, 16, 7).toISOString(), due: '2026-11-23' } }])
		const view = $state(makeView(fields, { kind: 'table' }))
		render(ViewHost, { source, view })
		const cell = (f: string) => document.querySelector(`[data-cell][data-row="a"][data-field="${f}"]`)!
		const rel = cell('edited').querySelector('[data-slot="relative-time"]')
		expect(rel?.textContent).toContain('5 minutes ago')
		expect(cell('due').querySelector('[data-slot="relative-time"]')).toBeNull()
		expect(cell('due').textContent).toContain('2026')
	})
})
