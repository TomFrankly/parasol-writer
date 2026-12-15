<!--
  One detail of untyped data (parts/details.ts) drawn as what it is: tags as a wrapping TagList, a
  web address as a LinkValue, a number in tabular figures, and text that wraps, a long one cut to
  four lines with Show all under it. ItemDialog draws a row's untyped data (ViewHost's `rowData`)
  with it, in a DetailFields.

    {#each details(raw) as d (d.key)}<DetailValue detail={d} />{/each}
-->
<script lang="ts">
	import { Button } from '@parasolui/ui/button'
	import { LinkValue, TagList } from '@parasolui/ui/value'
	import type { Detail } from './details'

	let { detail }: {
		/** The detail to draw: its key, kind and value (parts/details.ts). */
		detail: Detail
	} = $props()

	let all = $state(false)
</script>

{#if detail.kind === 'tags'}
	<TagList items={detail.tags} wrap />
{:else if detail.kind === 'link'}
	<LinkValue href={detail.href} wrap />
{:else}
	<div class="dv-detail-text" class:num={detail.num}>
		<span class:clamp={detail.long && !all} data-testid="detail-text">{detail.text}</span>
		{#if detail.long}
			<Button variant="ghost" size="xs" class="dv-detail-more" onclick={() => (all = !all)} aria-expanded={all} data-testid="detail-more">{all ? 'Show less' : 'Show all'}</Button>
		{/if}
	</div>
{/if}

<style>
	.dv-detail-text {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		min-width: 0;
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}
	.dv-detail-text.num {
		font-variant-numeric: tabular-nums;
	}
	.clamp {
		display: -webkit-box;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 4;
		line-clamp: 4;
		overflow: hidden;
	}
	.dv-detail-text :global(.dv-detail-more) {
		margin-inline-start: calc(-1 * var(--parasol-space-2));
		color: var(--muted-foreground);
	}
</style>
