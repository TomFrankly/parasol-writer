<!--
  The side pane on the right: one tab for each tab a plugin adds (an icon each, its name in the
  tooltip), the open one's panel under them. Which tab is open is kept in this browser.
-->
<script lang="ts">
	import { Button } from '@parasolui/ui/button'
	import { ParasolIcon } from '@parasolui/ui/icon'
	import { EmptyState, shellTooltip, type ShellTip } from '@parasolui/ui/desktop'
	import { PaneTabs, TabPanel, type PaneTab } from '@parasolui/ui/tab-strip'
	import { persisted } from '@parasolui/ui/persisted'
	import type { PluginApp, PluginHost } from '../lib/plugins/plugin.svelte'

	let { host, app, closeTip, onclose }: { host: PluginHost; app: PluginApp; closeTip: ShellTip; onclose: () => void } = $props()

	const picked = persisted<string>('parasol-writer:side-tab', 'headings', { valid: (v) => typeof v === 'string' })
	const tabs = $derived(host.tabs)
	const items = $derived<PaneTab[]>(tabs.map((t) => ({ id: t.id, label: t.label, icon: t.icon })))
	const open = $derived(tabs.find((t) => t.id === picked.current) ?? tabs[0] ?? null)
</script>

<section class="flex h-full min-h-0 min-w-0 flex-1 flex-col" aria-label="Side pane">
	<div class="pw-pane-bar">
		{#if open}
			<PaneTabs id="pw-side" {items} bind:value={() => open.id, (id) => (picked.current = id)} label="Side pane" icons="only" testid="side-tabs" />
		{/if}
		<span class="flex-1"></span>
		<Button variant="ghost" size="icon-sm" aria-label={closeTip.text} onclick={onclose} data-testid="side-close" {@attach shellTooltip(closeTip)}>
			<ParasolIcon name="lucide:panel-right" class="size-4" />
		</Button>
	</div>
	{#if open}
		{@const Tab = open.component}
		<TabPanel tabs="pw-side" value={open.id} class="pw-side-panel parasol-scroll-inset" data-testid="side-{open.id}">
			<Tab {app} />
		</TabPanel>
	{:else}
		<EmptyState icon="lucide:plug" title="No tabs" description="Turn on a plugin in Settings › Plugins to add one." />
	{/if}
</section>

<style>
	/* workaround: the kit has no pane-bar part (ListHeader needs a title), so the app draws its bar, as the Notes demo does. */
	.pw-pane-bar {
		display: flex;
		flex: none;
		align-items: center;
		gap: var(--parasol-space-2);
		min-height: calc(var(--parasol-control-h-md) + var(--parasol-inset));
		padding-inline: var(--parasol-inset);
		box-shadow: inset 0 -1px 0 var(--border-subtle);
	}
	:global(.pw-side-panel) {
		flex: 1;
		min-height: 0;
		overflow: auto;
	}
</style>
