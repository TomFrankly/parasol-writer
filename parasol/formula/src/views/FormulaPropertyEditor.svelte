<!--
  @component
  The formula editor for a property of a data source: the database's other properties are its
  references (with a row's values for the preview), and Done saves with `source.setFormula`. Give
  it to ViewHost as its `formulaEditor`:

    <ViewHost {source} {view}>
      {#snippet formulaEditor({ field, close })}<FormulaPropertyEditor {source} {field} {close} />{/snippet}
    </ViewHost>

  (or `formulaEditor={formulaPropertyEditor(source)}`). Escape and a click outside keep what was
  written, like Done; Discard leaves the formula as it was.
-->
<script lang="ts">
	import * as Dialog from '@parasolui/ui/dialog'
	import type { DataSource, Field } from '@parasolui/views/core'
	import FormulaEditor from '../editor/FormulaEditor.svelte'
	import type { FormulaVariableOption } from '../editor/types'
	import type { FormulaDocument, FormulaValue, FormulaRegistry } from '../types'
	import { formatFormulaValue, EMPTY } from '../values'
	import { builtinFormulaRegistry } from '../registry'
	import { formulaValueOfCell } from './runner'

	let {
		source,
		field,
		close,
		row,
		registry = builtinFormulaRegistry,
	}: {
		/** The data source the property is on: its other properties are the references, and Done saves with `source.setFormula`. */
		source: DataSource
		/** The formula property being edited. */
		field: Field
		/** Called once the dialog closes, saved or discarded. */
		close: () => void
		/** The row the preview and the reference list's values come from. Left out, the first row. */
		row?: string
		/** The functions the formula can call. Default: the built-in ones. */
		registry?: FormulaRegistry
	} = $props()

	const sample = $derived(row ?? source.rows[0])
	const others = $derived(source.fields.filter((f) => f.id !== field.id))
	const read = (f: Field): FormulaValue => (sample ? formulaValueOfCell(source.cell(sample, f.id).value, f) : EMPTY)
	const variables = $derived<FormulaVariableOption[]>(
		others.map((f) => ({ key: f.id, name: f.name, value: formatFormulaValue(read(f)), section: 'Properties', ref: { id: f.id, name: f.name } })),
	)
	/** The stored formula as the editor's document: its refs named after the properties they read. */
	const start = $derived.by((): FormulaDocument => {
		const text = field.formula ?? ''
		const refs: FormulaDocument['refs'] = {}
		for (const m of text.matchAll(/\{\{ref:([^}]+)\}\}/g)) {
			const f = source.fields.find((x) => x.id === m[1])
			refs[m[1]] = { id: m[1], name: f?.name ?? 'Missing property' }
		}
		return { version: 1, source: text, refs }
	})

	let draft: FormulaDocument | null = null
	let open = $state(true)

	function save(doc: FormulaDocument) {
		draft = null
		const text = doc.source.trim()
		if (text !== (field.formula ?? '').trim()) source.setFormula?.(field.id, text || undefined)
		finish()
	}
	function finish() {
		open = false
		close()
	}
</script>

<Dialog.Root
	bind:open
	onOpenChange={(o) => {
		if (o) return
		if (draft) save(draft)
		else finish()
	}}>
	<Dialog.Content look="surface" size="lg" showCloseButton={false} class="parasol-formula-dialog" data-testid="formula-editor">
		<Dialog.Title class="sr-only">Formula: {field.name}</Dialog.Title>
		<FormulaEditor
			value={start}
			{variables}
			{registry}
			host="property"
			resolveVariable={(ref) => {
				const f = source.fields.find((x) => x.id === ref.id)
				return f ? read(f) : EMPTY
			}}
			docsPane
			onDraft={(d) => (draft = d)}
			onCommit={save}
			onDiscard={() => {
				draft = null
				finish()
			}} />
	</Dialog.Content>
</Dialog.Root>

<style>
	:global(.parasol-formula-dialog) {
		display: flex;
		flex-direction: column;
		height: min(720px, calc(100vh - 4rem));
		width: min(1040px, calc(100vw - 2rem));
		max-width: none;
		padding: var(--parasol-space-3) var(--parasol-space-2) 0;
		overflow: hidden;
	}
</style>
