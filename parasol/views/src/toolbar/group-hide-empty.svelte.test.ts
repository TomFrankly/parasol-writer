// The Group panel's "Hide empty groups": a plain switch. Turned on and off again it leaves
// `hideEmpty: false` in the view, which reads exactly as a view that never had the setting, on a
// board and on a filtered table, as does a saved view that already holds `false`.
import '@testing-library/jest-dom/vitest'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/svelte'
import { flushSync } from 'svelte'
import GroupPanel from './GroupPanel.svelte'
import { MemorySource } from '../sources/memory.svelte'
import { ViewModel } from '../view-model.svelte'
import { makeView, runQuery, type Field, type ViewConfig, type ViewKind } from '../core'
import { loadAll } from '../load-all'

beforeAll(loadAll)
afterEach(cleanup)

const opt = (id: string, label: string) => ({ id, label, hue: 'gray' as const })
const FIELDS: Field[] = [
	{ id: 'name', name: 'Name', type: 'text', primary: true },
	{ id: 'stage', name: 'Stage', type: 'choice', options: [opt('todo', 'To do'), opt('doing', 'Doing'), opt('done', 'Done')] },
]
const ROWS = [
	{ id: 'a', values: { name: 'Alpha', stage: 'todo' } },
	{ id: 'b', values: { name: 'Beta', stage: 'todo' } },
	{ id: 'c', values: { name: 'Gamma', stage: 'done' } },
]
function model(kind: ViewKind, more: Partial<ViewConfig> = {}) {
	const s = new MemorySource(structuredClone(FIELDS), structuredClone(ROWS))
	const view = $state<ViewConfig>({ ...makeView(s.fields, { kind }), group: { field: 'stage', collapsed: [] }, ...more })
	return { s, view, vm: new ViewModel(s, view) }
}
const labels = (vm: ViewModel) => vm.result.groups!.map((g) => `${g.label} ${g.rows.length}`)
const FILTER = { filters: [{ id: 'f', field: 'name', op: 'contains', value: 'Gamma' }] }

describe('Hide empty groups, on and off again', () => {
	it('leaves a board as it was: its columns, and no empty "No …" column', async () => {
		const { vm, view } = model('board')
		const before = structuredClone(vm.result)
		expect(labels(vm)).toEqual(['To do 2', 'Doing 0', 'Done 1'])
		render(GroupPanel, { vm })
		const sw = screen.getByRole('switch')
		await fireEvent.click(sw)
		flushSync()
		expect(view.group!.hideEmpty).toBe(true)
		expect(labels(vm)).toEqual(['To do 2', 'Done 1'])
		await fireEvent.click(sw)
		flushSync()
		expect(view.group!.hideEmpty).toBe(false)
		expect(vm.result).toEqual(before)
	})

	it('leaves a filtered table as it was: without the groups the filter emptied', async () => {
		const { vm, view } = model('table', FILTER)
		const before = structuredClone(vm.result)
		expect(labels(vm)).toEqual(['Done 1'])
		render(GroupPanel, { vm })
		const sw = screen.getByRole('switch')
		await fireEvent.click(sw)
		await fireEvent.click(sw)
		flushSync()
		expect(view.group!.hideEmpty).toBe(false)
		expect(vm.result).toEqual(before)
	})

	it('reads a saved view that already holds `false` as one without the setting', () => {
		for (const kind of ['board', 'table', 'list'] as ViewKind[]) {
			for (const more of [{}, FILTER]) {
				const s = new MemorySource(structuredClone(FIELDS), structuredClone(ROWS))
				const saved: ViewConfig = JSON.parse(JSON.stringify({ ...makeView(s.fields, { kind }), ...more, group: { field: 'stage', collapsed: [], hideEmpty: false } }))
				const plain: ViewConfig = { ...saved, group: { field: 'stage', collapsed: [] } }
				expect(runQuery(s, saved)).toEqual(runQuery(s, plain))
			}
		}
	})

	it('the panel has the one switch for empty groups', () => {
		const { vm } = model('board')
		render(GroupPanel, { vm })
		expect(screen.getAllByRole('switch')).toHaveLength(1)
		expect(screen.getByText('Hide empty groups')).toBeInTheDocument()
	})
})
