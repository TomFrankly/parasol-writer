<!-- A field kind's cell, for tests: a button that says which row it was pressed in. A rating with no value declines, so the stored type's drawing shows. -->
<script lang="ts" module>
	/** Every press, as `field:row`. */
	export const presses: string[] = []
</script>

<script lang="ts">
	import type { FieldCellProps } from './field-kinds'

	let { field, value, row, grid = false, builtin }: FieldCellProps = $props()
</script>

{#if field.kind === 'rating' && value === null}
	{@render builtin()}
{:else}
	<button type="button" data-testid="kind-cell" data-cell-press data-field-id={field.id} data-row-id={row} data-grid={grid} tabindex={grid ? -1 : undefined} onclick={() => presses.push(`${field.id}:${row}`)}>{field.kind === 'rating' ? `${value} of 5` : field.name}</button>
{/if}
