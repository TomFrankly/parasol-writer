<!--
  A list and its detail that lay out for the room they have. Wide: a SplitPane, the list at `size`
  px with a divider to drag. Narrow (below `stackBelow`, its own width, not the window's): one pane
  at a time, the list, then the detail sliding in over it while `open`; Back (DetailPanel's
  `onback`) sets `open` false and the list slides back with its scroll where it was. The pane
  that's off screen is inert (rule 29), so Tab and a screen reader stay in the one you see; reduced
  motion turns the slide off. `stacked` reports which layout is showing, so the page can show Back
  and decide what a click on a row does.

  The page owns `open`. Opening should push a history entry, so the browser's Back closes the
  detail: `history.pushState` when a row opens, `open = false` on `popstate`.

    <MasterDetail bind:open bind:stacked bind:size label="List width">
      {#snippet list()}<ListPane … />{/snippet}
      {#snippet detail()}<DetailPanel onback={stacked ? back : undefined} … />{/snippet}
    </MasterDetail>
-->
<script lang="ts">
	import SplitPane from './SplitPane.svelte'
	import type { Snippet } from 'svelte'

	let {
		open = $bindable(false),
		stacked = $bindable(false),
		size = $bindable(360),
		defaultSize = 360,
		min = 280,
		max = 520,
		endMin = 360,
		stackBelow = 640,
		label = 'List width',
		list,
		detail,
		onresize,
	}: {
		/** Narrow only: the detail is showing. */
		open?: boolean
		/** Read it: true while one pane shows at a time. */
		stacked?: boolean
		/** The list's width in px, wide only. */
		size?: number
		/** The list's width (px) a double-click on the divider resets to. Default: 360. */
		defaultSize?: number
		/** The narrowest the list gets (px). Default: 280. */
		min?: number
		/** The widest the list gets (px). Default: 520. */
		max?: number
		/** Room the detail keeps beside the list. */
		endMin?: number
		/** Below this width (px, the component's own) the panes stack. */
		stackBelow?: number
		/** The divider's accessible name. */
		label?: string
		/** The list pane (a ListPane, with its header and search). */
		list: Snippet
		/** The detail pane (a DetailPanel): beside the list when wide, sliding in over it when stacked. */
		detail: Snippet
		/** Called with the list's new width (px) after a drag or a key: save it here. */
		onresize?: (size: number) => void
	} = $props()

	let width = $state(innerWidth)
	$effect.pre(() => {
		stacked = width > 0 && width < stackBelow
	})
</script>

<div class="parasol-master-detail" bind:clientWidth={width} data-stacked={stacked || undefined}>
	{#if stacked}
		<div class="parasol-stack" data-open={open || undefined}>
			<div class="parasol-stack-pane parasol-stack-list" inert={open}>{@render list()}</div>
			<div class="parasol-stack-pane parasol-stack-detail" inert={!open}>{@render detail()}</div>
		</div>
	{:else}
		<SplitPane bind:size {defaultSize} {min} {max} {endMin} {label} {onresize}>
			{#snippet start()}{@render list()}{/snippet}
			{#snippet end()}{@render detail()}{/snippet}
		</SplitPane>
	{/if}
</div>

<style>
	.parasol-master-detail {
		display: flex;
		flex: 1;
		min-width: 0;
		min-height: 0;
	}
	.parasol-stack {
		position: relative;
		flex: 1;
		min-width: 0;
		overflow: hidden;
	}
	.parasol-stack-pane {
		position: absolute;
		inset: 0;
		display: flex;
		flex-direction: column;
		/* It covers the other pane while it slides, so it stays opaque. */
		background: var(--parasol-cover-fill, var(--background));
		transition:
			transform var(--parasol-duration-base) var(--parasol-ease-standard),
			visibility 0s linear var(--parasol-duration-base);
	}
	/* The detail slides in from the end; the list moves a little the other way under it. */
	.parasol-stack-detail {
		transform: translateX(100%);
		visibility: hidden;
		box-shadow: var(--parasol-elevation-popover);
	}
	.parasol-stack[data-open] .parasol-stack-detail {
		transform: none;
		visibility: visible;
		transition-delay: 0s;
	}
	.parasol-stack[data-open] .parasol-stack-list {
		transform: translateX(-25%);
		visibility: hidden;
	}
	.parasol-stack:not([data-open]) .parasol-stack-list {
		transition-delay: 0s;
	}
	@media (prefers-reduced-motion: reduce) {
		.parasol-stack-pane {
			transition: none;
		}
	}
</style>
