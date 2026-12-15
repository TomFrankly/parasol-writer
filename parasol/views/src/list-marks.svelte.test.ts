// A List's Unread and Initials options (2026-11-26): a checkbox property marks a row unread (a bolder
// title and a dot, as in Mail), and a row with no picture at its start shows a property's first
// letter in its place, as does one whose picture fails to load. Unset, the rows are as before.
import '@testing-library/jest-dom/vitest'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/svelte'
import { flushSync } from 'svelte'
import ViewHost from './ViewHost.svelte'
import { MemorySource } from './sources/memory.svelte'
import { makeView, setHidden, type ListRows } from './core'
import type { Field } from './core/model'
import { loadAll } from './load-all'

beforeAll(loadAll)

afterEach(cleanup)

const FIELDS: Field[] = [
	{ id: 'subject', name: 'Subject', type: 'text', primary: true },
	{ id: 'from', name: 'From', type: 'text' },
	{ id: 'unread', name: 'Unread', type: 'checkbox' },
	{ id: 'pic', name: 'Picture', type: 'image' },
]
const PNG = 'data:image/png;base64,iVBORw0KGgo='

function show(list: ListRows) {
	const source = new MemorySource(structuredClone(FIELDS), [
		{ id: 'a', values: { subject: 'Lunch on Friday?', from: 'ana Ruiz', unread: true, pic: PNG } },
		{ id: 'b', values: { subject: 'Invoice 1042', from: 'Marcus Lee', unread: false, pic: null } },
	])
	const view = $state(makeView(source.fields, { kind: 'list', list: { picture: 'start', lines: 2, ...list } }))
	view.gallery.cover = 'pic'
	setHidden(view, 'pic', true)
	render(ViewHost, { source, view })
}
const row = (id: string) => document.querySelector(`[data-row-id="${id}"]`)!

describe('list Unread', () => {
	it('marks nothing when unset', () => {
		show({})
		expect(screen.queryAllByTestId('list-unread-dot')).toHaveLength(0)
		expect(row('a')).not.toHaveClass('unread')
	})
	it('marks the rows whose checkbox is checked, with a dot and a bolder title', () => {
		show({ unread: 'unread' })
		expect(row('a')).toHaveClass('unread')
		expect(row('b')).not.toHaveClass('unread')
		const dots = screen.getAllByTestId('list-unread-dot')
		expect(dots).toHaveLength(1)
		expect(row('a')).toContainElement(dots[0])
		expect(dots[0]).toHaveAccessibleName('Unread')
	})
	it('ignores a property that isn’t a checkbox', () => {
		show({ unread: 'from' })
		expect(screen.queryAllByTestId('list-unread-dot')).toHaveLength(0)
	})
})

describe('list Initials', () => {
	it('keeps a blank slot for a row with no picture when unset', () => {
		show({})
		expect(screen.queryAllByTestId('list-initial')).toHaveLength(0)
		expect(row('b').querySelector('.dv-thumb')).toHaveClass('empty')
	})
	it('shows the property’s first letter where a row has no picture', () => {
		show({ initials: 'from' })
		const letters = screen.getAllByTestId('list-initial')
		expect(letters).toHaveLength(1)
		expect(row('b')).toContainElement(letters[0])
		expect(letters[0]).toHaveTextContent('M')
		expect(row('b').querySelector('.dv-thumb')).not.toHaveClass('empty')
	})
	it('shows the letter in place of a picture that fails to load', () => {
		show({ initials: 'from' })
		const img = row('a').querySelector('img')!
		fireEvent.error(img)
		flushSync()
		expect(row('a').querySelector('img')).toBeNull()
		expect(row('a').querySelector('[data-testid="list-initial"]')).toHaveTextContent('A')
	})
	it('without Initials, a picture that fails to load leaves a blank slot', () => {
		show({})
		fireEvent.error(row('a').querySelector('img')!)
		flushSync()
		expect(row('a').querySelector('img')).toBeNull()
		expect(row('a').querySelector('.dv-thumb')).toHaveClass('empty')
	})
})
