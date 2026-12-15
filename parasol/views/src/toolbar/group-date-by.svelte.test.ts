// The Group panel's "Date by": shown when the view groups by a date, it splits the rows by the
// day, week, month or year, or relative to today, and "Start week on Monday" moves week groups.
import '@testing-library/jest-dom/vitest'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/svelte'
import { flushSync } from 'svelte'
import GroupPanel from './GroupPanel.svelte'
import { MemorySource } from '../sources/memory.svelte'
import { ViewModel } from '../view-model.svelte'
import { makeView, type Field, type ViewConfig } from '../core'
import { loadAll } from '../load-all'

beforeAll(loadAll)
afterEach(cleanup)

const FIELDS: Field[] = [
	{ id: 'name', name: 'Name', type: 'text', primary: true },
	{ id: 'due', name: 'Due', type: 'date' },
	{ id: 'note', name: 'Note', type: 'text' },
]
// Nov 29, 2026 is a Sunday; Nov 30 a Monday.
const ROWS = [
	{ id: 'a', values: { name: 'A', due: '2026-11-29' } },
	{ id: 'b', values: { name: 'B', due: '2026-11-30' } },
	{ id: 'c', values: { name: 'C', due: '2026-12-01' } },
	{ id: 'd', values: { name: 'D', due: '2027-01-04' } },
]
function model(field = 'due') {
	const s = new MemorySource(structuredClone(FIELDS), structuredClone(ROWS))
	const view = $state<ViewConfig>({ ...makeView(s.fields, { kind: 'table' }), group: { field, collapsed: [] } })
	return { view, vm: new ViewModel(s, view) }
}
const keys = (vm: ViewModel) => vm.result.groups!.map((g) => `${g.key} ${g.rows.length}`)

describe('Date by', () => {
	it('is offered only for a date property', () => {
		render(GroupPanel, { vm: model('note').vm })
		expect(screen.queryByTestId('group-date-by')).toBeNull()
	})

	it('groups by month until another is picked, and back', async () => {
		const { vm, view } = model()
		render(GroupPanel, { vm })
		expect(keys(vm)).toEqual(['2026-11 2', '2026-12 1', '2027-01 1'])
		expect(screen.getByTestId('group-date-by-pick')).toHaveTextContent('Month')
		for (const [id, want] of [
			['year', ['2026 3', '2027 1']],
			['day', ['2026-11-29 1', '2026-11-30 1', '2026-12-01 1', '2027-01-04 1']],
			['week', ['w:2026-11-29 3', 'w:2027-01-03 1']],
		] as const) {
			await fireEvent.click(screen.getByTestId('group-date-by-pick'))
			await fireEvent.click(await screen.findByTestId(`group-date-by-${id}`))
			flushSync()
			expect(view.group!.dateBy).toBe(id)
			expect(keys(vm), id).toEqual(want)
		}
		await fireEvent.click(screen.getByTestId('group-mondays'))
		flushSync()
		expect(keys(vm)).toEqual(['w:2026-11-23 1', 'w:2026-11-30 2', 'w:2027-01-04 1'])
		await fireEvent.click(screen.getByTestId('group-date-by-pick'))
		await fireEvent.click(await screen.findByTestId('group-date-by-month'))
		flushSync()
		expect(view.group!.dateBy).toBeUndefined()
		expect(keys(vm)).toEqual(['2026-11 2', '2026-12 1', '2027-01 1'])
	})
})
