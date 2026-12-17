/**
 * Where a table's columns sit: each shown field's width, and for the frozen ones how far from the
 * left they stick, after the row gutter.
 */
import type { Field } from '../core/model'
import { canWrap, widthOf, type ViewConfig } from '../core/view'
import { BREAKPOINTS } from '@parasolui/tokens/viewport'

export const GUTTER = 56
/** The gutter with nothing in it (no row numbers, no checkboxes: a read-only table's): a margin before the first column. */
export const BARE_GUTTER = 8
export const ADD_COLUMN = 44

export type Column = { field: Field; width: number; left: number; frozen: boolean; lastFrozen: boolean }

/**
 * With `room` (the width there is to fill: the table's pane), the title column grows to take up
 * what would be left blank (design rule 78), unless it was sized by hand. Every other column keeps
 * its width, so a property added later starts at its type's width (about 200px, as in Notion)
 * rather than taking a share of the blank, and no last column stretches to the pane's edge. With
 * no title column to grow, the blank stays blank: the add column's track runs on to the edge
 * (`template`), so the header and the row rules still do.
 */
function widths(view: ViewConfig, fields: Field[], room: number, gutter: number): number[] {
	const base = onPhone(
		fields.map((f) => widthOf(view, f)),
		Math.min(view.frozen, fields.length),
		room,
		gutter,
	)
	const spare = Math.floor(room - (gutter + base.reduce((a, w) => a + w, 0) + ADD_COLUMN))
	const title = fields.findIndex((f) => f.primary && canWrap(f) && view.fields.find((p) => p.id === f.id)?.width === undefined)
	if (spare <= 0 || title < 0) return base
	return base.map((w, i) => (i === title ? w + spare : w))
}

/** On a phone, the share of the width the frozen columns (the title) may take. */
export const PHONE_FROZEN = 0.45
/**
 * The narrowest table this reads as a phone's: a docs column on a 375px phone is 271px, a table
 * in it a little less. A sliver keeps its widths.
 */
export const PHONE_MIN = 200

/**
 * Narrower than the phone breakpoint, the frozen columns shrink (in proportion, to no less than a
 * few words) to PHONE_FROZEN of the width, so the columns after them show beside them rather than
 * a sliver: a 260px title column and the gutter would fill a 375px phone on their own.
 */
function onPhone(base: number[], frozen: number, room: number, gutter: number): number[] {
	if (room < PHONE_MIN || room >= BREAKPOINTS.phone || !frozen) return base
	const cap = Math.max(96, Math.floor((room - gutter) * PHONE_FROZEN))
	const total = base.slice(0, frozen).reduce((a, w) => a + w, 0)
	if (total <= cap) return base
	return base.map((w, i) => (i < frozen ? Math.max(64, Math.floor((w * cap) / total)) : w))
}

/** The narrowest title column whose Open button shows its label; narrower, the icon alone. */
export const OPEN_FULL_MIN = 160

/** `gutter`: the row gutter's width, GUTTER unless it's bare (BARE_GUTTER). */
export function columns(view: ViewConfig, fields: Field[], room = 0, gutter = GUTTER): Column[] {
	let x = gutter
	const frozen = Math.min(view.frozen, fields.length)
	const ws = widths(view, fields, room, gutter)
	return fields.map((field, i) => {
		const width = ws[i]
		const c = { field, width, left: x, frozen: i < frozen, lastFrozen: i === frozen - 1 }
		x += width
		return c
	})
}

export const tableWidth = (cols: Column[], gutter = GUTTER) => gutter + cols.reduce((a, c) => a + c.width, 0) + ADD_COLUMN

/**
 * The grid's column template: the gutter, each field, the add button. The add button's track takes
 * whatever is left when the table is narrower than its pane (every column sized by hand), so the
 * header and the row lines still run to the pane's edge (rule 78).
 */
export const template = (cols: Column[], gutter = GUTTER) => `${gutter}px ${cols.map((c) => `${c.width}px`).join(' ')} minmax(${ADD_COLUMN}px, 1fr)`
