<!--
  The editor for setting one property in several rows at once (vm.setting): Edit property in a
  row's menu, a bulk bar button. It is the field's own editor (a choice list, a ref picker, a date,
  a text field; Checked / Not checked for a checkbox; its kind's editor, when the kind brings one)
  in a popover hanging where it was asked for,
  and what's picked goes into every row as one undo step. Every layout draws one, so it works
  wherever the view is placed, with or without a toolbar or a right-click menu.
-->
<script lang="ts">
	import * as Popover from '@parasolui/ui/popover'
	import { ParasolIcon } from '@parasolui/ui/icon'
	import { Button } from '@parasolui/ui/button'
	import type { Value } from '../core/model'
	import { editText } from '../core/types'
	import type { ViewModel } from '../view-model.svelte'
	import CellEditor from './CellEditor.svelte'
	import { refEditor } from './ref-editor'
	import { fixedAt } from './fixed-place'

	let { vm }: { vm: ViewModel } = $props()

	const s = $derived(vm.setting)
	const f = $derived(s ? vm.field(s.field) : undefined)
	const rows = $derived(s ? s.rows.filter((r) => vm.source.rows.includes(r)) : [])
	const anchor = $derived(s ? { getBoundingClientRect: () => s.at } : null)
	const where = $derived(rows.length === 1 ? `this ${vm.words.row}` : `${rows.length} ${vm.words.rows}`)
	/** An app's editor (a field kind's, or its ref picker; ./field-kinds, ./ref-editor) brings its own surface; it only needs a place to hang from. */
	const ownPopover = $derived(!!f && (!!vm.kind(f)?.editor || (f.type === 'ref' && !!refEditor())))
	/**
	 * The kit's pickers (dates, choices) are a surface of their own too, placed by floatOver: in a
	 * popover they'd sit over a second box that peeks out around them, so they hang alone, under
	 * what they were asked from.
	 */
	const ownSurface = $derived(!!f && !ownPopover && !vm.kind(f)?.editor && (f.type === 'date' || f.type === 'choice' || f.type === 'multi'))
	const under = $derived(s ? { left: s.at.left, top: s.at.bottom + 4, width: s.at.width } : null)

	/** What the editor starts from: the value when every row has the same one, else nothing. */
	const start = $derived.by((): Value => {
		if (!f || !rows.length) return null
		const key = (v: Value) => JSON.stringify(v ?? null)
		const first = vm.cell(rows[0], f.id).value
		return rows.every((r) => key(vm.cell(r, f.id).value) === key(first)) ? first : null
	})

	function close() {
		vm.setting = null
		vm.refocus()
	}
	function set(text: string, move: unknown = 'pick') {
		// Read before closing: the field, rows and starting value all come from vm.setting.
		const field = f
		const targets = rows
		const was = start
		close()
		if (!field || !targets.length) return
		// A field left as it opened writes nothing, however it was left: rows that differ open it empty, and keep their values.
		if (move !== 'pick' && text === editText(was, field, vm.kinds)) return
		vm.setAll(
			targets.map((row) => ({ row, field: field.id })),
			text,
		)
	}
</script>

{#if s && f && rows.length && ownPopover}
	{#key s}
		<div class="dv-bulk-hang" {@attach fixedAt(() => s!.at)} data-testid="bulk-editor">
			<CellEditor field={f} value={start} count={rows.length} kinds={vm.kinds} {rows} create={vm.canAddOption(f)} oncommit={(t, m) => set(t, m)} oncancel={close} />
		</div>
	{/key}
{:else if s && f && rows.length && ownSurface}
	{#key s}
		<div class="dv-bulk-hang" {@attach fixedAt(() => under!)} data-testid="bulk-editor">
			<CellEditor field={f} value={start} count={rows.length} kinds={vm.kinds} {rows} create={vm.canAddOption(f)} onoptions={vm.canEditOptions(f) ? () => (close(), vm.editOptions(f.id)) : undefined} oncommit={(t, m) => set(t, m)} oncancel={close} />
		</div>
	{/key}
{:else if s && f && rows.length}
	{#key s}
		<Popover.Root open onOpenChange={(o) => !o && close()}>
			<Popover.Content customAnchor={anchor} align="start" class="w-auto min-w-64 p-1.5" data-testid="bulk-editor" aria-label="Set {f.name}">
				{#if f.type === 'checkbox'}
					<div class="flex flex-col">
						<Button variant="ghost" size="sm" class="justify-start gap-2 font-normal" onclick={() => set('yes')} data-testid="bulk-check"><ParasolIcon name="lucide:square-check" class="size-4" />Checked</Button>
						<Button variant="ghost" size="sm" class="justify-start gap-2 font-normal" onclick={() => set('no')} data-testid="bulk-uncheck"><ParasolIcon name="lucide:square" class="size-4" />Not checked</Button>
					</div>
				{:else}
					<div class="dv-bulk-edit">
						<CellEditor field={f} value={start} count={rows.length} kinds={vm.kinds} {rows} align={vm.typeOf(f).align === 'end' ? 'end' : 'start'} onoptions={vm.canEditOptions(f) ? () => (close(), vm.editOptions(f.id)) : undefined} oncommit={(t, m) => set(t, m)} oncancel={close} />
					</div>
				{/if}
				{#if !s.quiet}<p class="dv-bulk-note">Sets {f.name} in {where}</p>{/if}
			</Popover.Content>
		</Popover.Root>
	{/key}
{/if}

<style>
	/* The cell editor sits over a value in the table; here it is the popover's own field. */
	.dv-bulk-edit {
		position: relative;
		min-height: var(--parasol-control-h, 2rem);
	}
	.dv-bulk-edit :global(.dv-edit) {
		position: relative;
		min-height: var(--parasol-control-h, 2rem);
		border: 1px solid var(--input, var(--border));
		border-radius: var(--parasol-radius-6);
	}
	/* In the popover it's a plain field again (rule 8), not the table's lifted card. */
	.dv-bulk-edit :global(.dv-edit:is(:focus, :focus-visible)) {
		border-color: var(--input-focus);
		outline: 0;
		box-shadow: 0 0 0 var(--parasol-focus-ring-field-width) var(--parasol-focus-field-ring);
	}
	/* Where an app's ref picker hangs its own popover: the button or menu item it was asked from. */
	.dv-bulk-hang {
		position: fixed;
		z-index: var(--parasol-z-menu, 70);
		pointer-events: none;
	}
	.dv-bulk-hang > :global(*) {
		pointer-events: auto;
	}
	.dv-bulk-note {
		margin: var(--parasol-space-1) var(--parasol-space-1) 0;
		color: var(--muted-foreground);
		font-size: var(--parasol-type-caption);
	}
</style>
