/**
 * Clicks on a database row that open its page somewhere other than the view would: ⌘-click (Ctrl
 * on Windows) in a new tab, a middle click in a new tab behind this one, ⌥-click in a peek. One
 * listener for every database view: the pinned view, a database's own page and the database blocks
 * in a page. In a table only the row's name opens it this way (⌘-click elsewhere selects cells).
 */
import { blockTree } from './block-tree.svelte'

/** The database a view's element belongs to: marked by the app's own panes, or the page block's node. */
function dbAt(el: Element): string | null {
	const own = el.closest<HTMLElement>('[data-pw-db]')?.dataset.pwDb
	if (own) return own
	const block = el.closest('[data-database-block]') as (Element & { pmViewDesc?: { node?: { attrs?: { database?: string } } } }) | null
	return block?.pmViewDesc?.node?.attrs?.database || null
}
function rowAt(el: Element): string | null {
	if (el.closest('input, textarea, [data-testid="relation-picker"]')) return null
	const cell = el.closest<HTMLElement>('[data-cell][data-row]')
	if (cell) return cell.classList.contains('primary') ? (cell.dataset.row ?? null) : null
	if (el.closest('.dv-row[data-row-id]') && !el.closest('.dv-open')) return null
	return el.closest<HTMLElement>('[data-row-id]')?.dataset.rowId ?? null
}
function target(e: MouseEvent) {
	if (!(e.target instanceof Element)) return null
	const row = rowAt(e.target)
	const db = row && dbAt(e.target)
	return row && db ? { db, row } : null
}

/** Listens on the window; returns what stops it. */
export function rowClicks(): () => void {
	const how = (e: MouseEvent) => (e.button === 1 ? 'behind' : e.button !== 0 || e.shiftKey ? null : e.metaKey || e.ctrlKey ? 'tab' : e.altKey ? 'peek' : null)
	const click = (e: MouseEvent) => {
		const as = how(e)
		const at = as && target(e)
		if (!as || !at) return
		e.preventDefault()
		e.stopPropagation()
		if (as === 'peek') blockTree.openRow(at.db, at.row)
		else blockTree.goRow(at.db, at.row, { newTab: true, background: as === 'behind' })
	}
	// The press that starts such a click isn't the view's (it would select the row, or start a drag).
	const down = (e: MouseEvent) => {
		if (how(e) && target(e)) e.stopPropagation()
	}
	window.addEventListener('click', click, true)
	window.addEventListener('auxclick', click, true)
	window.addEventListener('pointerdown', down, true)
	return () => {
		window.removeEventListener('click', click, true)
		window.removeEventListener('auxclick', click, true)
		window.removeEventListener('pointerdown', down, true)
	}
}
