// The table keys each drawn row by its id (a joined key costs Chrome a fresh hash per row, about a
// second for 387k rows); a row shown again in a second group gets a key of its own.
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { cleanup, render } from '@testing-library/svelte'
import { tick } from 'svelte'
import ViewHost from '../ViewHost.svelte'
import { MemorySource } from '../sources/memory.svelte'
import { makeView } from '../core'
import type { Field } from '../core/model'
import { loadAll } from '../load-all'

beforeAll(loadAll)
afterEach(cleanup)

const FIELDS: Field[] = [
	{ id: 'name', name: 'Name', type: 'text', primary: true },
	{ id: 'tags', name: 'Tags', type: 'multi', options: [{ id: 'x', label: 'Red' }, { id: 'y', label: 'Blue' }] },
]
const drawn = () => [...document.querySelectorAll<HTMLElement>('[data-row-id]')].map((el) => el.dataset.rowId)

describe('table row keys', () => {
	it('draws a row in two groups twice, and each row once ungrouped, through regrouping', async () => {
		const source = new MemorySource(structuredClone(FIELDS), [
			{ id: 'a', values: { name: 'Alpha', tags: ['x', 'y'] } },
			{ id: 'b', values: { name: 'Beta', tags: ['y'] } },
			{ id: 'c', values: { name: 'Gamma', tags: [] } },
		])
		const view = $state(makeView(source.fields, { kind: 'table' }))
		render(ViewHost, { source, view })
		await tick()
		expect(drawn().sort()).toEqual(['a', 'b', 'c'])
		view.group = { field: 'tags', collapsed: [] }
		await tick()
		expect(drawn().sort()).toEqual(['a', 'a', 'b', 'c'])
		view.group = undefined
		await tick()
		expect(drawn().sort()).toEqual(['a', 'b', 'c'])
	})
})
