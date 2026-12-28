/**
 * The Block Tree's databases, as the kit's database blocks see them (`databaseBlocks(host)`): which
 * there are, one's rows and saved views, a new inline one, and where a row's page opens.
 */
import type { DatabaseBlockHost } from '@parasolui/views/embed'
import { openIn } from '@parasolui/views/core'
import { blockTree } from './block-tree.svelte'
import { TRASH_WORDS } from '../menus/rows'
import { toaster } from '../../toaster'
import { dbFormulaEditor } from '../../panes/blocks/DbFormulaSnippet.svelte'

/** A node's icon where it's a plain string (an icon's name, an emoji): what the block's title draws. */
const str = (icon: unknown) => (typeof icon === 'string' ? icon : null)
const live = (id: string) => blockTree.isDatabase(id) && !blockTree.tree.isTrashed(id)

export const databaseHost: DatabaseBlockHost = {
	databases: () =>
		blockTree.tree
			.all()
			.filter((n) => live(n.id))
			.map((n) => ({ id: n.id, name: n.title || 'Untitled', icon: str(n.icon) })),
	database(id) {
		if (blockTree.status !== 'ready') return null
		const node = blockTree.get(id)
		if (!node || !live(id)) return 'no-access'
		const db = blockTree.dbs.get(id)
		const made = (make: () => void) => (make(), db.views.current)
		return {
			name: node.title || 'Untitled',
			icon: str(node.icon),
			source: db.loaded ? db.source : null,
			views: db.views.all,
			makeView: (kind) => made(() => db.views.add?.(kind)),
			duplicateView: (view) => made(() => db.views.duplicate?.(view)),
			duplicateViewAs: (view, kind) => made(() => db.views.duplicateAs?.(view, kind)),
			deleteView: (view) => {
				const v = db.views.all.find((x) => x.id === view)
				if (v) db.views.remove?.(v)
			},
			canEdit: true,
			formulaEditor: dbFormulaEditor,
			deleteWords: TRASH_WORDS,
		}
	},
	// A database made from a page's `/` menu is an inline one of that page.
	createDatabase: async (name, kind) => blockTree.newDatabase(blockTree.active, { title: name, inline: true, kind }),
	// A view set to open pages as full pages goes to the row's page in the tab (Back returns here); else the tab's peek.
	openRow: (database, view, row) => (openIn(view) === 'page' ? blockTree.goRow(database, row) : blockTree.openRow(database, row)),
	toaster,
	canCreate: () => true,
	linked: (database) => !blockTree.get(database)?.inline,
	openDatabase: (database, e) => blockTree.go(database, { newTab: !!e && (e.metaKey || e.ctrlKey || e.button === 1), background: e?.button === 1 }),
}
