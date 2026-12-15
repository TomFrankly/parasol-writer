// A board's sub-groups, drawn (ViewConfig.subgroup): the column heads once (count, summary, the
// reorder key), a row per sub-group with its own cards in every column, New and a drop that give
// both values in one undo step, folded sub-groups saved in the view, Load more in a sub-group's
// column, a card's sub-item count, and the board's arrow keys. A view without the setting, and a
// table or list with it, draw as they did.
import '@testing-library/jest-dom/vitest'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/svelte'
import { flushSync, tick } from 'svelte'
import ViewHost from '../ViewHost.svelte'
import { MemorySource, type MemoryRow } from '../sources/memory.svelte'
import { ViewModel } from '../view-model.svelte'
import { makeView, type Field, type GroupRule, type ViewConfig, type ViewKind } from '../core'
import { loadAll } from '../load-all'

beforeAll(loadAll)
afterEach(cleanup)
vi.setConfig({ testTimeout: 20_000 })

const opt = (id: string, label: string) => ({ id, label, hue: 'gray' as const })
const FIELDS: Field[] = [
	{ id: 'name', name: 'Name', type: 'text', primary: true },
	{ id: 'stage', name: 'Stage', type: 'choice', options: [opt('todo', 'To do'), opt('done', 'Done')] },
	{ id: 'team', name: 'Team', type: 'choice', options: [opt('red', 'Red'), opt('blue', 'Blue')] },
	{ id: 'parent', name: 'Parent', type: 'text' },
	{ id: 'hours', name: 'Hours', type: 'number' },
]
const ROWS: MemoryRow[] = [
	{ id: 'a', values: { name: 'Alpha', stage: 'todo', team: 'red', hours: 1 } },
	{ id: 'b', values: { name: 'Beta', stage: 'done', team: 'red', hours: 2 } },
	{ id: 'c', values: { name: 'Gamma', stage: 'todo', team: 'blue', hours: 4 } },
	{ id: 'd', values: { name: 'Delta', stage: 'todo', team: 'red', hours: 8 } },
]
const SUB: GroupRule = { field: 'team', collapsed: [] }
const source = (rows: MemoryRow[] = ROWS) => new MemorySource(structuredClone(FIELDS), structuredClone(rows))
const config = (kind: ViewKind, more: Partial<ViewConfig> = {}): ViewConfig => ({ ...makeView(FIELDS, { kind }), group: { field: 'stage', collapsed: [] }, ...more })
function show(more: Partial<ViewConfig> = {}, rows: MemoryRow[] = ROWS, kind: ViewKind = 'board') {
	const s = source(rows)
	const view = $state(config(kind, more))
	render(ViewHost, { source: s, view })
	return { s, view }
}
function model(more: Partial<ViewConfig> = {}) {
	const s = source()
	const view = $state(config('board', { subgroup: { ...SUB }, ...more }))
	return { s, view, vm: new ViewModel(s, view) }
}
const subgroups = () => screen.getAllByTestId('board-subgroup')
const sub = (key: string) => subgroups().find((el) => el.dataset.key === key)!
const column = (subKey: string, key: string) => within(sub(subKey)).getAllByTestId('board-subgroup-column').find((el) => el.dataset.key === key)!
const cards = (el: HTMLElement) => [...el.querySelectorAll<HTMLElement>('[data-row-id]')].map((c) => c.dataset.rowId)
const press = async (el: HTMLElement) => {
	await fireEvent.click(el)
	flushSync()
}

describe('a board with sub-groups, drawn', () => {
	it('draws the column heads once, then a row of the board per sub-group with its cards under each column', async () => {
		show({ subgroup: { ...SUB } })
		await screen.findByTestId('board-subgroups')
		expect(subgroups().map((el) => el.getAttribute('aria-label'))).toEqual(['Red', 'Blue'])
		expect(screen.getAllByTestId('board-column-head').map((h) => h.dataset.key)).toEqual(['todo', 'done'])
		expect(cards(column('red', 'todo'))).toEqual(['a', 'd'])
		expect(cards(column('red', 'done'))).toEqual(['b'])
		expect(cards(column('blue', 'todo'))).toEqual(['c'])
		expect(cards(column('blue', 'done'))).toEqual([])
		// The board's own columns aren't drawn beside them.
		expect(screen.queryByTestId('board-column')).toBeNull()
	})

	it('column heads keep their count, their summary and their reorder key; a sub-group counts its cards the same way', async () => {
		const { view } = show({ group: { field: 'stage', collapsed: [], order: { by: 'summary', kind: 'sum', field: 'hours', dir: 'desc' } }, subgroup: { ...SUB } })
		await screen.findByTestId('board-subgroups')
		const heads = screen.getAllByTestId('board-column-head')
		expect(heads.map((h) => h.textContent?.replace(/\s+/g, ' ').trim())).toEqual(['To do 3Sum 13', 'Done 1Sum 2'])
		expect(heads.map((h) => h.dataset.flipKey)).toEqual(['column:todo', 'column:done'])
		const titles = screen.getAllByTestId('board-subgroup-toggle').map((t) => t.textContent?.replace(/\s+/g, ' ').trim())
		expect(titles).toEqual(['Red 3', 'Blue 1'])
		// A sub-group ordered by a summary shows it too.
		view.subgroup!.order = { by: 'summary', kind: 'sum', field: 'hours', dir: 'asc' }
		flushSync()
		expect(screen.getAllByTestId('board-subgroup-toggle').map((t) => t.textContent?.replace(/\s+/g, ' ').trim())).toEqual(['Blue 1 Sum 4', 'Red 3 Sum 11'])
	})

	it('numbers every grid row once, in order, up to the row count', async () => {
		show({ subgroup: { ...SUB } })
		const grid = await screen.findByRole('grid', { name: 'Board' })
		await screen.findByTestId('board-subgroups')
		const idx = [...grid.querySelectorAll('[role=row]')].map((r) => Number(r.getAttribute('aria-rowindex')))
		// Heads; Red (heading, To do: a d New, Done: b New); Blue (heading, To do: c New, Done: New).
		expect(idx).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
		expect(grid).toHaveAttribute('aria-rowcount', '11')
	})

	it('New in a sub-group\'s column gives the card both values, in one undo step', async () => {
		const { s } = show({ subgroup: { ...SUB } })
		await screen.findByTestId('board-subgroups')
		const before = s.rows.length
		await press(within(column('blue', 'done')).getByRole('button', { name: 'New in Done, Blue' }))
		const id = s.rows.at(-1)!
		expect(s.rows).toHaveLength(before + 1)
		expect(s.cell(id, 'stage').value).toBe('done')
		expect(s.cell(id, 'team').value).toBe('blue')
		expect(cards(column('blue', 'done'))).toEqual([id])
		s.undo!()
		flushSync()
		expect(s.rows).toHaveLength(before)
	})

	it('New in the "No …" sub-group leaves that property empty', () => {
		const { s, vm } = model({ subgroup: { ...SUB, keepEmpty: true } })
		const id = vm.addRowIn('todo', '__none')!
		expect(s.cell(id, 'stage').value).toBe('todo')
		expect(s.cell(id, 'team').value ?? null).toBeNull()
	})

	it('saves a folded sub-group in the view, hides its cards, and keeps folded columns', async () => {
		const { view } = show({ subgroup: { ...SUB } })
		await screen.findByTestId('board-subgroups')
		const toggle = () => within(sub('red')).getByTestId('board-subgroup-toggle')
		expect(toggle()).toHaveAttribute('aria-expanded', 'true')
		await press(toggle())
		expect(view.subgroup!.collapsed).toEqual(['red'])
		expect(toggle()).toHaveAttribute('aria-expanded', 'false')
		expect(cards(sub('red'))).toEqual([])
		expect(cards(sub('blue'))).toEqual(['c'])
		// What a reload reads back: the saved view draws it folded.
		cleanup()
		show(JSON.parse(JSON.stringify({ subgroup: view.subgroup })))
		await screen.findByTestId('board-subgroups')
		expect(toggle()).toHaveAttribute('aria-expanded', 'false')
		cleanup()
		const again = show({ subgroup: { ...SUB } })
		await screen.findByTestId('board-subgroups')
		await press(screen.getByRole('button', { name: 'Collapse Done' }))
		expect(again.view.group!.collapsed).toEqual(['done'])
		expect(screen.getByRole('button', { name: /^Expand Done, a card/ })).toBeInTheDocument()
		expect(within(sub('red')).getAllByTestId('board-subgroup-column').map((el) => el.dataset.key)).toEqual(['todo'])
	})

	it('draws Load more at the foot of a sub-group\'s column, and it loads that column alone', async () => {
		const many = Array.from({ length: 7 }, (_, i) => ({ id: `r${i}`, values: { name: `Card ${i}`, stage: 'todo', team: i < 5 ? 'red' : 'blue', hours: 1 } }))
		show({ subgroup: { ...SUB }, loadLimit: 2 }, many)
		await screen.findByTestId('board-subgroups')
		expect(cards(column('red', 'todo'))).toEqual(['r0', 'r1'])
		expect(cards(column('blue', 'todo'))).toEqual(['r5', 'r6'])
		expect(within(column('blue', 'todo')).queryByTestId('load-more')).toBeNull()
		expect(within(column('red', 'done')).queryByTestId('load-more')).toBeNull()
		// Counts read every card, drawn or not.
		expect(screen.getAllByTestId('board-column-head')[0]).toHaveTextContent(/ 7$/)
		expect(within(sub('red')).getByTestId('board-subgroup-toggle')).toHaveTextContent(/ 5$/)
		await press(within(column('red', 'todo')).getByTestId('load-more'))
		expect(cards(column('red', 'todo'))).toEqual(['r0', 'r1', 'r2', 'r3'])
		expect(cards(column('blue', 'todo'))).toEqual(['r5', 'r6'])
		await press(within(column('red', 'todo')).getByTestId('load-more'))
		expect(cards(column('red', 'todo'))).toHaveLength(5)
		expect(screen.queryByTestId('load-more')).toBeNull()
	})

	it('a card still counts its sub-items, and opens them in its own sub-group', async () => {
		const rows = [
			{ id: 'p', values: { name: 'Parent', stage: 'todo', team: 'red' } },
			{ id: 'p1', values: { name: 'Child one', stage: 'todo', team: 'blue', parent: 'p' } },
			{ id: 'p2', values: { name: 'Child two', stage: 'done', team: 'red', parent: 'p' } },
			{ id: 'q', values: { name: 'Other', stage: 'todo', team: 'blue' } },
		]
		show({ subgroup: { ...SUB }, subitems: { field: 'parent', onCards: 'nested' } }, rows)
		await screen.findByTestId('board-subgroups')
		const count = () => within(document.querySelector<HTMLElement>('[data-row-id="p"]')!).getByTestId('subitem-count')
		expect(count()).toHaveTextContent('2')
		expect(count()).toHaveAccessibleName('Show 2 sub-items')
		expect(cards(column('red', 'todo'))).toEqual(['p'])
		await press(count())
		expect(cards(column('red', 'todo'))).toEqual(['p', 'p1', 'p2'])
		expect(cards(column('blue', 'todo'))).toEqual(['q'])
	})

	it('the arrow keys are the board\'s own: ← → across a sub-group\'s columns, ↓ ↑ down a column and on into the next sub-group', async () => {
		show({ subgroup: { ...SUB } })
		await screen.findByTestId('board-subgroups')
		const el = screen.getByTestId('board')
		const key = (k: string) => fireEvent.keyDown(el, { key: k })
		const picked = () => [...document.querySelectorAll<HTMLElement>('[data-row-id][aria-selected="true"]')].map((c) => c.dataset.rowId)
		await tick()
		await key('ArrowDown')
		expect(picked()).toEqual(['a'])
		await key('ArrowRight')
		expect(picked()).toEqual(['b'])
		await key('ArrowLeft')
		expect(picked()).toEqual(['a'])
		await key('ArrowDown')
		expect(picked()).toEqual(['d'])
		await key('ArrowDown')
		expect(picked()).toEqual(['c'])
		await key('ArrowDown')
		expect(picked()).toEqual(['c'])
		await key('ArrowUp')
		expect(picked()).toEqual(['d'])
	})
})

describe('moving a card between sub-groups', () => {
	it('gives it the column\'s value and the sub-group\'s, in one undo step', () => {
		const { s, vm } = model()
		vm.moveRowsBefore(['a'], null, { from: 'todo', to: 'done' }, { from: 'red', to: 'blue' })
		expect([s.cell('a', 'stage').value, s.cell('a', 'team').value]).toEqual(['done', 'blue'])
		expect(vm.note).toBe('Moved a card')
		vm.undo()
		expect([s.cell('a', 'stage').value, s.cell('a', 'team').value]).toEqual(['todo', 'red'])
	})

	it('down the same column changes the sub-group alone; lands before the card it was dropped on', () => {
		const { s, vm } = model()
		vm.moveRowsBefore(['d'], 'c', { from: 'todo', to: 'todo' }, { from: 'red', to: 'blue' })
		expect([s.cell('d', 'stage').value, s.cell('d', 'team').value]).toEqual(['todo', 'blue'])
		expect(vm.result.subgroups!.find((x) => x.key === 'blue')!.groups[0].rows).toEqual(['d', 'c'])
	})

	it('dropped at the end of a sub-group\'s column, it lands after that column\'s last card there', () => {
		const { vm } = model()
		vm.moveRowsBefore(['a'], null, { from: 'todo', to: 'todo' }, { from: 'red', to: 'blue' })
		expect(vm.result.subgroups!.find((x) => x.key === 'blue')!.groups[0].rows).toEqual(['c', 'a'])
	})

	it('reorders within a sub-group\'s column, and a drop back where it was is no step', () => {
		const { s, vm } = model()
		vm.moveRowsBefore(['d'], 'a', { from: 'todo', to: 'todo' }, { from: 'red', to: 'red' })
		expect(vm.result.subgroups![0].groups[0].rows).toEqual(['d', 'a'])
		expect(s.cell('d', 'team').value).toBe('red')
		const order = [...s.rows]
		vm.note = ''
		vm.moveRowsBefore(['a'], null, { from: 'todo', to: 'todo' }, { from: 'red', to: 'red' })
		expect(s.rows).toEqual(order)
		expect(vm.note).toBe('')
	})

	it('a sub-group property that can\'t take a group\'s value takes no card from another sub-group', () => {
		const s = new MemorySource(structuredClone(FIELDS.map((f) => (f.id === 'team' ? { ...f, readOnly: true } : f))), structuredClone(ROWS))
		const vm = new ViewModel(s, config('board', { subgroup: { ...SUB } }))
		expect(vm.canMoveSubgroup).toBe(false)
		vm.moveRowsBefore(['a'], null, { from: 'todo', to: 'done' }, { from: 'red', to: 'blue' })
		expect([s.cell('a', 'stage').value, s.cell('a', 'team').value]).toEqual(['done', 'red'])
	})
})

describe('without sub-groups, and in other layouts', () => {
	it('a board with no sub-group draws its columns as before', async () => {
		show()
		await screen.findByTestId('board')
		expect(screen.queryByTestId('board-subgroups')).toBeNull()
		expect(screen.getAllByTestId('board-column').map((el) => el.dataset.key)).toEqual(['todo', 'done'])
		expect(document.querySelector('[data-drop-subgroup]')).toBeNull()
		// Its rows and the row with New group under them.
		expect(screen.getByTestId('board')).toHaveAttribute('aria-rowcount', '9')
	})

	for (const kind of ['table', 'list'] as const) {
		it(`a ${kind} with the setting draws exactly what it draws without it`, async () => {
			const html = async (more: Partial<ViewConfig>) => {
				show({ id: 'v', ...more }, ROWS, kind)
				const el = await screen.findByTestId(kind)
				// Ids the kit numbers as it draws differ from one mount to the next.
				const out = el.outerHTML.replace(/bits-c?\d+/g, 'id')
				cleanup()
				return out
			}
			expect(await html({ subgroup: { ...SUB } })).toBe(await html({}))
		})
	}
})
