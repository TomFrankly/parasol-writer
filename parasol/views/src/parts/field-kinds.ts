/**
 * Field kinds in the views: what a kind adds to the core's (core/kinds) for drawing and editing.
 * The app makes its registry with `fieldKinds` and hands it to its source:
 *
 *   import { fieldKinds, MemorySource } from '@parasolui/views'
 *   const kinds = fieldKinds([
 *     { id: 'rating', type: 'number', label: 'Rating', icon: 'lucide:star', addable: true, cell: Stars, editor: StarPicker },
 *     { id: 'run', type: 'text', label: 'Button', icon: 'lucide:play', live: true, cell: RunButton, field: { readOnly: true } },
 *   ])
 *   const source = new MemorySource(fields, rows, { kinds })
 *
 * `cell` draws the kind's values read-only wherever a value shows: a table cell, a card, a list
 * row, a row's page. It gets the row's id, and `builtin`, a snippet that draws the value as the
 * stored type would: render it to decline (`{@render builtin()}`), for some values or beside its
 * own drawing. In a table (`grid`) the cell around it takes the keyboard, so a control in it is out
 * of the Tab order (`tabindex={-1}`) and marks itself `data-cell-press`: Enter or Space on the
 * selected value presses it, as a click does.
 *
 * `editor` edits the kind's values wherever a value is edited: a table cell, a row's page, and
 * Edit property for several rows. It floats over the value (it brings its own surface, as Parasol UI's
 * pickers do, so a row never grows), hands back text its kind's `parse` reads, and closes itself:
 * `oncommit(text, move)` to keep, `oncancel()` on Esc. A press outside should keep what's picked
 * (`clickAway` from @parasolui/ui/pointer, with `through` for typed text; design rule 89).
 */
import type { Component, Snippet } from 'svelte'
import type { IconName } from '@parasolui/ui/icon'
import type { Field, Value } from '../core/model'
import { FieldKinds, type FieldKindSpec, type FieldKindsOptions } from '../core/kinds'

/** Where the selection goes after an edit is kept: a neighbour in the table, or nowhere. */
export type FieldEditorMove = 'down' | 'up' | 'right' | 'left' | null

/** What an app's editor for a field gets: a kind's `editor`, and the ref editor (./ref-editor). */
export type FieldEditorProps = {
	field: Field
	value: Value
	/** The key that started the edit, to start a search or the typing with. */
	seed?: string | null
	/** How many values the edit goes into. */
	count?: number
	/** The rows the edit goes into: one from a cell or a row's page, several from a selected range or Edit property. */
	rows?: string[]
	oncommit: (text: string, move: FieldEditorMove) => void
	oncancel: () => void
}

/** What a kind's cell gets. */
export type FieldCellProps = {
	field: Field
	value: Value
	/** The row the value is in. */
	row?: string
	wrap?: boolean
	/** The value is a formula's, shown muted. */
	muted?: boolean
	/** In a table: the cell takes the keyboard, so a control here is `tabindex={-1}` and marks itself `data-cell-press`. */
	grid?: boolean
	/** Draws the value as its stored type does. Render it to decline, or beside the kind's own drawing. */
	builtin: Snippet
}

/** A field kind as the views use it: the core's, with its icon by name, its cell and its editor. */
export type FieldKind = FieldKindSpec & {
	icon?: IconName
	/** Draws the kind's values (see above). Left out: the stored type's drawing, with the kind's `format`. */
	cell?: Component<FieldCellProps>
	/** Edits the kind's values (see above). Left out: the stored type's editor. */
	editor?: Component<FieldEditorProps>
	/**
	 * The cell has a control of its own (a button), so a row's page never wraps it in the button that
	 * edits the value, and draws it even with no value (a button has none).
	 */
	live?: boolean
}

/** The app's field kinds, for its source (`new MemorySource(fields, rows, { kinds })`, or `source.kinds`). */
export const fieldKinds = (kinds: FieldKind[] = [], options: FieldKindsOptions = {}): FieldKinds<FieldKind> => new FieldKinds<FieldKind>(kinds, options)

/** A field's kind with its cell and editor, when the registry knows it. */
export const kindOf = (kinds: FieldKinds | undefined, f: { kind?: string }): FieldKind | undefined => kinds?.of(f) as FieldKind | undefined
