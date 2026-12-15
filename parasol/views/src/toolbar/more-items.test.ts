import { describe, expect, it } from 'vitest'
import { moreGroups, type ViewMore } from './more-items'
import type { ViewConfig } from '../core/view'

const view = { id: 'v' } as ViewConfig
const base = { view, paged: false, canImport: true, canEdit: true, phone: false }
const kinds = (more: ViewMore, o: Partial<typeof base> = {}) => moreGroups({ ...base, ...o, more }).map((g) => g.map((m) => (m.kind === 'app' ? m.item.id : m.kind)))

describe('the toolbar’s ⋯ menu', () => {
	it('has nothing in it unless the app puts something there', () => {
		expect(kinds({})).toEqual([])
		expect(kinds({}, { canImport: false, canEdit: false })).toEqual([])
	})

	it('lists Export and Import only when the app turns them on', () => {
		expect(kinds({ exportCSV: true })).toEqual([['export-csv']])
		expect(kinds({ importCSV: true })).toEqual([['import-csv']])
		expect(kinds({ exportCSV: true, importCSV: true })).toEqual([['export-csv', 'import-csv']])
	})

	it('offers Import only while the source can add and edit rows', () => {
		expect(kinds({ exportCSV: true, importCSV: true }, { canImport: false })).toEqual([['export-csv']])
	})

	it('never offers Export on a paged source', () => {
		expect(kinds({ exportCSV: true }, { paged: true })).toEqual([])
	})

	it('puts the app’s own items in a group of their own, under the kit’s', () => {
		const menu = (v: ViewConfig) => [{ id: `sync-${v.id}`, label: 'Sync now', run: () => {} }]
		expect(kinds({ exportCSV: true, menu })).toEqual([['export-csv'], ['sync-v']])
		expect(kinds({ menu: () => [] })).toEqual([])
	})

	it('leads with Undo and Redo on a phone with an editable source, and nowhere else', () => {
		expect(kinds({}, { phone: true })).toEqual([['undo', 'redo']])
		expect(kinds({ exportCSV: true }, { phone: true })).toEqual([['undo', 'redo'], ['export-csv']])
		expect(kinds({}, { phone: true, canEdit: false })).toEqual([])
		expect(kinds({ exportCSV: true })).toEqual([['export-csv']])
	})
})
