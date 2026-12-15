<!--
  A toolbar panel whose code is still on its way (toolbar/panels.ts): fetched the moment it's opened,
  and an empty box in the popover at the panel's least height, with skeleton rows once the wait has
  lasted 300ms (the spinner timing), so a quick load shows no flash. If the code doesn't load, it
  says so, with Try again (LoadFailed).
-->
<script lang="ts">
	import { Skeleton } from '@parasolui/ui/desktop'
	import { useDelayedBusy } from '@parasolui/ui/delayed-busy'
	import { toolbarPanels } from '../host-later'
	import LoadFailed from '../parts/LoadFailed.svelte'

	let { label = 'Panel' }: { /** What's loading, for assistive tech ("Filter"). */ label?: string } = $props()

	/** Skeleton rows shown while it waits. */
	const ROWS = 3
	const busy = useDelayedBusy(() => !toolbarPanels.error)
	// Opened before the idle load got to it: fetched now, and drawn in this one's place as it arrives.
	toolbarPanels.preload()
</script>

<div class="dv-panel-wait" role="status" aria-label="{label}, loading" aria-busy={!toolbarPanels.error} data-testid="panel-wait">
	{#if toolbarPanels.error}<LoadFailed code={toolbarPanels} what="This panel" />
	{:else if busy.current}{#each { length: ROWS }, i (i)}<Skeleton width="{50 + ((i * 17) % 40)}%" />{/each}{/if}
</div>

<style>
	.dv-panel-wait {
		display: flex;
		flex-direction: column;
		gap: var(--parasol-space-3);
		min-height: calc(var(--parasol-control-h-md) * 3);
		padding: var(--parasol-space-3);
	}
</style>
