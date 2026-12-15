<!-- A column's summary under the table: pick a calculation from its menu; empty until one is picked. -->
<script lang="ts">
	import * as DropdownMenu from '@parasolui/ui/dropdown-menu'
	import { Button } from '@parasolui/ui/button'
	import type { Field } from '../core/model'
	import { summariesFor, SUMMARIES } from '../core/summary'
	import type { ViewModel } from '../view-model.svelte'

	let { vm, field }: { vm: ViewModel; field: Field } = $props()
	const kind = $derived(vm.view.summaries[field.id])
	const label = $derived(SUMMARIES.find((s) => s.id === kind)?.label)
	// Every row the view holds (a closed parent's sub-items count too), or a source's own answer over every row its query matches.
	const value = $derived(kind ? vm.summaryOf(field, kind) : '')

	function set(id: string | null) {
		const next = { ...vm.view.summaries }
		if (id) next[field.id] = id
		else delete next[field.id]
		vm.view.summaries = next
	}
</script>

<!-- The cell shows Calculate while pointed at; only the button (the word, or the calculation) fills on hover. -->
<div class="dv-sumcell">
<DropdownMenu.Root>
	<DropdownMenu.Trigger>
		{#snippet child({ props })}
			<Button {...props} variant="ghost" size="sm" class={['dv-sum min-w-0 gap-1.5 px-1.5 font-normal text-muted-foreground', kind ? 'set' : 'dv-sum-empty']} data-testid="summary-{field.id}">
				{#if kind}<span class="dv-sum-label">{label}</span><span class="dv-sum-value font-medium">{value}</span>{:else}<span class="dv-sum-add">Calculate</span>{/if}
			</Button>
		{/snippet}
	</DropdownMenu.Trigger>
	<DropdownMenu.Content align="start" class="min-w-48">
		<DropdownMenu.RadioGroup value={kind ?? ''} onValueChange={(v) => set(v || null)}>
			<DropdownMenu.RadioItem value="">None</DropdownMenu.RadioItem>
			{#each summariesFor(field, vm.kinds) as s (s.id)}
				<DropdownMenu.RadioItem value={s.id}>{s.label}</DropdownMenu.RadioItem>
			{/each}
		</DropdownMenu.RadioGroup>
	</DropdownMenu.Content>
</DropdownMenu.Root>
</div>

<style>
	.dv-sumcell {
		display: flex;
		align-items: center;
		justify-content: flex-end;
		height: 100%;
		padding-inline: var(--parasol-space-1);
	}
	/* An empty calculation is hidden until its cell is pointed at, or its button has the focus or its menu open. */
	.dv-sumcell :global(.dv-sum-empty:not(:focus-visible, [data-state='open'])) {
		opacity: 0;
	}
	.dv-sumcell:hover :global(.dv-sum-empty),
	.dv-sumcell:focus-within :global(.dv-sum-empty) {
		opacity: 1;
	}
	.dv-sum-value {
		color: var(--foreground);
		font-variant-numeric: tabular-nums;
	}
</style>
