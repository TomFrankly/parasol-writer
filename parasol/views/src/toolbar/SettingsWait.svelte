<!--
  The settings panel while its code is on its way (toolbar/panels.ts): the docked panel's box at
  its width, fetched the moment it opens, so the layout beside it takes its final width at once.
  If the code doesn't load, it says so, with Try again (LoadFailed).
-->
<script lang="ts">
	import { toolbarPanels } from '../host-later'
	import LoadFailed from '../parts/LoadFailed.svelte'

	toolbarPanels.preload()
</script>

<aside class="dv-settings dv-settings-wait" aria-label="Customize view" aria-busy={!toolbarPanels.error} data-testid="settings-wait">
	{#if toolbarPanels.error}<LoadFailed code={toolbarPanels} what="The view's settings" />{/if}
</aside>

<style>
	/* ViewSettings' own box (.dv-settings): its width, rule and fill. */
	.dv-settings-wait {
		width: 20rem;
		max-width: 100%;
		min-height: 0;
		flex: none;
		border-inline-start: 1px solid var(--border);
		background: var(--background);
	}
</style>
