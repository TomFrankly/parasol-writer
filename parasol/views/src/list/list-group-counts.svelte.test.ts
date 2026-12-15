// A list grouped many ways draws every group (its height is the same however it loads), and only
// the headings near the screen roll their counts as rows come: the rest show theirs plain, so a part
// doesn't set off a roll in every heading of the list.
import '@testing-library/jest-dom/vitest'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/svelte'
import ViewHost from '../ViewHost.svelte'
import { MemorySource } from '../sources/memory.svelte'
import { makeView, type Field } from '../core'
import { loadAll } from '../load-all'

beforeAll(loadAll)
afterEach(cleanup)

const GROUPS = 60
const FIELDS: Field[] = [
	{ id: 'name', name: 'Name', type: 'text', primary: true },
	{ id: 'stage', name: 'Stage', type: 'choice', options: Array.from({ length: GROUPS }, (_, i) => ({ id: `o${i}`, label: `Option ${i}`, hue: 'gray' as const })) },
]
const ROWS = Array.from({ length: GROUPS * 2 }, (_, i) => ({ id: `r${i}`, values: { name: `Row ${i}`, stage: `o${i % GROUPS}` } }))

describe('a list with many groups', () => {
	it('rolls the counts of the headings near the screen, and shows the rest plain', async () => {
		const s = new MemorySource(structuredClone(FIELDS), structuredClone(ROWS))
		render(ViewHost, { source: s, view: { ...makeView(s.fields, { kind: 'list' }), group: { field: 'stage', collapsed: [] } } })
		await screen.findByRole('grid', { name: 'List' })
		const groups = await screen.findAllByTestId('list-group')
		expect(groups).toHaveLength(GROUPS)
		const rolls = (g: HTMLElement) => g.querySelectorAll('.parasol-roll-digit').length > 0
		expect(rolls(groups[0])).toBe(true)
		expect(rolls(groups.at(-1)!)).toBe(false)
		expect(groups.at(-1)!.querySelector('[data-slot="number-roll"]')).toHaveTextContent('2')
	})
})
