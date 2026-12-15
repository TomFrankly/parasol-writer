// What a view shows rides on its address (flourish 106), so a link or a reload shows the
// same rows; Copy link to view puts that address on the clipboard.
import '@testing-library/jest-dom/vitest'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/svelte'
import { flushSync, tick } from 'svelte'
import ViewHost from './ViewHost.svelte'
import { RowAddress, ViewAddress } from './address.svelte'
import { MemorySource } from './sources/memory.svelte'
import { addFilter, makeView, sortBy } from './core'
import { applyViewQuery, viewQuery } from './core/view-query'
import { FIELDS, sampleRows } from './sample/features'

afterEach(() => {
	cleanup()
	history.replaceState(null, '', '#')
})

const status = FIELDS.find((f) => f.id === 'status')!

describe('viewQuery', () => {
	it('writes sorts, group, filter and search, and reads them back into another view', () => {
		const a = makeView(FIELDS)
		a.sorts = [{ field: 'priority', dir: 'asc' }, { field: 'added', dir: 'desc' }]
		a.group = { field: 'status', collapsed: [] }
		const r = addFilter(a, status)
		r.value = status.options![0].id
		a.filters.push({ id: 'g', match: 'any', rules: [{ id: 'x', field: 'area', op: 'is', value: 'selection' }] })
		a.match = 'any'
		a.search = 'fill'
		const q = viewQuery(a)
		expect(q).toContain('sort=priority%2C-added')
		expect(q).toContain('group=status')
		const b = makeView(FIELDS)
		applyViewQuery(b, q, FIELDS)
		expect(b.sorts).toEqual(a.sorts)
		expect(b.group?.field).toBe('status')
		expect(b.match).toBe('any')
		expect(b.search).toBe('fill')
		expect(viewQuery(b)).toBe(q)
	})

	it('keeps a filter through a relation (FilterRule.through)', () => {
		const a = makeView(FIELDS)
		a.filters.push({ id: 't', field: 'status', through: 'state', op: 'is', value: 'active' })
		const b = makeView(FIELDS)
		applyViewQuery(b, viewQuery(a), FIELDS)
		expect(b.filters).toMatchObject([{ field: 'status', through: 'state', op: 'is', value: 'active' }])
		expect(viewQuery(b)).toBe(viewQuery(a))
	})

	it('is empty for a view with none of them, and leaves out fields the source lacks', () => {
		expect(viewQuery(makeView(FIELDS))).toBe('')
		const v = makeView(FIELDS)
		applyViewQuery(v, 'sort=gone,priority&group=gone&filter=%5B%5B%22gone%22%2C%22is%22%5D%5D', FIELDS)
		expect(v.sorts).toEqual([{ field: 'priority', dir: 'asc' }])
		expect(v.group).toBeNull()
		expect(v.filters).toEqual([])
	})

	it('shows every row for a filter that isn’t JSON', () => {
		const v = makeView(FIELDS)
		applyViewQuery(v, 'filter=nonsense', FIELDS)
		expect(v.filters).toEqual([])
	})
})

describe('the address keeps the query', () => {
	it('RowAddress reads the row before the query, and opening a row keeps it', () => {
		history.replaceState(null, '', '#/dex?sort=hp')
		const at = new RowAddress('#/dex')
		expect(at.row).toBeNull()
		expect(at.query).toBe('sort=hp')
		at.row = '25'
		expect(location.hash).toBe('#/dex/25?sort=hp')
		expect(at.row).toBe('25')
		at.query = 'group=type'
		expect(location.hash).toBe('#/dex/25?group=type')
	})

	it('ViewAddress names the view before the query', () => {
		history.replaceState(null, '', '#/dex/caught?sort=hp')
		const v = { all: [{ id: 'all' }, { id: 'caught' }], current: 'caught', select: (id: string) => (v.current = id) }
		const at = new ViewAddress('#/dex', v)
		expect(at.address()).toBe('#/dex/caught')
		expect(location.hash).toBe('#/dex/caught?sort=hp')
	})
})

describe('ViewHost with an address', { timeout: 15000 }, () => {
	const host = () => {
		const source = new MemorySource(structuredClone(FIELDS), sampleRows())
		const view = $state(makeView(FIELDS))
		render(ViewHost, { source, view, address: '#/v' })
		return view
	}

	it('a link sets what the view shows', async () => {
		history.replaceState(null, '', '#/v?sort=-priority&group=status')
		const view = host()
		await tick()
		expect(view.sorts).toEqual([{ field: 'priority', dir: 'desc' }])
		expect(view.group?.field).toBe('status')
	})

	it('a change to the view writes the address', async () => {
		history.replaceState(null, '', '#/v')
		const view = host()
		sortBy(view, 'priority', 'asc')
		flushSync()
		await tick()
		expect(location.hash).toBe('#/v?sort=priority')
		view.sorts = []
		flushSync()
		await tick()
		expect(location.hash).toBe('#/v')
	})

	it('Copy link to view puts the address, with its query, on the clipboard', async () => {
		history.replaceState(null, '', '#/v?sort=priority')
		const writeText = vi.fn(() => Promise.resolve())
		Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
		host()
		await tick()
		await fireEvent.contextMenu(screen.getAllByRole('tab')[0])
		await fireEvent.click(await screen.findByTestId('view-copy-link'))
		await waitFor(() => expect(writeText).toHaveBeenCalledWith(`${location.origin}${location.pathname}#/v?sort=priority`))
	})
})
