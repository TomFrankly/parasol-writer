// The view toolbar's filter, search, badges and view menu.
import '@testing-library/jest-dom/vitest'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/svelte'
import { flushSync, tick } from 'svelte'
import ViewHost from '../ViewHost.svelte'
import { MemorySource } from '../sources/memory.svelte'
import { addFilter, groupBy, makeView, newRule, removeFilter, runQuery, type FilterGroup, type ViewKind } from '../core'
import type { SavedViews } from '../saved-views'
import { FIELDS, sampleRows } from '../sample/features'
import { loadAll } from '../load-all'

// The layouts, the page's editor and the rich text field load on first use; these tests draw them at once.
beforeAll(loadAll)

afterEach(cleanup)
// A whole ViewHost each: slow to mount when the machine is busy.
vi.setConfig({ testTimeout: 20_000 })

// jsdom has no Web Animations; the search field eases open with one (a transition).
if (!Element.prototype.animate) {
	Element.prototype.animate = function () {
		return { cancel() {}, finish() {}, finished: Promise.resolve(), onfinish: null, currentTime: 0, playState: 'finished' } as unknown as Animation
	}
}

const status = FIELDS.find((f) => f.id === 'status')!
const source = () => new MemorySource(structuredClone(FIELDS), sampleRows())
const viewOf = (kind: ViewKind = 'table') => {
	const v = $state(makeView(FIELDS, { kind }))
	return v
}
const frame = () => new Promise((r) => requestAnimationFrame(() => r(null)))

describe('a new filter rule', () => {
	it('starts with no value, and a rule with no value filters nothing, under all or any', () => {
		const s = source()
		const v = makeView(s.fields)
		const all = s.rows.length
		const rule = newRule(status)
		expect(rule.value).toBeNull()
		addFilter(v, status)
		expect(runQuery(s, v).rows).toHaveLength(all)
		// Under "any", an unset rule must not count as a match that lets every row through.
		const other = addFilter(v, status)
		other.value = status.options![0].id
		v.match = 'any'
		const some = runQuery(s, v).rows.length
		expect(some).toBeLessThan(all)
		expect(some).toBe(s.rows.filter((r) => s.cell(r, 'status').value === other.value).length)
	})

	it('opens the value picker when added from the Filter panel, and leaves the rows alone', async () => {
		const s = source()
		render(ViewHost, { source: s, view: viewOf(), filterBar: false })
		const before = screen.getAllByRole('row').length
		await fireEvent.click(screen.getByTestId('panel-filter'))
		await fireEvent.click(await screen.findByTestId('filter-add'))
		await fireEvent.click((await screen.findByTestId('filter-add-status')).closest('[role="option"]')!)
		await tick()
		await frame()
		await tick()
		expect(within(screen.getByTestId('filter-panel')).getByTestId('filter-choice')).toHaveTextContent('Pick…')
		await waitFor(() => expect(screen.getByRole('listbox', { name: 'Options' })).toBeInTheDocument())
		expect(screen.getAllByRole('row').length).toBe(before)
	})

	it('from the Filter button of a view with none: the property becomes a chip in the bar, its editor open', async () => {
		const s = source()
		const v = viewOf()
		render(ViewHost, { source: s, view: v })
		const before = screen.getAllByRole('row').length
		await fireEvent.click(screen.getByTestId('panel-filter'))
		await fireEvent.click((await screen.findByTestId('filter-pick-status')).closest('[role="option"]')!)
		await tick()
		await frame()
		await tick()
		// With no value yet the chip is the property alone, and its editor is open on the options.
		const chip = within(screen.getByTestId('filter-chips')).getByTestId('filter-chip')
		expect(chip).toHaveTextContent('Status')
		expect(chip).not.toHaveTextContent(':')
		const editor = await screen.findByTestId('filter-chip-editor')
		expect(within(editor).getByTestId('filter-choice')).toBeInTheDocument()
		expect(screen.getAllByRole('row').length).toBe(before)
	})

	it('a choice chip\'s editor stays open when focus leaves its option list for the test or the ⋯ menu', async () => {
		const v = viewOf()
		render(ViewHost, { source: source(), view: v })
		await fireEvent.click(screen.getByTestId('panel-filter'))
		await fireEvent.click((await screen.findByTestId('filter-pick-status')).closest('[role="option"]')!)
		const editor = await screen.findByTestId('filter-chip-editor')
		const find = within(editor).getByPlaceholderText('Find an option')
		// Focus leaving the list (to the test's button) is not a close.
		await fireEvent.focusOut(find, { relatedTarget: within(editor).getByTestId('filter-op') })
		await tick()
		expect(screen.getByTestId('filter-chip-editor')).toBeInTheDocument()
		await fireEvent.focusOut(find, { relatedTarget: within(editor).getByTestId('filter-chip-menu') })
		await tick()
		expect(screen.getByTestId('filter-chip-editor')).toBeInTheDocument()
		// Escape in the list still closes it.
		await fireEvent.keyDown(find, { key: 'Escape' })
		await waitFor(() => expect(screen.queryByTestId('filter-chip-editor')).toBeNull())
	})
})

/** Opens a kit DropdownMenu from its trigger, as a click does (Bits UI opens on pointer down). */
async function openMenu(trigger: HTMLElement) {
	await fireEvent.pointerDown(trigger, { button: 0, pointerType: 'mouse' })
	await fireEvent.pointerUp(trigger, { button: 0, pointerType: 'mouse' })
	await fireEvent.click(trigger)
}

describe('the filter bar', () => {
	it('shows each rule as a chip under the toolbar, with a menu to delete it and Clear for all', async () => {
		const v = viewOf()
		render(ViewHost, { source: source(), view: v })
		expect(screen.queryByTestId('filter-chips')).toBeNull()
		const a = addFilter(v, status)
		a.value = status.options![0].id
		addFilter(v, status)
		flushSync()
		// Shut until the Filter button shows it.
		expect(screen.queryByTestId('filter-chips')).toBeNull()
		await fireEvent.click(screen.getByTestId('panel-filter'))
		const bar = screen.getByTestId('filter-chips')
		const chips = within(bar).getAllByTestId('filter-chip')
		expect(chips).toHaveLength(2)
		// A chip is one button naming its rule (Notion's "Status: Done"); one with no value yet is the property.
		expect(chips[0]).toHaveTextContent(`Status: ${status.options![0].label}`)
		expect(chips[1]).toHaveTextContent('Status')
		expect(chips[0].tagName).toBe('BUTTON')
		// It opens the rule's editor: the property, the test, the options, and a ⋯ menu where Delete filter removes it.
		await fireEvent.click(chips[1])
		const editor = await screen.findByTestId('filter-chip-editor')
		expect(within(editor).getByTestId('filter-field')).toHaveTextContent('Status')
		expect(within(editor).getByTestId('filter-op')).toHaveTextContent('is')
		await openMenu(within(editor).getByTestId('filter-chip-menu'))
		expect(await screen.findByTestId('filter-chip-advanced')).toHaveTextContent('Add to advanced filter')
		expect(screen.getByTestId('filter-chip-remove')).toHaveAttribute('data-variant', 'destructive')
		await fireEvent.click(screen.getByTestId('filter-chip-remove'))
		expect(v.filters).toHaveLength(1)
		await fireEvent.click(screen.getByTestId('filter-chips-clear'))
		expect(v.filters).toHaveLength(0)
		expect(screen.queryByTestId('filter-chips')).toBeNull()
	})

	it('a chip\'s menu adds its rule to an advanced filter: a group, shown as one chip', async () => {
		const v = viewOf()
		render(ViewHost, { source: source(), view: v })
		addFilter(v, status).value = status.options![0].id
		flushSync()
		await fireEvent.click(screen.getByTestId('panel-filter'))
		// A rule just added opens its chip's editor by itself.
		await openMenu(within(await screen.findByTestId('filter-chip-editor')).getByTestId('filter-chip-menu'))
		await fireEvent.click(await screen.findByTestId('filter-chip-advanced'))
		flushSync()
		expect(v.filters).toMatchObject([{ rules: [{ field: 'status', op: 'is', value: status.options![0].id }] }])
		expect(screen.queryByTestId('filter-chip')).toBeNull()
		expect(screen.getByTestId('filter-chip-group')).toHaveTextContent('1 rule')
	})

	it('counts every rule of a group in its chip, a nested group\'s too', async () => {
		const v = viewOf()
		const done = status.options![0].id
		v.filters = [{ id: 'g1', match: 'any', rules: [{ id: 'r1', field: 'status', op: 'is', value: done }, { id: 'g2', match: 'all', rules: [1, 2, 3, 4, 5].map((n) => ({ id: `n${n}`, field: 'status', op: 'is-not', value: done })) }] }]
		render(ViewHost, { source: source(), view: v })
		await fireEvent.click(screen.getByTestId('panel-filter'))
		expect(screen.getByTestId('filter-chip-group')).toHaveTextContent('6 rules')
	})

	it('shows quick filters as chips that narrow the rows; Clear filter empties one and keeps its chip', async () => {
		const s = source()
		const v = viewOf()
		render(ViewHost, { source: s, view: v })
		const before = screen.getAllByRole('row').length
		v.quickFilters = [{ id: 'q1', field: 'status', op: 'is', value: status.options![0].id }]
		flushSync()
		await fireEvent.click(screen.getByTestId('panel-filter'))
		const chips = within(screen.getByTestId('filter-chips')).getAllByTestId('filter-chip')
		expect(chips).toHaveLength(1)
		expect(chips[0]).toHaveTextContent(`Status: ${status.options![0].label}`)
		expect(screen.getAllByRole('row').length).toBeLessThan(before)
		// A quick filter with a value is one rule on the Filter button.
		expect(screen.getByTestId('panel-filter')).toHaveTextContent('1')
		// Its menu has Clear filter and nothing that removes it.
		await fireEvent.click(chips[0])
		await openMenu(within(await screen.findByTestId('filter-chip-editor')).getByTestId('filter-chip-menu'))
		const clear = await screen.findByTestId('filter-chip-clear')
		expect(clear).toHaveTextContent('Clear filter')
		expect(screen.queryByTestId('filter-chip-remove')).toBeNull()
		await fireEvent.click(clear)
		flushSync()
		expect(v.quickFilters).toMatchObject([{ id: 'q1', field: 'status', op: 'is', value: null }])
		expect(screen.getAllByRole('row').length).toBe(before)
		// The chip is still there to pick from, with nothing left to clear.
		const chip = within(screen.getByTestId('filter-chips')).getByTestId('filter-chip')
		expect(chip).toHaveTextContent('Status')
		expect(chip).not.toHaveTextContent(':')
		expect(screen.queryByTestId('filter-chips-clear')).toBeNull()
		expect(screen.getByTestId('panel-filter')).not.toHaveTextContent('1')
	})

	it('Clear takes the rules away, empties a quick filter and keeps its chip', async () => {
		const v = viewOf()
		const done = status.options![0].id
		v.quickFilters = [{ id: 'q1', field: 'status', op: 'is', value: done }]
		v.filters = [{ id: 'f1', field: 'feature', op: 'contains', value: 'a' }]
		render(ViewHost, { source: source(), view: v })
		expect(within(screen.getByTestId('filter-chips')).getAllByTestId('filter-chip').map((c) => c.dataset.rule)).toEqual(['q1', 'f1'])
		await fireEvent.click(screen.getByTestId('filter-chips-clear'))
		flushSync()
		expect(v.filters).toEqual([])
		expect(v.quickFilters).toMatchObject([{ id: 'q1', value: null }])
		expect(within(screen.getByTestId('filter-chips')).getAllByTestId('filter-chip').map((c) => c.dataset.rule)).toEqual(['q1'])
	})

	it('a view a quick filter emptied says so and offers Clear filters, which brings the rows back', async () => {
		const v = viewOf()
		v.quickFilters = [{ id: 'q1', field: 'feature', op: 'contains', value: 'zzzz-nothing' }]
		render(ViewHost, { source: source(), view: v })
		const empty = screen.getByTestId('no-matches')
		expect(empty).toHaveTextContent('No rows match these filters.')
		await fireEvent.click(within(empty).getByText('Clear filters'))
		flushSync()
		expect(screen.queryByTestId('no-matches')).toBeNull()
		expect(v.quickFilters).toMatchObject([{ id: 'q1', value: null }])
		expect(screen.getByTestId('filter-chips')).toBeInTheDocument()
	})

	it('F lists the properties to filter by, and with filters shows the bar and its + Filter list', async () => {
		const v = viewOf('list')
		render(ViewHost, { source: source(), view: v })
		const list = screen.getByTestId('list')
		list.focus()
		await fireEvent.keyDown(list, { key: 'f' })
		await tick()
		await frame()
		await waitFor(() => expect(screen.getByRole('listbox', { name: 'Properties' }), 'first').toBeInTheDocument())
		expect(screen.queryByTestId('filter-chips')).toBeNull()
		await fireEvent.keyDown(screen.getByRole('listbox', { name: 'Properties' }), { key: 'Escape' })
		addFilter(v, status).value = status.options![0].id
		flushSync()
		list.focus()
		await fireEvent.keyDown(list, { key: 'f' })
		await tick()
		await frame()
		expect(screen.getByTestId('filter-chips')).toBeInTheDocument()
		await waitFor(() => expect(screen.getByRole('listbox', { name: 'Properties' })).toBeInTheDocument())
	})

	it("F typed into a table's selected value starts typing, not a filter", async () => {
		render(ViewHost, { source: source(), view: viewOf() })
		const cell = document.querySelector<HTMLElement>('[data-cell][data-field="feature"]')!
		const was = document.elementFromPoint
		document.elementFromPoint = () => cell
		cell.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 }))
		document.elementFromPoint = was
		flushSync()
		await fireEvent.keyDown(screen.getByTestId('table'), { key: 'f' })
		await tick()
		expect(screen.getByRole('textbox')).toHaveValue('f')
		expect(screen.queryByTestId('filter-panel')).toBeNull()
	})
})

describe('a group inside a group, in the Filter panel', () => {
	const pick = async (testid: string) => fireEvent.click((await screen.findByTestId(testid)).closest('[role="option"]')!)
	const menuItem = async (group: HTMLElement, testid: string) => {
		const trigger = within(group).getAllByTestId('group-menu')[0]
		trigger.focus()
		await fireEvent.keyDown(trigger, { key: 'Enter' })
		await fireEvent.click(await screen.findByTestId(testid))
		flushSync()
	}

	it('draws a nested group inside its group, each with its own match and rules', async () => {
		const v = viewOf()
		const done = status.options![0].id
		v.filters = [
			{ id: 'r1', field: 'status', op: 'is', value: done },
			{ id: 'g1', match: 'any', rules: [{ id: 'r2', field: 'status', op: 'is-not', value: done }, { id: 'g2', match: 'all', rules: [{ id: 'r3', field: 'feature', op: 'contains', value: 'a' }] }] },
		]
		render(ViewHost, { source: source(), view: v, filterBar: false })
		await fireEvent.click(screen.getByTestId('panel-filter'))
		const panel = await screen.findByTestId('filter-panel')
		const groups = within(panel).getAllByTestId('filter-group')
		expect(groups.map((g) => g.dataset.level)).toEqual(['1', '2'])
		expect(groups[0]).toContainElement(groups[1])
		expect(within(groups[1]).getAllByTestId('filter-rule').map((r) => r.dataset.rule)).toEqual(['r3'])
		expect(within(groups[0]).getAllByTestId('filter-rule').map((r) => r.dataset.rule)).toEqual(['r2', 'r3'])
		expect(within(groups[0]).getAllByTestId('group-match')[0]).toHaveTextContent('any')
		expect(within(groups[1]).getByTestId('group-match')).toHaveTextContent('all')
		// The outer group offers a group of its own; the innermost one is at the limit and doesn't.
		expect(within(groups[1]).queryByTestId('group-add-group')).toBeNull()
		expect(within(groups[0]).getAllByTestId('group-add-group')).toHaveLength(1)
	})

	it('adds a group inside a group, then a rule in it; its menu ungroups and removes it', async () => {
		const v = viewOf()
		v.filters = [{ id: 'g1', match: 'any', rules: [{ id: 'r1', field: 'status', op: 'is', value: status.options![0].id }] }]
		render(ViewHost, { source: source(), view: v, filterBar: false })
		await fireEvent.click(screen.getByTestId('panel-filter'))
		const panel = await screen.findByTestId('filter-panel')
		await fireEvent.click(within(panel).getByTestId('group-add-group'))
		await pick('group-group-add-feature')
		flushSync()
		const outer = v.filters[0] as FilterGroup
		expect(outer.rules).toHaveLength(2)
		const inner = outer.rules[1] as FilterGroup
		expect(inner.match).toBe('all')
		expect(inner.rules).toMatchObject([{ field: 'feature' }])
		let groups = within(panel).getAllByTestId('filter-group')
		expect(groups).toHaveLength(2)
		// A rule into the inner group.
		await fireEvent.click(within(groups[1]).getByTestId('group-add'))
		await pick('group-rule-add-status')
		flushSync()
		expect((outer.rules[1] as FilterGroup).rules).toHaveLength(2)
		// With one rule left in it, the inner group's menu turns it back into that rule.
		removeFilter(v, (outer.rules[1] as FilterGroup).rules[1].id)
		flushSync()
		groups = within(panel).getAllByTestId('filter-group')
		await menuItem(groups[1], 'group-make-rule')
		expect((v.filters[0] as FilterGroup).rules.map((x) => ('rules' in x ? 'group' : x.field))).toEqual(['status', 'feature'])
		expect(within(panel).getAllByTestId('filter-group')).toHaveLength(1)
		// Nest again, and Remove group takes the inner group alone.
		await fireEvent.click(within(panel).getByTestId('group-add-group'))
		await pick('group-group-add-feature')
		flushSync()
		groups = within(panel).getAllByTestId('filter-group')
		await menuItem(groups[1], 'group-remove')
		expect((v.filters[0] as FilterGroup).rules.map((x) => ('rules' in x ? 'group' : x.field))).toEqual(['status', 'feature'])
	})

	it('a view with one level of groups offers what it always did', async () => {
		const v = viewOf()
		v.filters = [{ id: 'r0', field: 'feature', op: 'contains', value: 'a' }, { id: 'g1', match: 'any', rules: [{ id: 'r1', field: 'status', op: 'is', value: status.options![0].id }] }]
		render(ViewHost, { source: source(), view: v, filterBar: false })
		await fireEvent.click(screen.getByTestId('panel-filter'))
		const panel = await screen.findByTestId('filter-panel')
		expect(within(panel).getAllByTestId('filter-group')).toHaveLength(1)
		expect(within(panel).getAllByTestId('filter-rule').map((r) => r.dataset.rule)).toEqual(['r0', 'r1'])
		expect(within(panel).getByTestId('filter-match')).toHaveTextContent('all')
		expect(within(panel).getByTestId('group-add')).toBeInTheDocument()
	})
})

describe('search', () => {
	it('Esc clears the search first, then closes it', async () => {
		render(ViewHost, { source: source(), view: viewOf() })
		await fireEvent.click(screen.getByTestId('search-button'))
		const input = await screen.findByRole('searchbox', { name: 'Search this view' })
		await fireEvent.input(input, { target: { value: 'zzz' } })
		await fireEvent.keyDown(input, { key: 'Escape' })
		expect(input).toHaveValue('')
		expect(screen.queryByTestId('search-button')).toBeNull()
		await fireEvent.keyDown(input, { key: 'Escape' })
		expect(await screen.findByTestId('search-button')).toBeInTheDocument()
	})

	it('names the search when nothing matches, and Clear search brings the rows back', async () => {
		const view = viewOf()
		view.search = 'zzzz-nothing'
		render(ViewHost, { source: source(), view })
		const empty = screen.getByTestId('no-matches')
		expect(empty).toHaveTextContent('No results for “zzzz-nothing”.')
		expect(within(empty).queryByText('Clear filters')).toBeNull()
		await fireEvent.click(within(empty).getByText('Clear search'))
		expect(view.search).toBe('')
		expect(screen.queryByTestId('no-matches')).toBeNull()
	})

	it('offers Clear filters when a filter emptied the view, but not for a rule with no value yet', async () => {
		const view = viewOf()
		addFilter(view, status)
		view.search = 'zzzz-nothing'
		render(ViewHost, { source: source(), view })
		expect(screen.getByTestId('no-matches')).toHaveTextContent('No results for “zzzz-nothing”.')
		expect(screen.queryByTestId('no-matches-clear-filters')).toBeNull()
		view.search = ''
		const rule = view.filters[0] as { value: unknown }
		rule.value = 'no-such-option'
		flushSync()
		expect(screen.getByTestId('no-matches')).toHaveTextContent('No rows match these filters.')
		await fireEvent.click(screen.getByTestId('no-matches-clear-filters'))
		expect(view.filters).toHaveLength(0)
	})

	it('puts the message above New in a list', () => {
		const view = viewOf('list')
		view.search = 'zzzz-nothing'
		render(ViewHost, { source: source(), view })
		const msg = screen.getByTestId('no-matches')
		const add = screen.getByTestId('list-new')
		expect(msg.compareDocumentPosition(add) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
	})
})

describe('toolbar badges', () => {
	it('has no Properties or Group button: both are in Settings, and asking for either opens it there', async () => {
		const view = viewOf()
		groupBy(view, status)
		const { component } = render(ViewHost, { source: source(), view })
		const vm = component.model()
		await tick()
		expect(screen.queryByTestId('panel-fields')).toBeNull()
		expect(screen.queryByTestId('panel-group')).toBeNull()
		expect(screen.getByTestId('panel-filter')).toBeInTheDocument()
		await fireEvent.click(screen.getByTestId('settings-toggle'))
		expect(screen.getByTestId('settings-fields')).toBeInTheDocument()
		expect(screen.getByTestId('settings-group')).toHaveTextContent('Status')
		await fireEvent.click(screen.getByTestId('settings-close'))
		// An app's command (or an older caller) asking for the Group panel gets Settings on its page.
		vm.panel = 'group'
		flushSync()
		await tick()
		expect(vm.panel).toBeNull()
		expect(vm.settings).toBe('group')
	})
})

describe('the view menu', () => {
	function views(view: ReturnType<typeof viewOf>): SavedViews {
		const other = makeView(FIELDS, { name: 'Other' })
		return { all: [view, other], select: () => {}, duplicate: () => {}, remove: () => {} }
	}

	it('names the view it acts on, offers Rename, and marks Delete as destructive', async () => {
		const view = viewOf()
		view.name = 'Everything'
		render(ViewHost, { source: source(), view, views: views(view) })
		// A right-click on the view's tab opens its menu.
		await fireEvent.contextMenu(screen.getByRole('tab', { name: 'Everything' }))
		const rename = await screen.findByTestId('view-rename')
		expect(rename).toHaveTextContent('Rename “Everything”')
		expect(screen.getByTestId('view-delete')).toHaveAttribute('data-variant', 'destructive')
		expect(screen.getByTestId('view-delete')).toHaveTextContent('Delete “Everything”')
		await fireEvent.click(rename)
		await waitFor(() => expect(screen.getByTestId('settings-name')).toHaveFocus())
	})

	it('opens from a click on the view you are in; a click on another view only switches to it (no chevron)', async () => {
		const view = viewOf()
		view.name = 'Everything'
		const select = vi.fn()
		render(ViewHost, { source: source(), view, views: { ...views(view), select } })
		await tick()
		const tabs = screen.getByTestId('view-tabs')
		// The menu has no button of its own beside the tabs.
		expect(within(tabs).queryAllByRole('button').filter((b) => b.getAttribute('aria-label')?.endsWith('options'))).toHaveLength(0)
		const on = screen.getByRole('tab', { name: 'Everything' })
		expect(on).toHaveAttribute('aria-haspopup', 'menu')
		expect(on).toHaveAttribute('aria-expanded', 'false')
		expect(screen.getByRole('tab', { name: 'Other' })).not.toHaveAttribute('aria-haspopup')
		await fireEvent.click(on)
		await tick()
		expect(on).toHaveAttribute('aria-expanded', 'true')
		expect(await screen.findByTestId('view-rename')).toBeInTheDocument()
		// A second click on it shuts the menu.
		await fireEvent.click(on)
		await waitFor(() => expect(screen.queryByTestId('view-rename')).toBeNull())
		await fireEvent.click(screen.getByRole('tab', { name: 'Other' }))
		expect(select).toHaveBeenCalledWith(screen.getByRole('tab', { name: 'Other' }).getAttribute('data-value'))
		expect(screen.queryByTestId('view-rename')).toBeNull()
	})
})

describe('the compact toolbar', () => {
	it('shows only search and Settings: no tabs, panel buttons, or ⋯ while the app gives it nothing', async () => {
		const v = viewOf()
		render(ViewHost, { source: source(), view: v, toolbar: 'compact' })
		await tick()
		const bar = screen.getByTestId('toolbar')
		expect(within(bar).queryByTestId('panel-filter')).toBeNull()
		expect(within(bar).queryByTestId('view-more')).toBeNull()
		expect(within(bar).queryByRole('tablist')).toBeNull()
		expect(within(bar).getByTestId('search-button')).toBeInTheDocument()
		expect(within(bar).getByTestId('settings-toggle')).toBeInTheDocument()
	})

	it('counts the rules and sorts on Settings, which opens the panels', async () => {
		const v = viewOf()
		v.sorts = [{ field: 'status', dir: 'asc' }]
		render(ViewHost, { source: source(), view: v, toolbar: 'compact' })
		await tick()
		expect(screen.getByTestId('settings-count')).toHaveTextContent('1')
		await fireEvent.click(screen.getByTestId('settings-toggle'))
		expect(await screen.findByTestId('settings-panel')).toHaveTextContent('Filter')
	})

	it('draws ⋯ after Settings when the app gives it items', async () => {
		render(ViewHost, { source: source(), view: viewOf(), toolbar: 'compact', exportCSV: true })
		await tick()
		const settings = screen.getByTestId('settings-toggle')
		const more = screen.getByTestId('view-more')
		expect(settings.compareDocumentPosition(more) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
	})

	it('keeps the full toolbar unless asked', async () => {
		render(ViewHost, { source: source(), view: viewOf() })
		await tick()
		expect(screen.getByTestId('panel-filter')).toBeInTheDocument()
	})
})

describe('the toolbar’s ⋯ menu', () => {
	const openMore = async () => {
		await fireEvent.keyDown(screen.getByTestId('view-more'), { key: 'Enter' })
		return screen.findByRole('menu')
	}

	it('isn’t drawn when the app puts nothing in it', async () => {
		render(ViewHost, { source: source(), view: viewOf() })
		await tick()
		expect(screen.queryByTestId('view-more')).toBeNull()
		expect(screen.queryByTestId('csv-file')).toBeNull()
	})

	it('lists only what the app turned on, then the app’s own items', async () => {
		const run = vi.fn()
		render(ViewHost, { source: source(), view: viewOf(), exportCSV: true, importCSV: true, moreMenu: () => [{ id: 'sync', label: 'Sync now', icon: 'lucide:refresh-cw', keys: '⌘R', run }] })
		await tick()
		const menu = await openMore()
		expect(within(menu).getAllByRole('menuitem').map((i) => i.textContent?.trim())).toEqual(['Export as CSV', 'Import CSV…', 'Sync now⌘R'])
		expect(within(menu).queryByText('Undo')).toBeNull()
		await fireEvent.click(screen.getByTestId('view-more-sync'))
		expect(run).toHaveBeenCalledOnce()
	})

	it('exports safe for spreadsheets unless it’s turned off, and says what that does', async () => {
		const s = source()
		const name = s.fields.find((f) => f.primary)!.id
		s.writeText([{ row: s.rows[0], field: name, text: '=1+1' }])
		const files: Blob[] = []
		vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: (b: Blob) => (files.push(b), 'blob:x'), revokeObjectURL: () => {} }))
		const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
		const textOf = (b: Blob) => new Promise<string>((done) => {
			const r = new FileReader()
			r.onload = () => done(String(r.result))
			r.readAsText(b)
		})
		render(ViewHost, { source: s, view: viewOf(), exportCSV: true })
		await tick()
		await openMore()
		const safe = screen.getByRole('menuitemcheckbox', { name: 'Safe for spreadsheets' })
		expect(safe).toHaveAttribute('aria-checked', 'true')
		await fireEvent.click(screen.getByTestId('export-csv'))
		expect(await textOf(files[0])).toContain("'=1+1")
		await openMore()
		await fireEvent.click(screen.getByTestId('export-csv-safe'))
		expect(screen.getByTestId('export-csv-safe')).toHaveAttribute('aria-checked', 'false')
		await fireEvent.click(screen.getByTestId('export-csv'))
		expect(await textOf(files[1])).toContain('=1+1')
		expect(await textOf(files[1])).not.toContain("'=1+1")
		click.mockRestore()
		vi.unstubAllGlobals()
	})

	it('offers Import only on a source that can add rows', async () => {
		const s = source()
		s.can.edit = false
		render(ViewHost, { source: s, view: viewOf(), exportCSV: true, importCSV: true })
		await tick()
		await openMore()
		expect(screen.getByTestId('export-csv')).toBeInTheDocument()
		expect(screen.queryByTestId('import-csv')).toBeNull()
	})
})

describe('the hidden rows button', () => {
	it('opens a menu that shows the hidden rows and stays open, or unhides them all as one undo step', async () => {
		const v = viewOf()
		const s = source()
		v.hiddenRows = s.rows.slice(0, 3)
		render(ViewHost, { source: s, view: v })
		await tick()
		const rows = screen.getAllByRole('row').length
		await fireEvent.keyDown(screen.getByTestId('show-hidden'), { key: 'Enter' })
		const show = await screen.findByTestId('show-hidden-rows')
		expect(show).toHaveTextContent('Show the 3 hidden rows')
		await fireEvent.click(show)
		await tick()
		expect(v.showHidden).toBe(true)
		expect(screen.getByTestId('unhide-all')).toBeInTheDocument()
		await fireEvent.click(screen.getByTestId('unhide-all'))
		await tick()
		expect(v.hiddenRows).toEqual([])
		expect(screen.queryByTestId('show-hidden')).toBeNull()
		await waitFor(() => expect(screen.getAllByRole('row').length).toBeGreaterThanOrEqual(rows))
	})
})
