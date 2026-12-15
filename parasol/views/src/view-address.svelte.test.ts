import { afterEach, describe, expect, it } from 'vitest'
import { ViewAddress, slugOf, type AddressedViews } from './address.svelte'

// Haiku 9: the view in the address too (rule 104), both ways.
function views(current = 'all'): AddressedViews & { current: string } {
	const v = { all: [{ id: 'all' }, { id: 'caught' }], current, select: (id: string) => (v.current = id) }
	return v
}
const flush = () => new Promise((r) => queueMicrotask(() => r(null)))

describe('ViewAddress', () => {
	afterEach(() => history.replaceState(null, '', '#'))

	it('names the current view', () => {
		history.replaceState(null, '', '#/dex')
		const at = new ViewAddress('#/dex', views())
		expect(at.address()).toBe('#/dex/all')
		expect(location.hash).toBe('#/dex/all')
		expect(at.hrefOf('caught', '25')).toBe('#/dex/caught/25')
	})

	it('moves the address with the view, keeping the open row', () => {
		history.replaceState(null, '', '#/dex/all/25')
		const v = views()
		const at = new ViewAddress('#/dex', v)
		at.address()
		v.select('caught')
		expect(at.address()).toBe('#/dex/caught')
		expect(location.hash).toBe('#/dex/caught/25')
	})

	it('picks the view an address names (a link, a reload)', async () => {
		history.replaceState(null, '', '#/dex/caught/25')
		const v = views()
		const at = new ViewAddress('#/dex', v)
		expect(at.address()).toBe('#/dex/caught')
		await flush()
		expect(v.current).toBe('caught')
		expect(location.hash).toBe('#/dex/caught/25')
	})

	it('shows the current view for one that’s gone, and leaves other sections alone', () => {
		history.replaceState(null, '', '#/dex/deleted/4')
		const at = new ViewAddress('#/dex', views())
		expect(at.address()).toBe('#/dex/all')
		expect(location.hash).toBe('#/dex/all/4')
		history.replaceState(null, '', '#/journal/9')
		at.address()
		expect(location.hash).toBe('#/journal/9')
	})

	it('names a view by its name, numbering a second of the same name', async () => {
		history.replaceState(null, '', '#/dex')
		const v = {
			all: [{ id: 'view-mwwuh0i7-4', name: 'Board by type' }, { id: 'v2', name: 'Board by type' }, { id: 'v3', name: '★' }],
			current: 'view-mwwuh0i7-4',
			select: (id: string) => (v.current = id),
		}
		const at = new ViewAddress('#/dex', v)
		expect(at.address()).toBe('#/dex/board-by-type')
		expect(at.hrefOf('v2', '6')).toBe('#/dex/board-by-type-2/6')
		expect(at.hrefOf('v3')).toBe('#/dex/v3')
		history.replaceState(null, '', '#/dex/board-by-type-2/6')
		expect(at.address()).toBe('#/dex/board-by-type-2')
		await flush()
		expect(v.current).toBe('v2')
	})

	it('follows a rename, and still finds a view by its id', async () => {
		history.replaceState(null, '', '#/dex/view-a/3')
		const v = {
			all: [{ id: 'view-a', name: 'Table' }, { id: 'view-b', name: 'Gallery' }],
			current: 'view-b',
			select: (id: string) => (v.current = id),
		}
		const at = new ViewAddress('#/dex', v)
		expect(at.address()).toBe('#/dex/table')
		await flush()
		expect(v.current).toBe('view-a')
		at.address()
		expect(location.hash).toBe('#/dex/table/3')
		v.all[0].name = 'List'
		expect(at.address()).toBe('#/dex/list')
		expect(location.hash).toBe('#/dex/list/3')
	})

	it('slugs names plainly', () => {
		expect(slugOf('Artworks by Department!')).toBe('artworks-by-department')
		expect(slugOf('  ')).toBe('')
	})
})
