// A list's line under the title (nitpicks, 2026-12-08): when the view shows a property there, every
// row keeps the line, a row with no value too, so the rows are one height (Notion's, Mail's, Linear's
// rows are). With no property shown, no row has the line. Lines 3's preview line is kept the same way.
// The heights themselves are measured in a browser, by an app's end-to-end tests.
import '@testing-library/jest-dom/vitest'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { cleanup, render } from '@testing-library/svelte'
import ViewHost from './ViewHost.svelte'
import { MemorySource } from './sources/memory.svelte'
import { makeView, setHidden, type ListRows } from './core'
import type { Field } from './core/model'
import { loadAll } from './load-all'

beforeAll(loadAll)

afterEach(cleanup)

const FIELDS: Field[] = [
	{ id: 'name', name: 'Name', type: 'text', primary: true },
	{ id: 'note', name: 'Note', type: 'text' },
	{ id: 'body', name: 'Body', type: 'text' },
]

function show(list: ListRows = {}, hideNote = false) {
	const source = new MemorySource(structuredClone(FIELDS), [
		{ id: 'a', values: { name: 'Export and automations', note: 'Phase 6.', body: 'Opening words' } },
		{ id: 'b', values: { name: 'Later', note: null, body: null } },
	])
	const view = $state(makeView(source.fields, { kind: 'list', list }))
	setHidden(view, 'body', true)
	if (hideNote) setHidden(view, 'note', true)
	render(ViewHost, { source, view })
}
const row = (id: string) => document.querySelector(`[data-row-id="${id}"]`)!

describe('list line under the title', () => {
	it('is kept on a row with no value when the view shows a property there', () => {
		show()
		for (const id of ['a', 'b']) expect(row(id).querySelector('[data-testid=list-line]')).toBeInTheDocument()
		expect(row('a').querySelector('[data-testid=item-fields]')).toHaveTextContent('Phase 6.')
		expect(row('b').querySelector('[data-testid=item-fields]')).toBeNull()
	})
	it('is kept the same way with Lines set to 2', () => {
		show({ lines: 2 })
		for (const id of ['a', 'b']) expect(row(id).querySelector('[data-testid=list-line]')).toBeInTheDocument()
	})
	it('is left out of every row when the view shows no property there', () => {
		show({}, true)
		for (const id of ['a', 'b']) {
			expect(row(id).querySelector('[data-testid=list-line]')).toBeNull()
			expect(row(id).querySelector('.parasol-list-item-sub')).toBeNull()
		}
	})
	it('keeps the preview line too with Lines set to 3', () => {
		show({ lines: 3, preview: 'body' })
		for (const id of ['a', 'b']) expect(row(id).querySelector('[data-testid=list-preview]')).toBeInTheDocument()
		expect(row('a').querySelector('[data-testid=list-preview]')).toHaveTextContent('Opening words')
		expect(row('b').querySelector('[data-testid=list-preview]')).toHaveTextContent('')
	})
	it('has no line in one-line rows', () => {
		show({ lines: 1 })
		for (const id of ['a', 'b']) expect(row(id).querySelector('[data-testid=list-line]')).toBeNull()
	})
})
