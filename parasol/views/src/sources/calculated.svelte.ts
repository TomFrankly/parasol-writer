/**
 * A source for a table of purely calculated values (design rule 79): every value is worked out
 * from other data (a game's numbers from its shots, totals, a summary), so nothing in it is typed,
 * added, moved, deleted or opened. It is a MemorySource with every ability off and its fields
 * read-only; the view keeps everything that reads (filter, sort, group, hide, resize, copy,
 * summaries). The host recalculates and hands it new rows with `load` whenever what they come from
 * changes:
 *
 *   const source = new CalculatedSource(FIELDS)
 *   $effect(() => {
 *     const rows = calculate(inputs)
 *     untrack(() => source.load(rows))
 *   })
 *
 * Give each field `computed` (what it's worked out from): the header marks it calculated and its
 * tooltip says how.
 */
import type { Field } from '../core/model'
import type { FieldKinds } from '../core/kinds'
import { MemorySource, type MemoryRow } from './memory.svelte'

const readOnly = (fields: Field[]) => fields.map((f) => (f.readOnly ? f : { ...f, readOnly: true }))

export class CalculatedSource extends MemorySource {
	constructor(fields: Field[], rows: MemoryRow[] = [], options: { kinds?: FieldKinds } = {}) {
		super(readOnly(fields), rows, options)
		this.can = { edit: false, moveRows: false, editFields: false, undo: false, open: false }
		// What only a typed table has: new rows and fields, moves, deletes, pages, formulas.
		for (const k of ['addRow', 'removeRows', 'moveRows', 'reorder', 'addField', 'updateField', 'removeField', 'moveField', 'duplicateField', 'setFormula', 'body', 'previewBody', 'setBody', 'transact', 'followUp', 'undo', 'redo', 'stamps', 'trashed', 'restoreRows', 'purgeRows', 'putImage'] as const) {
			Object.defineProperty(this, k, { value: undefined, configurable: true, writable: true })
		}
	}

	override load(rows: MemoryRow[], fields?: Field[]) {
		super.load(rows, fields && readOnly(fields))
	}
}
