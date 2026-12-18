/**
 * Links between pages, for the whole workspace: `@` and `[[` in any page's text (a Block Tree
 * page, a note, a row of any database) find pages, notes and rows by title and put a chip there.
 * A chip holds its target's id (`page:<page id>`, or `page:<database id>/<row id>` for a row), so
 * it shows the title the target has now, and a click opens it: a page or a row in the tab (⌘-click
 * in a new one, ⌥-click in a peek), a folder or a database of a Notes workspace in the list pane.
 */
import { redrawMentions, setMentionSource, type MentionHit } from '@parasolui/editor'
import { hasRow } from '@parasolui/views/core'
import type { OpenRequest } from '@parasolui/tree'
import { rowKey, rowOf, type blockTree as BlockTreeStore } from './block-tree.svelte'

export const LINK = 'page:'
/** How many rows the menu lists for one query. */
const ROWS = 20

const lucide = (icon: unknown, or: string) => (typeof icon === 'string' && icon.startsWith('lucide:') ? icon : or)

/** Sets the editors' mention source to the workspace's pages and rows. */
export function linkPages(tree: typeof BlockTreeStore, altClick: () => boolean) {
	const nodeIcon = (id: string) => {
		const n = tree.get(id)
		return lucide(n?.icon, n?.kind === 'database' ? (n.folder ? 'lucide:folder' : 'lucide:database') : 'lucide:file-text')
	}
	/** The tree's own: pages, and (to show in a Notes workspace's list pane) folders and databases. */
	const nodes = (q: string): MentionHit[] =>
		tree.tree
			.all()
			.filter((n) => (n.kind === 'page' || (n.kind === 'database' && !n.inline)) && !tree.tree.isTrashed(n.id) && (n.title || 'Untitled').toLowerCase().includes(q))
			.slice(0, 12)
			.map((n) => ({ id: LINK + n.id, label: n.title || 'Untitled', group: n.kind === 'page' ? 'Page' : n.folder ? 'Folder' : 'Database', icon: nodeIcon(n.id), hint: tree.path(n.id).at(-2)?.title }))
	const rows = (q: string): MentionHit[] => {
		const out: MentionHit[] = []
		for (const key of tree.rowKeys()) {
			const title = tree.title(key)
			if (!title.toLowerCase().includes(q)) continue
			const db = tree.get(rowOf(key)!.db)
			out.push({ id: LINK + key, label: title, group: db?.folder ? 'Note' : 'Row', icon: 'lucide:file-text', hint: db?.title || 'Untitled' })
			if (out.length >= ROWS) break
		}
		return out
	}
	setMentionSource({
		search: (query) => {
			const q = query.trim().toLowerCase()
			// Notes first where notes are the workspace's pages; a Block Tree's pages first there.
			return tree.notes ? [...rows(q), ...nodes(q)] : [...nodes(q), ...rows(q)]
		},
		get: (m) => {
			if (!m.startsWith(LINK)) return null
			const id = m.slice(LINK.length)
			const r = rowOf(id)
			if (!r) {
				const n = tree.get(id)
				return n && !tree.tree.isTrashed(id) ? { label: n.title || 'Untitled', icon: nodeIcon(id) } : null
			}
			if (!tree.isDatabase(r.db) || tree.tree.isTrashed(r.db)) return null
			const db = tree.dbs.get(r.db)
			// A database still being read: the chip keeps the name it was made with until it's in.
			if (!db.loaded || !hasRow(db.source, r.row)) return null
			return { label: tree.title(id), icon: 'lucide:file-text' }
		},
		open: (m, how?: OpenRequest) => {
			if (!m.startsWith(LINK)) return
			const id = m.slice(LINK.length)
			const r = rowOf(id)
			if (r && (how?.peek || altClick()) && !tree.notes) tree.openRow(r.db, r.row)
			else if (r) tree.go(rowKey(r.db, r.row), how)
			else tree.service.open!(id, how)
		},
	})
}

let soon = 0
/** A title somewhere changed (or a database was read): the chips are drawn again, once for a burst of changes. */
export function redrawLinks() {
	if (soon || typeof window === 'undefined') return
	soon = window.setTimeout(() => ((soon = 0), redrawMentions()), 60)
}
