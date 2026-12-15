/** Where a database view block sits and how tall it is (no Svelte). */
import type { DataSource } from '../core/model'
import type { ViewKind } from '../core/view'

/** The nearest ancestor that scrolls (what "near the screen" is measured against), or null for the window. */
export function scrollParent(el: HTMLElement): HTMLElement | null {
	for (let p = el.parentElement; p; p = p.parentElement) {
		const { overflowY } = getComputedStyle(p)
		if ((overflowY === 'auto' || overflowY === 'scroll') && p.scrollHeight >= p.clientHeight) return p
	}
	return null
}

/** The most a block takes of the page: past it, the view scrolls. */
export const BLOCK_MAX = 460
const BAR = 44
const HEAD = 34
const ROW = 34
const FOOT = 40

/**
 * A block's height: a table or list as tall as its rows (a few rows, a short block), up to
 * BLOCK_MAX; a board, gallery or calendar BLOCK_MAX.
 */
export function blockHeight(kind: ViewKind | undefined, source: Pick<DataSource, 'rows'> | null): number {
	if (kind !== 'table' && kind !== 'list') return BLOCK_MAX
	const s = source as (Pick<DataSource, 'rows'> & { total?: number | null }) | null
	const count = s ? (typeof s.total === 'number' ? s.total : s.rows.length) : 8
	const rows = BAR + (kind === 'table' ? HEAD : 0) + Math.max(1, count) * ROW + FOOT
	return Math.max(200, Math.min(BLOCK_MAX, rows))
}
