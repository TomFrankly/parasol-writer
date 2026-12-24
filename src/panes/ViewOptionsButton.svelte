<!--
  A notes list's View Options, last of the list's tools in every kind of workspace: ViewOptions
  under an icon, with how many filters are on (a Notes workspace's lists have them).
-->
<script lang="ts">
	import type { Snippet } from 'svelte'
	import { PanelButton } from '@parasolui/ui/panel-button'

	let { count = 0, align = 'end', open = $bindable(false), children }: { count?: number; align?: 'start' | 'end'; open?: boolean; children: Snippet } = $props()
</script>

<PanelButton bind:open icon="lucide:settings-2" label="View Options" labels="hide" {count} countText={(n) => (n === 1 ? '1 filter' : `${n} filters`)} {align} class="w-72" data-testid="view-options">
	{@render children()}
</PanelButton>
