<!--
  A formula's or a rollup's value, wherever a view draws it (a table cell, a card, a row's page): a
  click opens its editor, since the value itself can't be typed over.
-->
<script lang="ts">
	import type { FieldCellProps } from '@parasolui/views'
	import { formulaAsk, rollupOf } from '../../lib/blocks/db-source.svelte'

	let { field, grid = false, builtin }: FieldCellProps = $props()
</script>

<!-- button-ok: the value itself is the control (no chrome), as the kit's own value buttons on a row's page -->
<button type="button" class="pw-fx parasol-focus-inset" data-cell-press tabindex={grid ? -1 : undefined} aria-label="{field.name}: edit the {rollupOf(field) ? 'rollup' : 'formula'}" onclick={(e) => (e.stopPropagation(), (formulaAsk.field = field))} data-testid="formula-value">{@render builtin()}</button>

<style>
	.pw-fx {
		display: flex;
		align-items: center;
		justify-content: inherit;
		width: 100%;
		min-width: 0;
		min-height: 1lh;
		padding: 0;
		border: 0;
		background: none;
		color: inherit;
		font: inherit;
		text-align: inherit;
		cursor: pointer;
	}
</style>
