/**
 * What's under the pointer in the table: the value, or the row. The drag itself (a press that
 * becomes a drag, edge scrolling, the ghost and drop line) is the kit's: `@parasolui/ui/drag`.
 */

/** The value under a point: its row and field. */
export function cellAt(x: number, y: number): { row: string; field: string } | null {
	const el = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-cell]')
	return el ? { row: el.dataset.row!, field: el.dataset.field! } : null
}

/** The row under a point (a value or its gutter), by its id; clamped to the first or last row above or below the body. */
export function rowAt(x: number, y: number, root: HTMLElement): string | null {
	const el = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-row-id]')
	if (el) return el.dataset.rowId!
	const rows = [...root.querySelectorAll<HTMLElement>('[data-row-id]')]
	if (!rows.length) return null
	const first = rows[0].getBoundingClientRect()
	if (y < first.top) return rows[0].dataset.rowId!
	const last = rows[rows.length - 1].getBoundingClientRect()
	if (y > last.bottom) return rows[rows.length - 1].dataset.rowId!
	return null
}
