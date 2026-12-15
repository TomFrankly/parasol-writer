/**
 * Lets an app supply the editor for ref fields (a relation picker): the table's cell editor and a
 * page's property rows draw it in place of typing a name. Without one, a ref is edited as text
 * (a name or an id, matched through the resolver; ../core/refs).
 *
 * The editor gets what CellEditor gets and hands back text the ref type parses: ids, comma-separated
 * when the field holds several, or '' for none. An editor for another kind of field is the kind's
 * own (`FieldKind.editor`, ./field-kinds), which a ref field's kind can set too and which wins.
 */
import type { Component } from 'svelte'
import type { FieldEditorMove, FieldEditorProps } from './field-kinds'

/** The ref editor's props: any field editor's (./field-kinds). */
export type RefEditorProps = FieldEditorProps
export type RefEditorMove = FieldEditorMove

let editor: Component<RefEditorProps> | null = null

/** Sets the app's ref editor (one per app); null goes back to typing. */
export const setRefEditor = (c: Component<RefEditorProps> | null): void => void (editor = c)
export const refEditor = (): Component<RefEditorProps> | null => editor
