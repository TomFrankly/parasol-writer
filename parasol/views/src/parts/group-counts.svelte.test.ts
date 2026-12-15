// Counts as (ChoiceGroup.counts): a choice field's group says what it shows as when a list draws the
// property as a checkbox. One group each counts as Unchecked and as Checked.
import '@testing-library/jest-dom/vitest'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/svelte'
import { flushSync, tick } from 'svelte'
import PropertyEditor from './PropertyEditor.svelte'
import { MemorySource } from '../sources/memory.svelte'
import { ViewModel } from '../view-model.svelte'
import { makeView, type Field } from '../core'
import { loadAll } from '../load-all'

beforeAll(loadAll)
vi.setConfig({ testTimeout: 20_000 })
afterEach(cleanup)

const STATUS: Field = {
	id: 'status',
	name: 'Status',
	type: 'choice',
	options: [
		{ id: 'todo', label: 'To Do', group: 'open' },
		{ id: 'done', label: 'Done', group: 'finished' },
	],
	optionGroups: [
		{ id: 'open', label: 'To-do', counts: 'checked' },
		{ id: 'finished', label: 'Complete' },
	],
}
const settle = async () => {
	flushSync()
	await tick()
	flushSync()
}
async function press(el: HTMLElement) {
	await fireEvent.pointerDown(el, { button: 0, pointerType: 'mouse' })
	await fireEvent.pointerUp(el, { button: 0, pointerType: 'mouse' })
	await fireEvent.click(el)
	await settle()
}

describe('Counts as', () => {
	it("sets what a group counts as, taking Checked from the group that had it, and shows it as a box by the group's name", async () => {
		const s = new MemorySource([{ id: 'name', name: 'Name', type: 'text', primary: true }, structuredClone(STATUS)], [])
		const vm = new ViewModel(s, makeView(s.fields, { kind: 'list' }))
		render(PropertyEditor, { vm, field: 'status' })
		const groups = () => s.fields.find((f) => f.id === 'status')!.optionGroups!
		expect(screen.getByTestId('group-counts-open')).toBeInTheDocument()
		await press(screen.getByTestId('group-menu-finished'))
		await press(await screen.findByTestId('group-counts'))
		await fireEvent.keyDown(screen.getByTestId('group-counts'), { key: 'ArrowRight' })
		await settle()
		await fireEvent.click(await screen.findByTestId('group-counts-checked'))
		await settle()
		expect(groups().map((g) => g.counts)).toEqual([undefined, 'checked'])
		expect(screen.queryByTestId('group-counts-open')).toBeNull()
		expect(screen.getByTestId('group-counts-finished').querySelector('[role="checkbox"]')).toHaveAttribute('aria-checked', 'true')
	})
})
