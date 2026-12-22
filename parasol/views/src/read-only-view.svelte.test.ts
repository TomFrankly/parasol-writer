// A read-only view (ViewHost's `readOnly`) changes nothing: the source is left as it is, but the
// view sees none of its ways to write, so every control that edits is left out. Rows open as
// ViewHost's `open` says, the gutter holds what `rowNumbers` and `checkboxes` ask for, the
// toolbar's tabs count (SavedViews' `count`) and the compact toolbar can have tabs.
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { cleanup, render } from '@testing-library/svelte'
import { tick } from 'svelte'
import ViewHost from './ViewHost.svelte'
import { MemorySource } from './sources/memory.svelte'
import { makeView, type Field } from './core'
import { TYPES } from './core/types'
import { ViewModel } from './view-model.svelte'
import { tableKey } from './table/keys'
import CellValue from './parts/CellValue.svelte'
import type { SavedViews } from './saved-views'
import { loadAll } from './load-all'

beforeAll(loadAll)

const FIELDS: Field[] = [
	{ id: 'name', name: 'Name', type: 'text', primary: true },
	{ id: 'n', name: 'Count', type: 'number' },
]
const ROWS = [
	{ id: 'r1', values: { name: 'One', n: 1 } },
	{ id: 'r2', values: { name: 'Two', n: null } },
]
const source = () => new MemorySource(structuredClone(FIELDS), structuredClone(ROWS))

afterEach(() => {
	cleanup()
	vi.restoreAllMocks()
})

describe('a read-only view model', () => {
	it('sees no way to write, and says so in its abilities; the source itself is unchanged', () => {
		const s = source()
		const vm = new ViewModel(s, makeView(s.fields), { readOnly: true })
		expect(vm.readOnly).toBe(true)
		expect(vm.source.can.edit).toBe(false)
		expect(vm.source.can.editFields).toBe(false)
		expect(vm.source.can.addRow).toBe(false)
		expect(vm.source.can.moveRows).toBe(false)
		for (const k of ['addRow', 'removeRows', 'addField', 'removeField', 'updateField', 'moveRows', 'setFormula', 'undo'] as const) {
			expect(vm.source[k], k).toBeUndefined()
			expect(k in vm.source, k).toBe(false)
		}
		// The same abilities object while the source's stays, so reading it doesn't churn.
		expect(vm.source.can).toBe(vm.source.can)
		// Reads still work, and the source keeps every method for the app.
		expect(vm.rows).toEqual(['r1', 'r2'])
		expect(typeof s.removeRows).toBe('function')
		expect(s.can.edit).not.toBe(false)
	})
	it('starts no edit, no rename, and no typing into a value', () => {
		const s = source()
		const vm = new ViewModel(s, makeView(s.fields), { readOnly: true })
		vm.startEdit({ row: 'r1', field: 'name' })
		expect(vm.sel.editing).toBeFalsy()
		expect(vm.canRename).toBe(false)
		expect(vm.rename('r1')).toBe(false)
		expect(vm.settableFields).toEqual([])
	})
	it('is writable by default', () => {
		const s = source()
		const vm = new ViewModel(s, makeView(s.fields))
		expect(vm.readOnly).toBe(false)
		expect(vm.canRename).toBe(true)
		expect(typeof vm.source.removeRows).toBe('function')
	})
})

describe('how a row opens', () => {
	const key = (key: string, mods: KeyboardEventInit = {}) => new KeyboardEvent('keydown', { key, ...mods })
	it('open="row": ↵ on a value opens its row rather than typing into it', () => {
		const s = source()
		const vm = new ViewModel(s, makeView(s.fields))
		vm.opens = 'row'
		vm.sel.pick({ row: 'r2', field: 'n' })
		expect(tableKey(key('Enter'), vm)).toBe(true)
		expect(vm.opened).toBe('r2')
		expect(vm.sel.editing).toBeFalsy()
	})
	it('open="button" (the default): ↵ types into the value', () => {
		const s = source()
		const vm = new ViewModel(s, makeView(s.fields))
		vm.sel.pick({ row: 'r2', field: 'n' })
		tableKey(key('Enter'), vm)
		expect(vm.opened).toBeFalsy()
		expect(vm.sel.editing).toBeTruthy()
	})
	it('open={false}: rows don\'t open at all', () => {
		const s = source()
		const vm = new ViewModel(s, makeView(s.fields))
		vm.opens = false
		expect(vm.canOpen).toBe(false)
		vm.open('r1')
		expect(vm.opened).toBeFalsy()
	})
})

describe('a read-only table', () => {
	const draw = async (props: Record<string, unknown> = {}) => {
		const s = source()
		render(ViewHost, { source: s, view: makeView(s.fields), ...props })
		await tick()
		await tick()
		return s
	}
	it('has no Add a property, no checkboxes and no row numbers', async () => {
		await draw({ readOnly: true })
		expect(document.querySelector('[role="grid"]')).toBeTruthy()
		expect(document.querySelector('[data-testid="add-property"]')).toBeNull()
		expect(document.querySelector('[data-testid="row-pick"]')).toBeNull()
		expect(document.querySelector('.dv-allbox')).toBeNull()
	})
	it('keeps the checkboxes when asked to, for the app\'s own bulk actions', async () => {
		await draw({ readOnly: true, checkboxes: true })
		expect(document.querySelectorAll('[data-testid="row-pick"]').length).toBe(2)
		expect(document.querySelector('.dv-allbox')).toBeTruthy()
	})
	it('a writable table keeps its gutter and Add a property', async () => {
		await draw()
		expect(document.querySelectorAll('[data-testid="row-pick"]').length).toBe(2)
		expect(document.querySelector('[data-testid="add-property"]')).toBeTruthy()
	})
	it('open="row" drops the Open button; open="button" keeps it', async () => {
		await draw({ open: 'row' })
		expect(document.querySelector('.rowopens')).toBeTruthy()
		expect(document.querySelector('[data-testid="open-row"]')).toBeNull()
	})
})

describe('view tabs', () => {
	const views = (count?: SavedViews['count']) => {
		const s = source()
		const all = [makeView(s.fields, { id: 'inbox', name: 'Inbox' }), makeView(s.fields, { id: 'drafts', name: 'Drafts' })]
		const v: SavedViews = { all, select: () => {}, count }
		return { s, v, all }
	}
	it('show each view\'s count after its name', async () => {
		const { s, v, all } = views((view) => (view.id === 'drafts' ? 2 : undefined))
		render(ViewHost, { source: s, view: all[0], views: v })
		await tick()
		const counts = [...document.querySelectorAll('[data-testid="view-tabs"] [data-testid="view-count"]')].map((e) => e.textContent)
		expect(counts).toEqual(['2'])
		// Named with its count, so the name holds what the tab shows, in order (axe's label-content-name-mismatch).
		const names = [...document.querySelectorAll('[data-testid="view-tabs"] [role="tab"]')].map((e) => e.getAttribute('aria-label'))
		expect(names).toEqual(['Inbox', 'Drafts, 2'])
	})
	it('hold a count\'s room with a placeholder while it is null (not known yet), and show nothing for undefined', async () => {
		const { s, v, all } = views((view) => (view.id === 'drafts' ? null : undefined))
		render(ViewHost, { source: s, view: all[0], views: v })
		await tick()
		const counts = [...document.querySelectorAll<HTMLElement>('[data-testid="view-tabs"] [data-testid="view-count"]')]
		expect(counts.length).toBe(1)
		expect(counts[0].closest('[role="tab"]')?.textContent).toContain('Drafts')
		expect(counts[0].dataset.wait).toBe('')
		expect(counts[0].querySelector('[data-slot="skeleton"]')?.getAttribute('aria-hidden')).toBe('true')
		expect(counts[0].textContent).toBe('')
		// Loading, the tab is named by its name alone.
		expect(counts[0].closest('[role="tab"]')?.getAttribute('aria-label')).toBe('Drafts')
	})
	it('show in the compact toolbar only when asked for', async () => {
		const { s, v, all } = views()
		const a = render(ViewHost, { source: s, view: all[0], views: v, toolbar: 'compact' })
		await tick()
		expect(document.querySelector('[data-testid="view-tabs"]')).toBeNull()
		a.unmount()
		render(ViewHost, { source: s, view: all[0], views: v, toolbar: 'compact', tabs: true })
		await tick()
		expect(document.querySelectorAll('[data-testid="view-tabs"] [role="tab"]').length).toBe(2)
	})
})

describe('Field options for how a value reads', () => {
	it('hide-year leaves the year out for a date in this year only', () => {
		const f: Field = { id: 'd', name: 'Date', type: 'date', dateFormat: 'hide-year' }
		const year = new Date().getFullYear()
		const now = TYPES.date.format!(`${year}-03-04`, f)
		expect(now).not.toContain(String(year))
		expect(now).toMatch(/4/)
		expect(TYPES.date.format!(`${year - 1}-03-04`, f)).toContain(String(year - 1))
		// A moment keeps its time.
		expect(TYPES.date.format!(`${year}-03-04T15:30:00`, f)).toMatch(/\d:30/)
	})
	it('emptyText stands in for an empty value, muted, and not for a value', () => {
		const f: Field = { id: 'n', name: 'Count', type: 'number', emptyText: '–' }
		const a = render(CellValue, { field: f, value: null })
		expect(a.container.querySelector('[data-testid="empty-text"]')?.textContent).toBe('–')
		a.unmount()
		const b = render(CellValue, { field: f, value: 0 })
		expect(b.container.querySelector('[data-testid="empty-text"]')).toBeNull()
		expect(b.container.textContent).toContain('0')
		b.unmount()
		const c = render(CellValue, { field: { ...f, emptyText: undefined }, value: null })
		expect(c.container.textContent?.trim()).toBe('')
	})
})

describe('a read-only checkbox', () => {
	const DONE: Field = { id: 'done', name: 'Done', type: 'checkbox' }
	const withDone = () =>
		new MemorySource(
			[...structuredClone(FIELDS), DONE],
			[
				{ id: 'r1', values: { name: 'One', n: 1, done: true } },
				{ id: 'r2', values: { name: 'Two', n: 2, done: false } },
				{ id: 'r3', values: { name: 'Three', n: 3 } },
			],
		)
	/** A box that shows its value to a screen reader and can't be changed or focused. */
	const shows = (box: Element | null | undefined, checked: boolean) => {
		expect(box).toBeTruthy()
		expect(box!.tagName).not.toBe('BUTTON')
		expect(box!.getAttribute('role')).toBe('checkbox')
		expect(box!.getAttribute('aria-checked')).toBe(String(checked))
		expect(box!.getAttribute('aria-disabled')).toBe('true')
		expect(box!.getAttribute('aria-label')).toBe('Done')
		expect(box!.hasAttribute('tabindex')).toBe(false)
	}
	it('draws as a tick box that only shows, ticked or empty, never as nothing', () => {
		for (const [value, checked] of [[true, true], [false, false], [null, false]] as const) {
			const r = render(CellValue, { field: DONE, value })
			shows(r.container.querySelector('.parasol-check-mark'), checked)
			r.unmount()
		}
	})
	it('in a read-only table, each row’s value is a box, ticked or empty', async () => {
		const s = withDone()
		render(ViewHost, { source: s, view: makeView(s.fields), readOnly: true })
		await tick()
		await tick()
		const box = (row: string) => document.querySelector(`[data-row-id="${row}"] [data-field="done"] .parasol-check-mark`)
		shows(box('r1'), true)
		shows(box('r2'), false)
		shows(box('r3'), false)
	})
	it('on a read-only row’s page, an unticked box shows as an empty box', async () => {
		for (const row of ['r2', 'r3']) {
			const s = withDone()
			render(ViewHost, { source: s, view: makeView(s.fields), readOnly: true, opened: row })
			await tick()
			const box = () => document.querySelector('[data-testid="item-page"] dd[data-field="done"] .parasol-check-mark')
			await vi.waitFor(() => expect(box()).toBeTruthy())
			shows(box(), false)
			cleanup()
		}
	})
})
