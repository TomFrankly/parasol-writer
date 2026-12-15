/**
 * The views' drag ghost: the kit's (`@parasolui/ui/drag`), with the marks the views find their parts by
 * taken off the copy, so a lookup for a row or a cell never lands on the ghost.
 */
import { liftGhost as lift, type Ghost, type GhostOptions } from '@parasolui/ui/drag'

const MARKS = ['data-row-id', 'data-cell', 'data-col-head', 'data-field-row', 'data-hidden-row']

/** A ghost of `els` (a row, a column's cells, a card) that follows the pointer until `drop()`. */
export function liftGhost(els: HTMLElement[], start: PointerEvent, opts: Omit<GhostOptions, 'strip'> = {}): Ghost {
	return lift(els, start, { ...opts, strip: MARKS })
}
