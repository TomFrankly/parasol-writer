<!--
  A page's folding heading over a group of its properties (ItemPage's Properties and Calculated,
  an app's own page's Properties): the group's name as DetailFields draws a heading, with a chevron
  that turns when it opens and, folded, how many it holds. The chevron is the properties' icons'
  size (14px), so it sits in their column. The host keeps whether it's open (on the view, or per
  browser) and draws the group under it with `controls` as its id.

    <PageFold label="Properties" open={!closed} count={8} controls={id} ontoggle={() => (closed = !closed)} testid="page-properties-toggle" />
    {#if !closed}<div {id}>…</div>{/if}
-->
<script lang="ts">
	import { ParasolIcon } from '@parasolui/ui/icon'

	let {
		label,
		open,
		count,
		controls,
		ontoggle,
		testid,
	}: {
		/** The group's name. */
		label: string
		/** Whether the group under it shows. */
		open: boolean
		/** How many the group holds: shown after the name while it's folded. */
		count?: number
		/** The group's id (aria-controls). */
		controls?: string
		/** Called when the heading is clicked, to open or fold the group. */
		ontoggle: () => void
		/** The heading button's data-testid. */
		testid?: string
	} = $props()
</script>

<button type="button" class="dv-fold" aria-expanded={open} aria-controls={controls} onclick={ontoggle} data-testid={testid}>
	<ParasolIcon name="lucide:chevron-right" class="dv-fold-chevron size-3.5" />{label}{#if !open && count !== undefined}<span class="dv-fold-count">{count}</span>{/if}
</button>

<style>
	.dv-fold {
		display: inline-flex;
		align-self: flex-start;
		align-items: center;
		gap: var(--parasol-space-1-5);
		/* A row's height and the values' type, so it reads as part of the page, not a footnote. */
		min-height: var(--parasol-control-h-sm);
		margin: 0 0 var(--parasol-space-1) calc(-1 * var(--parasol-space-2));
		padding: 0 var(--parasol-space-2);
		border: 0;
		border-radius: var(--parasol-radius-6);
		background: transparent;
		font-size: var(--parasol-type-body);
		font-weight: 500;
		color: var(--subtle-foreground);
		cursor: pointer;
	}
	@media (hover: hover) {
		.dv-fold:hover {
			color: var(--foreground);
			background: color-mix(in oklab, var(--foreground) 6%, transparent);
		}
	}
	.dv-fold:focus-visible {
		outline: var(--parasol-focus-ring-width) solid var(--parasol-focus-ring-color);
		outline-offset: 1px;
	}
	.dv-fold :global(.dv-fold-chevron) {
		transition: transform var(--parasol-duration-fast) var(--parasol-ease-standard);
	}
	.dv-fold[aria-expanded='true'] :global(.dv-fold-chevron) {
		transform: rotate(90deg);
	}
	/* Folded, the heading alone stands for the group: no margin under it. */
	.dv-fold[aria-expanded='false'] {
		margin-bottom: 0;
	}
	.dv-fold-count {
		margin-inline-start: var(--parasol-space-1);
		font-variant-numeric: tabular-nums;
		opacity: 0.8;
	}
</style>
