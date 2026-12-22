// A database view block's tabs (fb-tabs): each a saved view of the database, the one picked kept
// per person and per block (never in the page), the default changed only by Set as default.
import { describe, expect, it } from 'vitest'
import { makeView } from '../core/view'
import type { Field } from '../core/model'
import type { ViewConfig, ViewKind } from '../core/view'
import { BlockViews, type BlockTabsOf } from './block-views.svelte'
import { blockHeight, BLOCK_MAX } from './layout'
import { copyAs } from '../view-names'

const fields: Field[] = [{ id: 'name', name: 'Name', type: 'text', primary: true }]

function setup({ readOnly = false, canEdit = true } = {}) {
	const views: ViewConfig[] = $state([makeView(fields, { name: 'Table', kind: 'table' }), makeView(fields, { name: 'Board', kind: 'board' }), makeView(fields, { name: 'Elsewhere', kind: 'list' })])
	const writes: string[] = []
	const block: BlockTabsOf = $state({
		tabs: [
			{ view: views[0].id, name: 'Table' },
			{ view: views[1].id, name: 'Board' },
		],
		default: views[0].id,
		blockId: 'b1',
		readOnly,
		addTab: (tab, after) => {
			writes.push(`add ${tab.name}${after ? ` after ${after}` : ''}`)
			const at = after ? block.tabs.findIndex((t) => t.view === after) + 1 : block.tabs.length
			block.tabs.splice(at, 0, tab)
		},
		removeTab: (v) => {
			writes.push(`remove ${v}`)
			block.tabs = block.tabs.filter((t) => t.view !== v)
		},
		setDefault: (v) => {
			writes.push(`default ${v}`)
			block.default = v
		},
	})
	const deleted: string[] = []
	const db = {
		get views() {
			return views
		},
		canEdit,
		makeView: (kind: ViewKind) => {
			const v = makeView(fields, { name: 'New', kind })
			views.push(v)
			return v.id
		},
		duplicateView: (v: ViewConfig) => {
			const c = { ...v, id: `${v.id}-copy`, name: `${v.name} copy` }
			views.push(c)
			return c.id
		},
		duplicateViewAs: undefined as ((v: ViewConfig, kind: ViewKind) => string) | undefined,
		deleteView: (id: string) => deleted.push(id),
	}
	const store = new Map<string, string>()
	const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string): void => void store.set(k, v) }
	const tabs = new BlockViews(
		() => block,
		() => db,
		() => `tab:${block.blockId}`,
		storage,
	)
	return { views, block, tabs, writes, deleted, store, storage, db }
}

describe('a database block’s tabs', () => {
	it('are the block’s views of the database, in the block’s order, never the others', () => {
		const { tabs, views } = setup()
		expect(tabs.all.map((v) => v.name)).toEqual(['Table', 'Board'])
		expect(tabs.view?.id).toBe(views[0].id)
	})

	it('keep the tab picked for this person and block in storage, not in the page', () => {
		const { tabs, views, writes, store, block, db, storage } = setup()
		tabs.select(views[1].id)
		expect(tabs.current).toBe(views[1].id)
		expect(writes).toEqual([])
		expect(store.get('tab:b1')).toBe(views[1].id)
		// The same person on another load: still that tab.
		const again = new BlockViews(
			() => block,
			() => db,
			() => 'tab:b1',
			storage,
		)
		expect(again.current).toBe(views[1].id)
	})

	it('show the default until a tab is picked, and change the default only by Set as default', () => {
		const { tabs, views, writes, block } = setup()
		const item = tabs.menu!(views[1])[0]
		expect(item).toMatchObject({ id: 'set-default', label: 'Set as default', disabled: false })
		item.run()
		expect(writes).toEqual([`default ${views[1].id}`])
		expect(block.default).toBe(views[1].id)
		expect(tabs.current).toBe(views[1].id)
		expect(tabs.menu!(views[1])[0]).toMatchObject({ label: 'Default view', disabled: true })
	})

	it('+ makes a view of the database and adds its tab (one write), then shows it', () => {
		const { tabs, writes, views } = setup()
		tabs.add!('gallery')
		expect(views).toHaveLength(4)
		expect(writes).toEqual(['add New'])
		expect(tabs.all.map((v) => v.name)).toEqual(['Table', 'Board', 'New'])
		expect(tabs.view?.kind).toBe('gallery')
	})

	it('duplicate puts the copy’s tab after the original', () => {
		const { tabs, views } = setup()
		tabs.duplicate!(views[0])
		expect(tabs.all.map((v) => v.name)).toEqual(['Table', 'Table copy', 'Board'])
	})

	it('Duplicate as is offered only when the database can copy into a layout, and puts the copy’s tab after the original', () => {
		const { tabs, views, db } = setup()
		expect(tabs.duplicateAs).toBeUndefined()
		db.duplicateViewAs = (v, kind) => {
			const c = copyAs(v, kind, fields, views.map((x) => x.name))
			views.push(c)
			return c.id
		}
		tabs.duplicateAs!(views[0], 'board')
		expect(tabs.all.map((v) => v.name)).toEqual(['Table', 'Board 2', 'Board'])
		expect(tabs.view?.kind).toBe('board')
	})

	it('delete deletes the view and takes its tab out, moving to a tab beside it', () => {
		const { tabs, views, deleted, writes } = setup()
		tabs.select(views[1].id)
		tabs.remove!(views[1])
		expect(deleted).toEqual([views[1].id])
		expect(writes).toEqual([`remove ${views[1].id}`])
		expect(tabs.current).toBe(views[0].id)
		// Never the last one.
		tabs.remove!(views[0])
		expect(deleted).toHaveLength(1)
	})

	it('a deleted view comes back with its tab, in its place, when the database can put one back', () => {
		const { tabs, views, writes, db } = setup()
		const [, second] = views
		tabs.remove!(second)
		expect(tabs.restore).toBeUndefined()
		const back: string[] = []
		Object.assign(db, { restoreView: (v: ViewConfig) => back.push(v.id) })
		tabs.restore!(second, 1)
		expect(back).toEqual([second.id])
		expect(writes.at(-1)).toBe(`add ${second.name} after ${views[0].id}`)
		expect(tabs.all.map((v) => v.id)).toContain(second.id)
		expect(tabs.current).toBe(second.id)
	})

	it('a copied block shows the same views: one deleted from the copy leaves the first block its tab, for when it comes back', () => {
		const { views, block, db } = setup()
		const second = views[1]
		const copy = $state({ ...block, tabs: [...block.tabs], blockId: 'copy' })
		copy.removeTab = (v) => (copy.tabs = copy.tabs.filter((t) => t.view !== v))
		Object.assign(db, { deleteView: (id: string) => views.splice(views.findIndex((v) => v.id === id), 1)})
		const of = (b: typeof block) => new BlockViews(() => b, () => db, () => `tab:${b.blockId}`, undefined)
		const [first, other] = [of(block), of(copy)]
		other.remove!(second)
		expect(first.all.map((v) => v.id)).not.toContain(second.id)
		expect(block.tabs.map((t) => t.view)).toContain(second.id)
		views.push(second)
		expect(first.all.map((v) => v.id)).toContain(second.id)
	})

	it('drop a tab whose view is gone', () => {
		const { tabs, views } = setup()
		views.splice(1, 1)
		expect(tabs.all.map((v) => v.name)).toEqual(['Table'])
	})

	it('only let you pick a tab on a page that can’t change, or a database whose views you can’t change', () => {
		const ro = setup({ readOnly: true }).tabs
		expect([ro.add, ro.duplicate, ro.remove, ro.menu]).toEqual([undefined, undefined, undefined, undefined])
		const guest = setup({ canEdit: false }).tabs
		expect([guest.add, guest.remove]).toEqual([undefined, undefined])
		expect(guest.menu).toBeDefined()
	})
})

describe('Copy link to view from a block’s tabs', () => {
	it('is offered when the database can copy a view, on a page that can’t change too, and copies the tab’s view', () => {
		for (const o of [{}, { readOnly: true }, { canEdit: false }]) {
			const { tabs, views, db } = setup(o)
			expect(tabs.copyLink).toBeUndefined()
			const copied: string[] = []
			;(db as { copyLink?: (v: ViewConfig) => void }).copyLink = (v) => copied.push(v.id)
			tabs.copyLink!(views[1])
			expect(copied).toEqual([views[1].id])
		}
	})
})

describe('a block’s height', () => {
	it('fits a short table, and stops at the most for a long one or a board', () => {
		expect(blockHeight('table', { rows: ['a', 'b'] })).toBe(Math.max(200, 44 + 34 + 2 * 34 + 40))
		expect(blockHeight('table', { rows: Array.from({ length: 50_000 }, (_, i) => String(i)) })).toBe(BLOCK_MAX)
		expect(blockHeight('board', { rows: [] })).toBe(BLOCK_MAX)
		expect(blockHeight('list', { rows: [], total: 3 } as never)).toBeLessThan(BLOCK_MAX)
	})
})
