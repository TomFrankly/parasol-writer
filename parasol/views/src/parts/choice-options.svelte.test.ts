// A choice property's options in Edit property (ChoiceOptions, PropertyEditor): pills in groups,
// each option's ⋯ menu, Sort, and editing options from a view opening Customize view on the property.
import '@testing-library/jest-dom/vitest'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/svelte'
import { flushSync, tick } from 'svelte'
import PropertyEditor from './PropertyEditor.svelte'
import { MemorySource } from '../sources/memory.svelte'
import { ViewModel } from '../view-model.svelte'
import { makeView, sortOptions, type Field } from '../core'
import { loadAll } from '../load-all'

beforeAll(loadAll)
vi.setConfig({ testTimeout: 20_000 })
afterEach(cleanup)

const FIELDS: Field[] = [
	{ id: 'name', name: 'Name', type: 'text', primary: true },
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
]
function open() {
	const s = new MemorySource(structuredClone(FIELDS), [{ id: 'a', values: { name: 'A', tags: ['db'] } }])
	const view = $state(makeView(s.fields, { kind: 'table' }))
	const vm = new ViewModel(s, view)
	render(PropertyEditor, { vm, field: 'tags' })
	return { s, vm, tags: () => s.fields.find((f) => f.id === 'tags')! }
}
const settle = async () => {
	flushSync()
	await tick()
	flushSync()
}
/** Opens a kit DropdownMenu from its trigger, as a click does (Bits UI opens on pointer down). */
async function openMenu(trigger: HTMLElement) {
	await fireEvent.pointerDown(trigger, { button: 0, pointerType: 'mouse' })
	await fireEvent.pointerUp(trigger, { button: 0, pointerType: 'mouse' })
	await fireEvent.click(trigger)
	await settle()
}
const labels = () => screen.getAllByTestId('option-row').map((r) => r.textContent?.trim())

describe('Edit property’s options', () => {
	it('shows each option as a pill, options in no group first, then each group under its name', () => {
		open()
		expect(screen.getAllByTestId('group-name').map((g) => g.textContent)).toEqual(['Front end'])
		expect(labels()).toEqual(['Database', 'UI', 'CSS'])
		expect(screen.getByTestId('prop-description')).toHaveAttribute('placeholder', 'Describe this property’s purpose')
	})

	it('makes an option the default and deletes one from its ⋯ menu', async () => {
		const { tags } = open()
		await openMenu(screen.getByTestId('option-menu-css'))
		await fireEvent.click(await screen.findByTestId('option-default'))
		await settle()
		expect(tags().defaultOption).toBe('css')
		expect(within(screen.getAllByTestId('option-row')[2]).getByTestId('option-default-badge')).toBeInTheDocument()
		await openMenu(screen.getByTestId('option-menu-css'))
		await fireEvent.click(await screen.findByTestId('option-delete'))
		await settle()
		expect(tags().options!.map((o) => o.id)).toEqual(['db', 'ui'])
		expect(tags().defaultOption).toBeUndefined()
	})

	it('adds a group, and an option to it', async () => {
		const { tags } = open()
		await fireEvent.click(screen.getByTestId('group-add'))
		await settle()
		const name = screen.getByTestId('option-rename') as HTMLInputElement
		await fireEvent.input(name, { target: { value: 'Back end' } })
		await fireEvent.keyDown(name, { key: 'Enter' })
		await settle()
		expect(tags().optionGroups!.map((g) => g.label)).toEqual(['Front end', 'Back end'])
		await fireEvent.click(screen.getAllByTestId('group-option-add')[1])
		await settle()
		const add = screen.getByTestId('group-option-new') as HTMLInputElement
		await fireEvent.input(add, { target: { value: 'Postgres' } })
		await fireEvent.keyDown(add, { key: 'Enter' })
		await settle()
		const back = tags().optionGroups![1].id
		expect(tags().options!.find((o) => o.label === 'Postgres')?.group).toBe(back)
	})

	it('deleting a group keeps its options, in no group', async () => {
		const { tags } = open()
		await openMenu(screen.getByTestId('group-menu-front'))
		await fireEvent.click(await screen.findByTestId('group-remove'))
		await settle()
		expect(tags().optionGroups).toBeUndefined()
		expect(tags().options!.map((o) => o.group)).toEqual([undefined, undefined, undefined])
	})

	it('Sort A → Z keeps the options by name, new ones too, and hides the grips', async () => {
		const { s, tags } = open()
		expect(screen.getByTestId('option-grip-db')).toBeInTheDocument()
		await fireEvent.click(screen.getByTestId('prop-option-sort'))
		await fireEvent.click(await screen.findByTestId('prop-option-sort-alphabetical'))
		await settle()
		expect(tags().optionSort).toBe('alphabetical')
		expect(tags().options!.map((o) => o.label)).toEqual(['CSS', 'Database', 'UI'])
		expect(screen.queryByTestId('option-grip-db')).toBeNull()
		// An option typed into a cell lands in its sorted place.
		s.writeText([{ row: 'a', field: 'tags', text: 'Database, Accessibility' }])
		expect(tags().options!.map((o) => o.label)).toEqual(['Accessibility', 'CSS', 'Database', 'UI'])
	})
})

describe('sortOptions', () => {
	it('sorts by name for A → Z and Z → A, numbers in number order, and leaves Manual alone', () => {
		const o = [{ label: 'b' }, { label: 'Item 10' }, { label: 'a' }, { label: 'Item 9' }]
		expect(sortOptions(o, 'alphabetical').map((x) => x.label)).toEqual(['a', 'b', 'Item 9', 'Item 10'])
		expect(sortOptions(o, 'reverse').map((x) => x.label)).toEqual(['Item 10', 'Item 9', 'b', 'a'])
		expect(sortOptions(o, 'manual')).toBe(o)
	})
})

describe('Edit options', () => {
	it('opens Customize view on the property from a view, and Edit property beside it from a page', () => {
		const s = new MemorySource(structuredClone(FIELDS), [])
		const vm = new ViewModel(s, makeView(s.fields))
		vm.editOptions('tags')
		expect(vm.settings).toBe('property')
		expect(vm.settingsField).toBe('tags')
		vm.settings = null
		const name = document.createElement('button')
		vm.editOptions('tags', name)
		expect(vm.settings).toBeNull()
		expect(vm.propertyFor).toEqual({ field: 'tags', anchor: name })
	})
})
