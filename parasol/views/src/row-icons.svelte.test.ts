// A row's page icon (the source's `pageIcon` field): drawn before the title in a table's
// title cell, a list row and a card; a click opens the IconPicker and a pick or Remove is written
// through the source (one undo step); a read-only field shows the icon with no button. The field is
// hidden in a new view, and its value reads as text (copy, search, sort) as its name or emoji.
import '@testing-library/jest-dom/vitest'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/svelte'
import ViewHost from './ViewHost.svelte'
import { MemorySource } from './sources/memory.svelte'
import { DEFAULT_PAGE_ICON, formatValue, iconField, makeView, orderedFields, setRowIcon, showsPageIcons, type ViewConfig, type ViewKind } from './core'
import type { Field } from './core/model'
import { loadAll } from './load-all'

// The layouts, the page's editor and the rich text field load on first use; these tests draw them at once.
beforeAll(loadAll)

afterEach(cleanup)

const FIELDS: Field[] = [
	{ id: 'name', name: 'Name', type: 'text', primary: true },
	{ id: 'icon', name: 'Icon', type: 'text', pageIcon: true },
]
const rocket = { type: 'emoji', emoji: '🚀' } as const

function source(readOnly = false) {
	const fields = structuredClone(FIELDS)
	if (readOnly) fields[1].readOnly = true
	return new MemorySource(fields, [
		{ id: 'a', values: { name: 'A', icon: rocket } },
		{ id: 'b', values: { name: 'B', icon: null } },
	])
}
function show(kind: ViewKind, s = source(), more: Partial<ViewConfig> = {}) {
	const view = $state({ ...makeView(s.fields, { kind }), ...more })
	render(ViewHost, { source: s, view })
	return s
}

describe('row page icons', () => {
	it('the field is hidden in a new view, and reads as text by its emoji or name', () => {
		const s = source()
		expect(orderedFields(makeView(s.fields), s.fields).find((x) => x.field.id === 'icon')?.hidden).toBe(true)
		expect(formatValue(rocket, s.fields[1])).toBe('🚀')
		expect(formatValue({ type: 'icon', name: 'lucide:house', color: 'blue' }, s.fields[1])).toBe('lucide:house')
	})

	it('setRowIcon writes a pick or Remove as one undo step; a read-only field refuses', () => {
		const s = source()
		expect(iconField(s)?.id).toBe('icon')
		expect(setRowIcon(s, 'b', { type: 'icon', name: 'lucide:star' })).toBe(true)
		expect(s.cell('b', 'icon').value).toEqual({ type: 'icon', name: 'lucide:star' })
		setRowIcon(s, 'a', null)
		expect(s.cell('a', 'icon').value ?? null).toBeNull()
		s.undo()
		expect(s.cell('a', 'icon').value).toEqual(rocket)
		expect(setRowIcon(source(true), 'a', null)).toBe(false)
	})

	// A gallery lays its cards out by its width, which jsdom hasn't: the board draws the same Card.
	for (const kind of ['table', 'list', 'board'] as ViewKind[])
		it(`${kind}: the icon shows before the title of a row that has one`, () => {
			show(kind)
			const icons = screen.getAllByTestId('row-icon')
			expect(icons).toHaveLength(1)
			expect(icons[0]).toHaveTextContent('🚀')
		})

	// t: nitpick ct777ypcky. A row with no icon shows the default page icon (Lucide's file-text), so titles line up.
	for (const kind of ['table', 'list', 'board'] as ViewKind[])
		it(`${kind}: a row with no icon shows the default page icon; Show page icon off hides both`, async () => {
			show(kind)
			const dflt = screen.getAllByTestId('row-icon-default')
			expect(dflt).toHaveLength(1)
			expect(dflt[0]).toHaveAccessibleName('Add icon')
			cleanup()
			show(kind, source(), { pageIcons: false })
			expect(screen.queryAllByTestId('row-icon')).toHaveLength(0)
			expect(screen.queryAllByTestId('row-icon-default')).toHaveLength(0)
		})

	it('calendar: an event shows its page icon, or the default; Show page icon off hides both', () => {
		const day = `${new Date().toISOString().slice(0, 7)}-10`
		const fields: Field[] = [...structuredClone(FIELDS), { id: 'on', name: 'On', type: 'date' }]
		const make = () => new MemorySource(fields, [
			{ id: 'a', values: { name: 'A', icon: rocket, on: day } },
			{ id: 'b', values: { name: 'B', icon: null, on: day } },
		])
		show('calendar', make(), { calendar: { field: 'on' } })
		expect(screen.getAllByTestId('row-icon')).toHaveLength(1)
		expect(screen.getAllByTestId('row-icon-default')).toHaveLength(1)
		cleanup()
		show('calendar', make(), { calendar: { field: 'on' }, pageIcons: false })
		expect(screen.queryAllByTestId('row-icon')).toHaveLength(0)
		expect(screen.queryAllByTestId('row-icon-default')).toHaveLength(0)
	})

	it('Show page icon is on unless turned off; a source without a page icon field shows no default', () => {
		const s = source()
		expect(DEFAULT_PAGE_ICON).toBe('lucide:file-text')
		expect(showsPageIcons(makeView(s.fields))).toBe(true)
		expect(showsPageIcons({ ...makeView(s.fields), pageIcons: false })).toBe(false)
		cleanup()
		const plain = new MemorySource([FIELDS[0]], [{ id: 'a', values: { name: 'A' } }])
		const view = $state(makeView(plain.fields, { kind: 'list' }))
		render(ViewHost, { source: plain, view })
		expect(screen.queryAllByTestId('row-icon-default')).toHaveLength(0)
	})

	it('a click on the default icon opens the picker, and a pick sets the row’s icon', async () => {
		const s = show('table')
		await fireEvent.click(screen.getByRole('button', { name: 'Add icon' }))
		expect(await screen.findByRole('dialog', { name: 'Change the page icon', hidden: true })).toBeInTheDocument()
		expect(s.cell('b', 'icon').value ?? null).toBeNull()
	})

	it('a click on the icon opens the picker, and Remove takes the icon away', async () => {
		const s = show('table')
		await fireEvent.click(screen.getByRole('button', { name: 'Change icon' }))
		await fireEvent.click(await screen.findByRole('button', { name: 'Remove', hidden: true }))
		expect(s.cell('a', 'icon').value ?? null).toBeNull()
		await waitFor(() => expect(screen.queryAllByTestId('row-icon')).toHaveLength(0))
		expect(screen.getAllByTestId('row-icon-default')).toHaveLength(2)
	})

	it('a read-only icon shows without a button', () => {
		show('table', source(true))
		expect(screen.getByTestId('row-icon')).toHaveTextContent('🚀')
		expect(screen.queryByRole('button', { name: 'Change icon' })).toBeNull()
		// The default shows too, without a button.
		expect(screen.getByTestId('row-icon-default').tagName).toBe('SPAN')
		expect(screen.queryByRole('button', { name: 'Add icon' })).toBeNull()
	})
})
