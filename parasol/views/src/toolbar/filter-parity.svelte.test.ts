// The filter tests every property type offers, as Notion's: text's is not, starts
// with and ends with; several options in one choice rule, and whole groups of options
// (Field.optionGroups); a multi-choice's contains / does not contain; a ref's things picked from
// a list, and "is broken"; a picture's is empty. And a choice field's default option, which a new
// row starts with, set with its groups in the options editor.
import '@testing-library/jest-dom/vitest'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/svelte'
import { flushSync } from 'svelte'
import ViewHost from '../ViewHost.svelte'
import { MemorySource } from '../sources/memory.svelte'
import { ViewModel } from '../view-model.svelte'
import { choiceArgs, defaultValues, makeView, onePerRule, pageQueryOf, runQuery, scopeFixes, setRefResolver, TYPES, type Field, type FilterItem, type RefResolver, type Value } from '../core'
import { loadAll } from '../load-all'
import { ruleSummary } from './rule-summary'

beforeAll(loadAll)
vi.setConfig({ testTimeout: 20_000 })
afterEach(() => {
	cleanup()
	setRefResolver(null)
})

const FIELDS: Field[] = [
	{ id: 'task', name: 'Task', type: 'text', primary: true },
	{
		id: 'status',
		name: 'Status',
		type: 'choice',
		options: [
			{ id: 'idea', label: 'Idea', hue: 'gray', group: 'todo' },
			{ id: 'build', label: 'Building', hue: 'blue', group: 'doing' },
			{ id: 'test', label: 'Testing', hue: 'purple', group: 'doing' },
			{ id: 'done', label: 'Done', hue: 'green', group: 'complete' },
		],
		optionGroups: [
			{ id: 'todo', label: 'To-do' },
			{ id: 'doing', label: 'In progress', hue: 'blue' },
			{ id: 'complete', label: 'Complete', hue: 'green' },
		],
		defaultOption: 'idea',
	},
	{
		id: 'tags',
		name: 'Tags',
		type: 'multi',
		options: [
			{ id: 'ui', label: 'UI', group: 'front' },
			{ id: 'css', label: 'CSS', group: 'front' },
			{ id: 'db', label: 'Database' },
		],
		optionGroups: [{ id: 'front', label: 'Front end' }],
	},
	{ id: 'project', name: 'Project', type: 'ref', refKinds: ['p'], many: true },
	{ id: 'cover', name: 'Cover', type: 'image', readOnly: true },
]
const ROWS = [
	{ id: 'a', values: { task: 'Send the invoice', status: 'idea', tags: ['db'], project: ['p:1'], cover: 'https://x.test/a.png' } },
	{ id: 'b', values: { task: 'Book the room', status: 'build', tags: ['ui', 'db'], project: ['p:2'] } },
	{ id: 'c', values: { task: 'Renew the domain', status: 'test', tags: ['css'], project: ['p:gone'] } },
	{ id: 'd', values: { task: 'Write the invoice notes', status: 'done', tags: [], project: [] } },
]
const NAMES: Record<string, string> = { 'p:1': 'Website', 'p:2': 'App', 'p:3': 'Ops' }
const resolver: RefResolver = {
	resolve: (id) => (NAMES[id] ? { name: NAMES[id], kind: 'p' } : { name: 'Deleted', kind: 'p', gone: true }),
	groupList: () => Object.keys(NAMES),
}
const src = () => new MemorySource(structuredClone(FIELDS), structuredClone(ROWS))
const rows = (field: string, op: string, value: Value) => runQuery(src(), makeView(FIELDS, { filters: [{ id: 'r', field, op, value }] })).rows
const field = (id: string) => FIELDS.find((f) => f.id === id)!

describe('text and link tests', () => {
	it('offer Notion\'s: is, is not, contains, does not contain, starts with, ends with, is empty, is not empty', () => {
		for (const t of [TYPES.text, TYPES.url]) expect(t.ops.map((o) => o.label)).toEqual(['contains', 'does not contain', 'is', 'is not', 'starts with', 'ends with', 'is empty', 'is not empty'])
	})
	it('match without minding case', () => {
		expect(rows('task', 'starts-with', 'send')).toEqual(['a'])
		expect(rows('task', 'ends-with', 'INVOICE')).toEqual(['a'])
		expect(rows('task', 'is-not', 'book the room')).toEqual(['a', 'c', 'd'])
	})
})

describe('choice rules on several options and on groups', () => {
	it('"is" matches any option picked, "is not" none of them', () => {
		expect(rows('status', 'is', ['idea', 'done'])).toEqual(['a', 'd'])
		expect(rows('status', 'is-not', ['idea', 'done'])).toEqual(['b', 'c'])
		// One option, as rules always held it.
		expect(rows('status', 'is', 'build')).toEqual(['b'])
	})
	it('a group stands for every option in it, beside single options', () => {
		expect([...choiceArgs(field('status'), 'group:doing')]).toEqual(['build', 'test'])
		expect(rows('status', 'is', 'group:doing')).toEqual(['b', 'c'])
		expect(rows('status', 'is', ['group:doing', 'done'])).toEqual(['b', 'c', 'd'])
		expect(rows('status', 'is-not', ['group:doing'])).toEqual(['a', 'd'])
	})
	it('a multi-choice calls them contains and does not contain, with groups too', () => {
		expect(TYPES.multi.ops.slice(0, 2).map((o) => `${o.id} ${o.label}`)).toEqual(['is contains', 'is-not does not contain'])
		expect(rows('tags', 'is', 'group:front')).toEqual(['b', 'c'])
		expect(rows('tags', 'is-not', ['ui', 'css'])).toEqual(['a', 'd'])
	})
	it('the chip names each pick', () => {
		const f = field('status')
		const ops = TYPES.choice.ops
		expect(ruleSummary(f, ops, ops[0], ['group:doing', 'done'])).toBe('Status: In progress, Done')
		expect(ruleSummary(f, ops, ops[1], ['idea', 'done'])).toBe('Status is not Idea, Done')
	})
	it('a scope rule on several options, or a group, gives a new row no value; on one it does', () => {
		const fixes = (value: Value) => scopeFixes(makeView(FIELDS, { scope: [{ id: 's', field: 'status', op: 'is', value }] }), FIELDS)
		expect(fixes(['idea', 'done'])).toEqual([])
		expect(fixes('group:doing')).toEqual([])
		expect(fixes(['done'])).toEqual([{ field: 'status', value: 'done' }])
	})
	it('a server gets one option per rule: a group of "is" (any) or of "is not" (all)', () => {
		const items: FilterItem[] = [
			{ id: 'r1', field: 'status', op: 'is', value: ['group:doing', 'done'] },
			{ id: 'r2', field: 'tags', op: 'is-not', value: ['ui', 'db'] },
			{ id: 'r3', field: 'status', op: 'is', value: ['idea'] },
		]
		expect(onePerRule(items, FIELDS)).toEqual([
			{ id: 'r1', match: 'any', rules: ['build', 'test', 'done'].map((value, i) => ({ id: `r1-${i}`, field: 'status', op: 'is', value })) },
			{ id: 'r2', match: 'all', rules: ['ui', 'db'].map((value, i) => ({ id: `r2-${i}`, field: 'tags', op: 'is-not', value })) },
			{ id: 'r3', field: 'status', op: 'is', value: 'idea' },
		])
		const q = pageQueryOf(makeView(FIELDS, { filters: [items[2]] }), FIELDS)
		expect(q.filters).toEqual([{ id: 'r0', field: 'status', op: 'is', value: 'idea' }])
	})
})

describe('refs', () => {
	it('"contains" and "does not contain" take things by id, a rule typed by name still works, and "is broken" finds deleted ones', () => {
		setRefResolver(resolver)
		expect(TYPES.ref.ops.map((o) => o.label)).toEqual(['contains', 'does not contain', 'name contains', 'is broken', 'is empty', 'is not empty'])
		expect(rows('project', 'is', ['p:1', 'p:2'])).toEqual(['a', 'b'])
		expect(rows('project', 'is-not', 'p:1')).toEqual(['b', 'c', 'd'])
		expect(rows('project', 'is', 'website')).toEqual(['a'])
		expect(rows('project', 'gone', null)).toEqual(['c'])
	})
})

describe('a picture', () => {
	it('filters by is empty and is not empty', () => {
		expect(rows('cover', 'filled', null)).toEqual(['a'])
		expect(rows('cover', 'empty', null)).toEqual(['b', 'c', 'd'])
		const vm = new ViewModel(src(), makeView(FIELDS))
		expect(vm.canFilterBy(field('cover'))).toBe(true)
	})
})

describe('a choice field\'s default option', () => {
	it('is what a new row starts with, unless the view\'s scope says otherwise', () => {
		expect(defaultValues(FIELDS)).toEqual([{ field: 'status', value: 'idea' }])
		expect(defaultValues([{ ...field('tags'), defaultOption: 'ui' }])).toEqual([{ field: 'tags', value: ['ui'] }])
		// An option that's gone is no default.
		expect(defaultValues([{ ...field('status'), defaultOption: 'nope' }])).toEqual([])
		const s = src()
		const vm = new ViewModel(s, makeView(FIELDS))
		const id = vm.addRow()!
		expect(s.cell(id, 'status').value).toBe('idea')
		const scoped = new ViewModel(s, makeView(FIELDS, { scope: [{ id: 's', field: 'status', op: 'is', value: 'done' }] }))
		const other = scoped.addRow()!
		expect(s.cell(other, 'status').value).toBe('done')
	})
})

async function chip(value: Value, field = 'status', op = 'is') {
	const view = $state(makeView(FIELDS, { filters: [{ id: 'r', field, op, value }] }))
	render(ViewHost, { source: src(), view })
	await fireEvent.click(screen.getByTestId('panel-filter'))
	const bar = screen.getByTestId('filter-chip')
	await fireEvent.click(bar)
	return { view, bar, editor: await screen.findByTestId('filter-chip-editor') }
}
const option = (scope: HTMLElement, name: string) => within(within(scope).getByRole('listbox')).getAllByRole('option').find((o) => o.textContent?.includes(name))!

describe('the value pickers', () => {
	it('a chip\'s editor picks several options and groups, and stays open', async () => {
		const { view, bar, editor } = await chip(null)
		const list = within(editor).getByRole('listbox')
		// Groups first, each noted, then the options.
		expect(within(list).getAllByRole('option').map((o) => o.textContent?.replace(/\s+/g, ' ').trim())).toEqual(['To-do Group', 'In progress Group', 'Complete Group', 'Idea', 'Building', 'Testing', 'Done'])
		await fireEvent.click(option(editor, 'In progress'))
		await fireEvent.click(option(editor, 'Idea'))
		flushSync()
		expect(view.filters[0]).toMatchObject({ value: ['group:doing', 'idea'] })
		expect(screen.getByTestId('filter-chip-editor')).toBeInTheDocument()
		expect(bar).toHaveTextContent('Status: In progress, Idea')
		// Unpicking down to one keeps it as one id, as rules always held it.
		await fireEvent.click(option(editor, 'In progress'))
		flushSync()
		expect(view.filters[0]).toMatchObject({ value: 'idea' })
	})

	it('a card\'s list picks several and keeps them, the button showing their tags', async () => {
		const view = $state(makeView(FIELDS, { filters: [{ id: 'g', match: 'all', rules: [{ id: 'r', field: 'status', op: 'is', value: 'idea' }] }] }))
		render(ViewHost, { source: src(), view })
		await fireEvent.click(screen.getByTestId('panel-filter'))
		await fireEvent.click(screen.getByTestId('filter-chip-group'))
		const card = await screen.findByTestId('filter-rule')
		await fireEvent.click(within(card).getByTestId('filter-choice'))
		const list = await screen.findByRole('listbox', { name: 'Options' })
		await fireEvent.click(within(list).getAllByRole('option').find((o) => o.textContent?.includes('Done'))!)
		flushSync()
		const rule = (view.filters[0] as { rules: { value: Value }[] }).rules[0]
		expect(rule.value).toEqual(['idea', 'done'])
		expect(screen.getByRole('listbox', { name: 'Options' })).toBeInTheDocument()
		expect(within(card).getByTestId('filter-choice')).toHaveAccessibleName('Value: Idea, Done')
	})

	it('a ref rule picks from the things the resolver lists', async () => {
		setRefResolver(resolver)
		const { view, editor } = await chip(null, 'project')
		expect(within(within(editor).getByRole('listbox')).getAllByRole('option').map((o) => o.textContent?.trim())).toEqual(['Website', 'App', 'Ops'])
		await fireEvent.click(option(editor, 'App'))
		flushSync()
		expect(view.filters[0]).toMatchObject({ value: 'p:2' })
	})

	it('a picture is offered among the properties to filter by', async () => {
		const view = $state(makeView(FIELDS))
		render(ViewHost, { source: src(), view })
		await fireEvent.click(screen.getByTestId('panel-filter'))
		// With no filter yet, the Filter button lists the properties.
		expect(await screen.findByTestId('filter-pick-cover')).toHaveTextContent('Cover')
		await fireEvent.click(screen.getByTestId('filter-pick-cover').closest('[role="option"]')!)
		await waitFor(() => expect(view.filters[0]).toMatchObject({ field: 'cover', op: 'empty' }))
	})
})
