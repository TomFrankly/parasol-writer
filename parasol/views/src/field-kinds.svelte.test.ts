// Field kinds in the views (parts/field-kinds): a kind's icon, its cell (given the row, able to
// decline, pressed from the keyboard), its editor in a table cell, on a row's page and for several
// rows at once, the add menus and the Type submenu, the app's header menu items, two sources with
// different kinds on one page, and a source with no kinds, which draws what it always did.
import '@testing-library/jest-dom/vitest'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/svelte'
import { createRawSnippet, flushSync, tick } from 'svelte'

// Icons by name in the DOM, so a test can say which one a header or a menu drew.
vi.mock('@parasolui/ui/icon', async (real) => ({ ...(await real<object>()), ParasolIcon: (await import('./parts/IconNameFixture.test.svelte')).default }))

import ViewHost from './ViewHost.svelte'
import Table from './table/Table.svelte'
import List from './list/List.svelte'
import ItemPage from './page/ItemPage.svelte'
import FieldsPanel from './toolbar/FieldsPanel.svelte'
import CellEditor from './parts/CellEditor.svelte'
import KindCell, { presses } from './parts/KindCellFixture.test.svelte'
import KindEditor, { opened } from './parts/KindEditorFixture.test.svelte'
import { fieldKinds, type FieldKind } from './parts/field-kinds'
import { fieldIcon } from './parts/field-ui'
import { setRefEditor } from './parts/ref-editor'
import { MemorySource } from './sources/memory.svelte'
import { ViewModel, type FieldMenuItem } from './view-model.svelte'
import { makeView, TYPES, type Field, type Value, type ViewKind } from './core'
import { loadAll } from './load-all'
import type { FieldKinds } from './core/kinds'

beforeAll(loadAll)
vi.setConfig({ testTimeout: 20_000 })
afterEach(() => {
	cleanup()
	setRefEditor(null)
	presses.length = 0
	opened.length = 0
})

const opt = (id: string, label: string) => ({ id, label, hue: 'gray' as const })
const KINDS: FieldKind[] = [
	{ id: 'status', type: 'choice', label: 'Status', icon: 'lucide:loader-circle', addable: true, field: { options: [opt('todo', 'To do'), opt('done', 'Done')] }, def: { ops: [{ id: 'open', label: 'is open', test: (v) => v !== 'done' }, ...TYPES.choice.ops] } },
	{ id: 'rating', type: 'number', label: 'Rating', icon: 'lucide:star', addable: true, cell: KindCell, editor: KindEditor, def: { freeText: false } },
	{ id: 'run', type: 'text', label: 'Button', icon: 'lucide:play', live: true, cell: KindCell, field: { readOnly: true } },
]
const FIELDS: Field[] = [
	{ id: 'name', name: 'Name', type: 'text', primary: true },
	{ id: 'state', name: 'State', type: 'choice', kind: 'status', options: [opt('todo', 'To do'), opt('done', 'Done')] },
	{ id: 'stars', name: 'Stars', type: 'number', kind: 'rating' },
	{ id: 'go', name: 'Go', type: 'text', kind: 'run', readOnly: true },
	{ id: 'note', name: 'Note', type: 'text', plain: true },
	{ id: 'total', name: 'Total', type: 'number', computed: 'Worked out', readOnly: true },
]
const ROWS = [
	{ id: 'a', values: { name: 'Alpha', state: 'todo', stars: 2, note: 'one' } },
	{ id: 'b', values: { name: 'Beta', state: 'done', note: 'two' } },
	{ id: 'c', values: { name: 'Gamma', state: 'todo', stars: 4, note: 'three' } },
]
function model(kinds: FieldKinds | undefined = fieldKinds(KINDS), kind: ViewKind = 'table') {
	const s = new MemorySource(structuredClone(FIELDS), structuredClone(ROWS), { kinds })
	const view = $state(makeView(s.fields, { kind }))
	return { s, vm: new ViewModel(s, view) }
}
const cell = (root: HTMLElement, row: string, field: string) => root.querySelector<HTMLElement>(`[data-cell][data-row="${row}"][data-field="${field}"]`)!
const iconIn = (el: Element | null) => el?.querySelector('[data-icon]')?.getAttribute('data-icon')
const settle = async () => {
	flushSync()
	await tick()
	flushSync()
}

describe("a kind's icon and label", () => {
	it('is the field\'s icon; a calculated field without one keeps Σ, a field with no kind its type\'s', () => {
		const kinds = fieldKinds(KINDS)
		expect(FIELDS.map((f) => fieldIcon(f, kinds))).toEqual(['lucide:type', 'lucide:loader-circle', 'lucide:star', 'lucide:play', 'lucide:type', 'lucide:sigma'])
		expect(FIELDS.map((f) => fieldIcon(f))).toEqual(['lucide:type', 'lucide:circle-chevron-down', 'lucide:hash', 'lucide:type', 'lucide:type', 'lucide:sigma'])
		// A calculated field of a kind with an icon shows the kind's.
		expect(fieldIcon({ type: 'number', kind: 'rating', computed: 'An average' }, kinds)).toBe('lucide:star')
	})

	it('shows in the table\'s headers and the Properties panel', () => {
		const { vm } = model()
		const t = render(Table, { vm })
		expect(['state', 'stars', 'go', 'note'].map((id) => iconIn(t.getByTestId(`header-menu-${id}`)))).toEqual(['lucide:loader-circle', 'lucide:star', 'lucide:play', 'lucide:type'])
		t.unmount()
		const p = render(FieldsPanel, { vm })
		expect([...p.container.querySelectorAll('[data-field-row="stars"] [data-icon]')].map((el) => el.getAttribute('data-icon'))).toContain('lucide:star')
	})
})

describe("a kind's cell", () => {
	it('draws the value with the row\'s id, in a table and in a list', async () => {
		const { vm } = model()
		const t = render(Table, { vm })
		const go = within(cell(t.container, 'b', 'go')).getByTestId('kind-cell')
		expect(go).toHaveAttribute('data-row-id', 'b')
		expect(go).toHaveAttribute('data-grid', 'true')
		expect(go).toHaveAttribute('tabindex', '-1')
		expect(within(cell(t.container, 'c', 'stars')).getByTestId('kind-cell')).toHaveTextContent('4 of 5')
		await fireEvent.click(go)
		expect(presses).toEqual(['go:b'])
		t.unmount()

		const l = model(undefined, 'list')
		const list = render(List, { vm: l.vm })
		const star = list.container.querySelector<HTMLElement>('[data-row-id="c"] [data-testid="kind-cell"]')!
		expect(star).toHaveAttribute('data-row-id', 'c')
		expect(star).toHaveAttribute('data-grid', 'false')
		expect(star).not.toHaveAttribute('tabindex')
	})

	it('can decline: the stored type\'s drawing shows', () => {
		const { vm } = model()
		const { container } = render(Table, { vm })
		// Beta has no rating: the fixture renders `builtin`, a number's empty text.
		const stars = cell(container, 'b', 'stars')
		expect(within(stars).queryByTestId('kind-cell')).toBeNull()
		expect(stars.querySelector('.dv-text.num')).toBeTruthy()
		// A field with no cell of its kind draws as its stored type: a status's tag.
		expect(cell(container, 'a', 'state').querySelector('.dv-tags')).toHaveTextContent('To do')
	})

	it('is pressed by Enter and by Space on its selected value (data-cell-press); another value starts its edit', async () => {
		const { vm } = model()
		const { container } = render(Table, { vm })
		const grid = container.querySelector<HTMLElement>('[role="grid"]')!
		vm.sel.pick({ row: 'c', field: 'go' })
		await fireEvent.keyDown(grid, { key: 'Enter' })
		await fireEvent.keyDown(grid, { key: ' ' })
		expect(presses).toEqual(['go:c', 'go:c'])
		expect(vm.sel.editing).toBeNull()
		// ⌘↵ still opens the row.
		await fireEvent.keyDown(grid, { key: 'Enter', metaKey: true })
		expect(presses).toHaveLength(2)
		expect(vm.opened).toBe('c')
		vm.close()
		vm.sel.pick({ row: 'c', field: 'note' })
		await fireEvent.keyDown(grid, { key: 'Enter' })
		expect(presses).toHaveLength(2)
		expect(vm.sel.editing).toEqual({ row: 'c', field: 'note' })
	})

	it('on a row\'s page is drawn value or not, outside the button that edits a value', async () => {
		const { vm } = model()
		const { container } = render(ItemPage, { vm, id: 'b', as: 'side' })
		await settle()
		const go = container.querySelector<HTMLElement>('dd[data-field="go"]')!
		const button = within(go).getByTestId('kind-cell')
		expect(button).toHaveAttribute('data-row-id', 'b')
		expect(button.closest('[data-parasol-field]')).toBeNull()
		expect(go).not.toHaveTextContent('Empty')
		await fireEvent.click(button)
		expect(presses).toEqual(['go:b'])
		// A rating with no value is still "Empty", as any value is.
		expect(container.querySelector('dd[data-field="stars"]')).toHaveTextContent('Empty')
	})
})

describe("a kind's editor", () => {
	it('in a table cell floats over the value, gets the row, and writes what it hands back', async () => {
		const { s, vm } = model()
		const { container } = render(Table, { vm })
		vm.startEdit({ row: 'a', field: 'stars' })
		await settle()
		const at = cell(container, 'a', 'stars')
		const box = at.querySelector('.dv-choose[data-testid="app-editor"]')!
		expect(box).toHaveAttribute('data-kind-editor', 'rating')
		expect(within(box as HTMLElement).getByTestId('kind-editor')).toBeTruthy()
		expect(opened).toEqual([{ field: 'stars', value: 2, seed: null, count: 1, rows: ['a'] }])
		await fireEvent.click(screen.getByTestId('kind-pick-5'))
		await settle()
		expect(s.cell('a', 'stars').value).toBe(5)
		expect(vm.sel.editing).toBeNull()
		expect(screen.queryByTestId('kind-editor')).toBeNull()
	})

	it('Cancel drops the edit; a range gets every row and one undo step', async () => {
		const { s, vm } = model()
		render(Table, { vm })
		vm.startEdit({ row: 'a', field: 'stars' })
		await settle()
		await fireEvent.click(screen.getByTestId('kind-cancel'))
		await settle()
		expect(s.cell('a', 'stars').value).toBe(2)
		expect(vm.sel.editing).toBeNull()

		vm.sel.pick({ row: 'a', field: 'stars' })
		vm.sel.pick({ row: 'c', field: 'stars' }, true)
		vm.startEdit({ row: 'a', field: 'stars' })
		await settle()
		expect(opened.at(-1)).toMatchObject({ count: 3, rows: ['a', 'b', 'c'] })
		await fireEvent.click(screen.getByTestId('kind-pick-1'))
		await settle()
		expect(s.rows.map((r) => s.cell(r, 'stars').value)).toEqual([1, 1, 1])
		s.undo()
		expect(s.rows.map((r) => s.cell(r, 'stars').value)).toEqual([2, null, 4])
	})

	it('a typed key opens it without the key when the kind isn\'t free text; Enter opens it too', async () => {
		const { vm } = model()
		const { container } = render(Table, { vm })
		const grid = container.querySelector<HTMLElement>('[role="grid"]')!
		vm.sel.pick({ row: 'b', field: 'stars' })
		await fireEvent.keyDown(grid, { key: '4' })
		await settle()
		expect(opened.at(-1)).toMatchObject({ field: 'stars', seed: null, rows: ['b'] })
		await fireEvent.click(screen.getByTestId('kind-cancel'))
		await settle()
		await fireEvent.keyDown(grid, { key: 'Enter' })
		await settle()
		expect(opened).toHaveLength(2)
	})

	it('on a row\'s page opens from the value and writes', async () => {
		const { s, vm } = model()
		const { container } = render(ItemPage, { vm, id: 'c', as: 'side' })
		await settle()
		await fireEvent.click(screen.getByTestId('page-prop-stars'))
		await settle()
		const box = container.querySelector('dd[data-field="stars"] .parasol-fields-edit .dv-choose')!
		expect(within(box as HTMLElement).getByTestId('kind-editor')).toBeTruthy()
		expect(opened.at(-1)).toMatchObject({ field: 'stars', value: 4, rows: ['c'] })
		await fireEvent.click(screen.getByTestId('kind-pick-3'))
		await settle()
		expect(s.cell('c', 'stars').value).toBe(3)
		expect(screen.queryByTestId('kind-editor')).toBeNull()
	})

	it('for several rows hangs where it was asked for, with no popover around it, and sets them all', async () => {
		const { s, vm } = model()
		render(Table, { vm })
		vm.setProperty('stars', ['a', 'b'], DOMRect.fromRect({ x: 40, y: 60, width: 120, height: 28 }))
		await settle()
		const hang = screen.getByTestId('bulk-editor')
		expect(hang).toHaveClass('dv-bulk-hang')
		expect(hang.style.left).toBe('40px')
		expect(hang.style.top).toBe('60px')
		expect(hang.querySelector('.dv-choose [data-testid="kind-editor"]')).toBeTruthy()
		expect(document.querySelector('[data-slot="popover-content"]')).toBeNull()
		// The rows differ, so it starts from nothing.
		expect(opened.at(-1)).toMatchObject({ field: 'stars', value: null, count: 2, rows: ['a', 'b'] })
		await fireEvent.click(screen.getByTestId('kind-pick-4'))
		await settle()
		expect(s.rows.map((r) => s.cell(r, 'stars').value)).toEqual([4, 4, 4])
		expect(vm.setting).toBeNull()
		s.undo()
		expect(s.rows.map((r) => s.cell(r, 'stars').value)).toEqual([2, null, 4])
	})

	it('wins over the app\'s ref editor for a ref field of the kind; another ref keeps the ref editor', () => {
		setRefEditor(KindCell as never)
		const kinds = fieldKinds([{ id: 'person', type: 'ref', label: 'Person', editor: KindEditor }])
		const props = (field: Field) => ({ field, value: null as Value, kinds, oncommit: vi.fn(), oncancel: vi.fn() })
		const own = render(CellEditor, props({ id: 'who', name: 'Who', type: 'ref', kind: 'person' }))
		expect(own.container.querySelector('.dv-choose [data-testid="kind-editor"]')).toBeTruthy()
		own.unmount()
		const ref = render(CellEditor, props({ id: 'who', name: 'Who', type: 'ref' }))
		expect(ref.container.querySelector('[data-testid="kind-editor"]')).toBeNull()
		expect(ref.container.querySelector('.dv-choose[data-testid="app-editor"]')).not.toHaveAttribute('data-kind-editor')
	})
})

describe('the add menus and the Type submenu', () => {
	const labels = (items: HTMLElement[]) => items.map((el) => `${el.textContent?.trim().replace('✓', '')}|${iconIn(el)}`)
	// The Type submenu's list; the add menus also offer the auto properties the source fills in.
	const LIST = ['Text|lucide:type', 'Number|lucide:hash', 'Date|lucide:calendar', 'Choice|lucide:circle-chevron-down', 'Multi-choice|lucide:tags', 'Checkbox|lucide:square-check-big', 'Link|lucide:link', 'Email|lucide:mail', 'Phone|lucide:phone', 'Image|lucide:image', 'Status|lucide:loader-circle', 'Rating|lucide:star']
	const AUTO = ['ID|lucide:list-ordered', 'Created time|lucide:clock', 'Last edited time|lucide:history', 'Created by|lucide:circle-user', 'Last edited by|lucide:pen-line']
	const ADD = [...LIST.slice(0, 10), ...AUTO, ...LIST.slice(10)]

	it('"+" lists Parasol UI\'s types, then the addable kinds; a kind\'s property starts as the kind says and opens its name', async () => {
		const { s, vm } = model()
		render(Table, { vm })
		await fireEvent.click(screen.getByTestId('add-property'))
		await settle()
		expect(labels(within(screen.getByRole('menu')).getAllByRole('menuitem'))).toEqual(ADD)
		await fireEvent.click(screen.getByTestId('add-kind-status'))
		await settle()
		const added = s.fields.at(-1)!
		expect(added).toMatchObject({ name: 'Status', type: 'choice', kind: 'status', options: [opt('todo', 'To do'), opt('done', 'Done')] })
		// The new property's header is its name field, ready to type.
		const name = within(screen.getByTestId(`header-${added.id}`)).getByRole('textbox')
		expect(name).toHaveValue('Status')
		await fireEvent.input(name, { target: { value: 'Stage' } })
		await fireEvent.keyDown(name, { key: 'Enter' })
		await settle()
		expect(s.fields.at(-1)!.name).toBe('Stage')
		// One undo step each: the rename, then the property with its kind.
		s.undo()
		s.undo()
		expect(s.fields.map((f) => f.id)).toEqual(FIELDS.map((f) => f.id))
	})

	it('a source whose addField takes no `init` still gets the kind, in the same undo step', () => {
		const { s, vm } = model()
		const addField = s.addField.bind(s)
		s.addField = (type, name, at) => addField(type, name, at)
		const id = vm.addProperty(vm.addChoices.find((c) => c.kind?.id === 'status')!)!
		expect(s.fields.at(-1)).toMatchObject({ id, name: 'Status', kind: 'status', options: [opt('todo', 'To do'), opt('done', 'Done')] })
		s.undo()
		expect(s.fields).toHaveLength(FIELDS.length)
	})

	it('New property in the Properties panel lists the same', async () => {
		const { s, vm } = model()
		render(FieldsPanel, { vm })
		await fireEvent.click(screen.getByTestId('field-new'))
		await settle()
		expect(labels(within(screen.getByRole('listbox', { name: 'Property types' })).getAllByRole('option'))).toEqual(ADD)
		await fireEvent.click(screen.getByTestId('field-new-kind-rating').closest('[role="option"]')!)
		await settle()
		expect(s.fields.at(-1)).toMatchObject({ name: 'Rating', type: 'number', kind: 'rating' })
		// Only the table's own menus open the name: no header is asked to here.
		expect(vm.naming).toBeNull()
	})

	it('Insert and Type in a header\'s menu list the same; Type ticks the field\'s kind and changes it', async () => {
		const { s, vm } = model()
		render(Table, { vm })
		await fireEvent.click(screen.getByTestId('header-menu-note'))
		await settle()
		const menu = screen.getByRole('menu')
		const sub = async (name: RegExp) => {
			const trigger = within(menu).getByRole('menuitem', { name })
			await fireEvent.keyDown(trigger, { key: 'ArrowRight' })
			await settle()
			return screen.getAllByRole('menu').at(-1)!
		}
		const insert = await sub(/Insert/)
		expect(labels(within(insert).getAllByRole('menuitem'))).toEqual([...ADD, ...ADD])
		await fireEvent.click(within(insert).getByTestId('insert-right-kind-rating'))
		await settle()
		const at = s.fields.findIndex((f) => f.id === 'note')
		expect(s.fields[at + 1]).toMatchObject({ name: 'Rating', type: 'number', kind: 'rating' })
		expect(within(screen.getByTestId(`header-${s.fields[at + 1].id}`)).getByRole('textbox')).toHaveValue('Rating')
	})

	it('Type: names the kind, ticks it, and changes a field to a kind and back to a type', async () => {
		const { s, vm } = model()
		render(Table, { vm })
		const open = async (id: string) => {
			await fireEvent.click(screen.getByTestId(`header-menu-${id}`))
			await settle()
			const trigger = screen.getByTestId(`type-menu-${id}`)
			await fireEvent.keyDown(trigger, { key: 'ArrowRight' })
			await settle()
			return { trigger, list: screen.getAllByRole('menu').at(-1)! }
		}
		let m = await open('state')
		expect(m.trigger).toHaveTextContent('Type: Status')
		expect(iconIn(m.trigger)).toBe('lucide:loader-circle')
		expect(labels(within(m.list).getAllByRole('menuitem'))).toEqual(LIST)
		const ticked = () => within(m.list).getAllByRole('menuitem').filter((el) => el.textContent?.includes('✓')).map((el) => el.textContent?.trim().replace('✓', ''))
		// Its stored type isn't ticked: the field is a Status, not a Choice.
		expect(ticked()).toEqual(['Status'])
		await fireEvent.click(within(m.list).getByTestId('type-choice'))
		await settle()
		expect(s.fields[1]).toMatchObject({ type: 'choice', kind: undefined })
		expect(s.cell('a', 'state').value).toBe('todo')

		m = await open('note')
		expect(m.trigger).toHaveTextContent('Type: Text')
		expect(ticked()).toEqual(['Text'])
		await fireEvent.click(within(m.list).getByTestId('type-kind-status'))
		await settle()
		// The kind's start options fill in, as the field had none.
		expect(s.fields.find((f) => f.id === 'note')).toMatchObject({ type: 'choice', kind: 'status', options: expect.arrayContaining([opt('todo', 'To do')]) })
	})
})

describe("the app's header menu items (ViewHost's fieldMenu)", () => {
	it('are listed for the field they are given, by id, with their icons, and run', async () => {
		const ran: string[] = []
		const fieldMenu = (f: Field): FieldMenuItem[] =>
			f.kind === 'rating'
				? [
						{ id: 'scale', label: 'Edit', icon: 'lucide:star', run: () => ran.push(`scale:${f.id}`) },
						// Two items may share a label: their ids tell them apart.
						{ id: 'reset', label: 'Edit', run: () => ran.push(`reset:${f.id}`) },
						{ id: 'off', label: 'Not now', disabled: true, run: () => ran.push('off') },
					]
				: []
		const s = new MemorySource(structuredClone(FIELDS), structuredClone(ROWS), { kinds: fieldKinds(KINDS) })
		const view = $state(makeView(s.fields))
		render(ViewHost, { source: s, view, fieldMenu })
		await settle()
		await fireEvent.click(screen.getByTestId('header-menu-stars'))
		await settle()
		const items = ['scale', 'reset', 'off'].map((id) => screen.getByTestId(`header-item-${id}`))
		expect(items.map((el) => el.textContent?.trim())).toEqual(['Edit', 'Edit', 'Not now'])
		expect(items.map(iconIn)).toEqual(['lucide:star', undefined, undefined])
		expect(items[2]).toHaveAttribute('data-disabled')
		await fireEvent.click(items[1])
		await settle()
		expect(ran).toEqual(['reset:stars'])
		// Another property has none.
		await fireEvent.click(screen.getByTestId('header-menu-note'))
		await settle()
		expect(screen.queryByTestId('header-item-scale')).toBeNull()
	})

	it("offers a formula property's editor while its formula is empty, named by its kind", async () => {
		const kinds = fieldKinds([...KINDS, { id: 'sum', type: 'number', label: 'Rollup', formulaLabel: 'Edit rollup' }])
		const fields: Field[] = [
			...structuredClone(FIELDS),
			{ id: 'calc', name: 'Calc', type: 'text', readOnly: true, formula: '' },
			{ id: 'roll', name: 'Roll', type: 'number', kind: 'sum', readOnly: true, formula: '' },
		]
		const s = new MemorySource(fields, structuredClone(ROWS), { kinds })
		const view = $state(makeView(s.fields))
		const formulaEditor = createRawSnippet(() => ({ render: () => '<div data-testid="app-formula-editor"></div>' }))
		render(ViewHost, { source: s, view, formulaEditor })
		await settle()
		const itemFor = async (id: string) => {
			await fireEvent.click(screen.getByTestId(`header-menu-${id}`))
			await settle()
			const text = screen.queryByTestId(`formula-${id}`)?.textContent?.trim()
			await fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' })
			await settle()
			return text
		}
		expect(await itemFor('calc')).toBe('Edit formula…')
		expect(await itemFor('roll')).toBe('Edit rollup…')
		// A typed property with no formula is filled from one; a calculated one without a formula has none.
		expect(await itemFor('note')).toBe('Fill from a formula…')
		expect(await itemFor('total')).toBeUndefined()
		await fireEvent.click(screen.getByTestId('header-menu-roll'))
		await settle()
		await fireEvent.click(screen.getByTestId('formula-roll'))
		await settle()
		expect(screen.getByTestId('app-formula-editor')).toBeInTheDocument()
	})

	it('a right-click, ⇧F10 or the ContextMenu key on a header opens the same menu as a click', async () => {
		const fieldMenu = (f: Field): FieldMenuItem[] => (f.id === 'stars' ? [{ id: 'scale', label: 'Edit', run: () => {} }] : [])
		const s = new MemorySource(structuredClone(FIELDS), structuredClone(ROWS), { kinds: fieldKinds(KINDS) })
		const view = $state(makeView(s.fields))
		render(ViewHost, { source: s, view, fieldMenu })
		await settle()
		const head = screen.getByTestId('header-menu-stars')
		const itemsNow = () => within(screen.getByRole('menu')).getAllByRole('menuitem').map((el) => el.textContent?.trim())
		const close = async () => {
			await fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' })
			await settle()
			expect(screen.queryByRole('menu')).toBeNull()
		}
		await fireEvent.click(head)
		await settle()
		const clicked = itemsNow()
		expect(clicked.length).toBeGreaterThan(3)
		await close()
		// The browser's own menu doesn't show (the event's default is prevented).
		expect(await fireEvent.contextMenu(head)).toBe(false)
		await settle()
		expect(itemsNow()).toEqual(clicked)
		expect(screen.getByTestId('header-item-scale')).toBeInTheDocument()
		await close()
		for (const key of [{ key: 'F10', shiftKey: true }, { key: 'ContextMenu' }]) {
			await fireEvent.keyDown(head, key)
			await settle()
			expect(itemsNow()).toEqual(clicked)
			await close()
		}
	})
})

describe('two sources on one page', () => {
	it('each view draws its own source\'s kinds', async () => {
		const plain = fieldKinds([{ id: 'rating', type: 'number', label: 'Score', icon: 'lucide:hash' }])
		const a = new MemorySource(structuredClone(FIELDS), structuredClone(ROWS), { kinds: fieldKinds(KINDS) })
		const b = new MemorySource(structuredClone(FIELDS), structuredClone(ROWS), { kinds: plain })
		const va = $state(makeView(a.fields))
		const vb = $state(makeView(b.fields))
		const one = render(ViewHost, { source: a, view: va })
		const two = render(ViewHost, { source: b, view: vb })
		await settle()
		expect(within(cell(one.container, 'c', 'stars')).getByTestId('kind-cell')).toHaveTextContent('4 of 5')
		expect(within(cell(two.container, 'c', 'stars')).queryByTestId('kind-cell')).toBeNull()
		expect(cell(two.container, 'c', 'stars')).toHaveTextContent('4')
		expect(iconIn(within(one.container).getByTestId('header-menu-stars'))).toBe('lucide:star')
		expect(iconIn(within(two.container).getByTestId('header-menu-stars'))).toBe('lucide:hash')
		// The second source's registry doesn't know `run`: its field is plain text there.
		expect(within(cell(two.container, 'a', 'go')).queryByTestId('kind-cell')).toBeNull()
	})
})

describe('with no registry, or an empty one', () => {
	const bare = FIELDS.map(({ kind: _kind, ...f }) => f)
	const draw = async (fields: Field[], kinds?: FieldKinds) => {
		const s = new MemorySource(structuredClone(fields), structuredClone(ROWS), { kinds })
		const view = $state(makeView(s.fields))
		const vm = new ViewModel(s, view)
		const r = render(Table, { vm })
		await settle()
		const cells = [...r.container.querySelectorAll('[data-cell]')].map((el) => el.querySelector('.dv-val')!.innerHTML)
		const heads = fields.map((f) => `${f.name}|${iconIn(r.getByTestId(`header-menu-${f.id}`))}`)
		await fireEvent.click(r.getByTestId('add-property'))
		await settle()
		const add = within(screen.getByRole('menu')).getAllByRole('menuitem').map((el) => `${el.textContent?.trim()}|${iconIn(el)}|${el.getAttribute('data-testid')}`)
		r.unmount()
		cleanup()
		return { cells, heads, add, choices: vm.addChoices.map((c) => c.key) }
	}

	it('fields that name kinds draw as fields that name none: the same cells, headers and add menu', async () => {
		const main = await draw(bare)
		expect(main.add).toEqual(['Text|lucide:type|add-text', 'Number|lucide:hash|add-number', 'Date|lucide:calendar|add-date', 'Choice|lucide:circle-chevron-down|add-choice', 'Multi-choice|lucide:tags|add-multi', 'Checkbox|lucide:square-check-big|add-checkbox', 'Link|lucide:link|add-url', 'Email|lucide:mail|add-email', 'Phone|lucide:phone|add-phone', 'Image|lucide:image|add-image', 'ID|lucide:list-ordered|add-auto-id', 'Created time|lucide:clock|add-auto-created', 'Last edited time|lucide:history|add-auto-edited', 'Created by|lucide:circle-user|add-auto-created-by', 'Last edited by|lucide:pen-line|add-auto-edited-by'])
		expect(main.heads).toEqual(['Name|lucide:type', 'State|lucide:circle-chevron-down', 'Stars|lucide:hash', 'Go|lucide:type', 'Note|lucide:type', 'Total|lucide:sigma'])
		expect(main.cells.join('')).not.toContain('kind-cell')
		expect(await draw(FIELDS)).toEqual(main)
		expect(await draw(FIELDS, fieldKinds())).toEqual(main)
	})

	it('a type picked in the Type submenu writes the patch it always did, and a new property has no kind', async () => {
		const s = new MemorySource(structuredClone(bare), structuredClone(ROWS))
		const patches: unknown[] = []
		const update = s.updateField.bind(s)
		s.updateField = (id, patch) => (patches.push(patch), update(id, patch))
		const view = $state(makeView(s.fields))
		const vm = new ViewModel(s, view)
		vm.setType('note', vm.addChoices.find((c) => c.key === 'number')!)
		expect(patches).toEqual([{ type: 'number' }])
		const id = vm.addProperty(vm.addChoices[0])!
		expect(s.fields.at(-1)).toEqual({ id, name: 'Text', type: 'text' })
	})

	it('a property added from "+" opens its name to type, kinds or not; Esc leaves the name it was given', async () => {
		const s = new MemorySource(structuredClone(bare), structuredClone(ROWS))
		const view = $state(makeView(s.fields))
		const vm = new ViewModel(s, view)
		render(Table, { vm })
		await fireEvent.click(screen.getByTestId('add-property'))
		await settle()
		await fireEvent.click(screen.getByTestId('add-number'))
		await settle()
		const added = s.fields.at(-1)!
		expect(added).toEqual({ id: added.id, name: 'Number', type: 'number' })
		const name = within(screen.getByTestId(`header-${added.id}`)).getByRole('textbox')
		expect(name).toHaveValue('Number')
		expect(vm.naming).toBeNull()
		await fireEvent.keyDown(name, { key: 'Escape' })
		await settle()
		expect(s.fields.at(-1)!.name).toBe('Number')
		expect(within(screen.getByTestId(`header-${added.id}`)).queryByRole('textbox')).toBeNull()
		// One undo step, as before: the rename field wrote nothing.
		s.undo()
		expect(s.fields).toHaveLength(bare.length)
	})

	it('the editors are the stored types\': a number is typed, with no floating box', async () => {
		const { vm } = model(fieldKinds())
		const { container } = render(Table, { vm })
		vm.startEdit({ row: 'a', field: 'stars' })
		await settle()
		expect(cell(container, 'a', 'stars').querySelector('input.dv-edit.num')).toBeTruthy()
		expect(container.querySelector('[data-testid="app-editor"]')).toBeNull()
	})
})
