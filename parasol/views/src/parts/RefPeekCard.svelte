<!--
  The hover peek card for a ref value (RefResolver.peek): the thing's name, what kind it is, a few
  of its values and the start of its text. CellValue shows it in a HoverPeek when the pointer
  rests on a ref chip.
-->
<script lang="ts">
	import type { RefPeek } from '../core/refs'

	let { peek, name }: { peek: RefPeek; name: string } = $props()
</script>

<div class="dv-peek" data-testid="ref-peek">
	<div class="dv-peek-head">
		<span class="dv-peek-title">{peek.title ?? name}</span>
		{#if peek.kind}<span class="dv-peek-kind">{peek.kind}</span>{/if}
	</div>
	{#if peek.lines?.length}
		<dl class="dv-peek-lines">
			{#each peek.lines as line, i (i)}
				<dt>{line.name}</dt>
				<dd>{line.value}</dd>
			{/each}
		</dl>
	{/if}
	{#if peek.text}<p class="dv-peek-text">{peek.text}</p>{/if}
</div>

<style>
	.dv-peek {
		display: flex;
		flex-direction: column;
		gap: var(--parasol-space-1-5);
		min-width: 0;
	}
	.dv-peek-head {
		display: flex;
		align-items: baseline;
		gap: var(--parasol-space-2);
		min-width: 0;
	}
	.dv-peek-title {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		font-weight: 600;
		color: var(--foreground-strong);
	}
	.dv-peek-kind {
		flex: none;
		font-size: var(--parasol-type-label);
		color: var(--muted-foreground);
	}
	.dv-peek-lines {
		display: grid;
		grid-template-columns: auto 1fr;
		gap: var(--parasol-space-0-5) var(--parasol-space-3);
		margin: 0;
		font-size: var(--parasol-type-label);
	}
	.dv-peek-lines dt {
		color: var(--muted-foreground);
	}
	.dv-peek-lines dd {
		margin: 0;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.dv-peek-text {
		margin: 0;
		font-size: var(--parasol-type-label);
		color: var(--muted-foreground);
		display: -webkit-box;
		-webkit-line-clamp: 3;
		line-clamp: 3;
		-webkit-box-orient: vertical;
		overflow: hidden;
	}
</style>
