<!-- Under any view, only while there's something to say: a range of values selected (the sum of its numbers, as in Sheets, else how many; and how many are typed over a formula)
     and the last change with Undo. No row count and no divider: a count belongs in a column calculation under the table.
     Its height is the pane bottom bar's (--parasol-pane-foot-h, rule 90), which any footer beside it uses too (PaneFoot), so bottom bars line up across panes. -->
<script lang="ts">
	import { ParasolIcon } from '@parasolui/ui/icon'
	import { Button } from '@parasolui/ui/button'
	import { fieldById, isOverride, type CellRef } from './core/model'
		import { unitAt, unitSpaced } from './core/units'
	import type { ViewModel } from './view-model.svelte'

	let { vm }: { vm: ViewModel } = $props()

	const picked = $derived.by(() => {
		if (vm.sel.size > 1) {
			const typed = vm.sel.cells.filter((c) => isOverride(vm.cell(c.row, c.field))).length
			return rangeSum(vm.sel.cells) + (typed ? ` · ${typed} typed over a formula` : '')
		}
		// Selected rows say nothing here: the table's bulk bar counts them, and selected cards and items
		// show it themselves. A line that came and went with them shrank the layout under them.
		return ''
	})

	/**
	 * What a range of values says, as Sheets does: the sum of its numbers ("Sum: 1,250"), in the
	 * column's format when they're all in one column; with no numbers, how many values.
	 */
	function rangeSum(cells: CellRef[]): string {
		let sum = 0
		const from = new Set<string>()
		for (const c of cells) {
			const f = fieldById(vm.source, c.field)
			const v = vm.cell(c.row, c.field).value
			if (!f || !vm.typeOf(f).numeric || typeof v !== 'number' || !Number.isFinite(v)) continue
			sum += v
			from.add(f.id)
		}
		if (!from.size) return `${cells.length} values`
		const one = from.size === 1 ? fieldById(vm.source, [...from][0]) : null
		if (!one) return `Sum: ${sum.toLocaleString(undefined, { maximumFractionDigits: 2 })}`
		// With the column's unit where the cells put it ($ before, kg after).
		const n = vm.format(sum, one)
		const gap = unitSpaced(one) ? '\u00a0' : ''
		return `Sum: ${!one.unit ? n : unitAt(one) === 'before' ? one.unit + gap + n : n + gap + one.unit}`
	}
</script>

{#if picked || vm.note}
<div class="dv-status" data-testid="status">
	<span class="dv-picked" data-testid="status-selection">{picked}</span>
	{#if vm.note}
		<span class="dv-note" data-testid="status-note">{vm.note}</span>
		{#if vm.noteOffers === 'redo' ? vm.canRedo : vm.canUndo}<Button variant="ghost" size="xs" class="gap-1 px-1.5 font-normal text-primary hover:text-primary" onclick={() => (vm.noteOffers === 'redo' ? vm.redo() : vm.undo())} data-testid="status-undo"><ParasolIcon name={vm.noteOffers === 'redo' ? 'lucide:redo-2' : 'lucide:undo-2'} class="size-3.5" />{vm.noteOffers === 'redo' ? 'Redo' : 'Undo'}</Button>{/if}
	{/if}
</div>
{/if}

<style>
	.dv-status {
		display: flex;
		align-items: center;
		gap: var(--parasol-space-3);
		flex: none;
		box-sizing: border-box;
		height: var(--parasol-pane-foot-h, var(--parasol-bar-h-status));
		padding: 0 var(--parasol-space-3);
		color: var(--muted-foreground);
		font-size: var(--parasol-type-caption);
		white-space: nowrap;
		overflow: hidden;
	}
	.dv-picked {
		color: var(--foreground);
	}
	.dv-note {
		overflow: hidden;
		text-overflow: ellipsis;
	}
</style>
