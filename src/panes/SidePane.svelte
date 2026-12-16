<!--
  The side pane on the right: one tab for each tab a plugin adds (an icon each, its name in the
  tooltip), the open one's panel under them. Which tab is open is kept in this browser. While an
  attachment is open (not a note), the pane has one tab, File Info, in place of the notes' tabs.
-->
<script lang="ts">
	import { Button } from '@parasolui/ui/button'
	import { ParasolIcon } from '@parasolui/ui/icon'
	import { EmptyState, shellTooltip, type ShellTip } from '@parasolui/ui/desktop'
	import { PaneTabs, TabPanel, type PaneTab } from '@parasolui/ui/tab-strip'
	import { persisted } from '@parasolui/ui/persisted'
	import type { PluginApp, PluginHost } from '../lib/plugins/plugin.svelte'
	import type { Attachments } from '../lib/workspace/attachments.svelte'
	import AttachmentInfo from './AttachmentInfo.svelte'

	let {
		host,
		app,
		files,
		closeTip,
		onclose,
	}: {
		host: PluginHost
		app: PluginApp
		files?: Attachments
		/** The close button (beside the note); a phone's sheet has its own, so none. */
		closeTip?: ShellTip
		onclose?: () => void
	} = $props()

	const picked = persisted<string>('parasol-writer:side-tab', 'headings', { valid: (v) => typeof v === 'string' })
	const tabs = $derived(host.tabs)
	const items = $derived<PaneTab[]>(tabs.map((t) => ({ id: t.id, label: t.label, icon: t.icon })))
	const open = $derived(tabs.find((t) => t.id === picked.current) ?? tabs[0] ?? null)
	/** An attachment's one tab, drawn as the notes' tabs are: its Info. */
	const fileTabs: PaneTab[] = [{ id: 'file-info', label: 'File Info', icon: 'lucide:info' }]
</script>

<section class="flex h-full min-h-0 min-w-0 flex-1 flex-col" aria-label="Side pane">
	<div class="pw-pane-bar">
		{#if files?.current}
			<PaneTabs id="pw-side-file" items={fileTabs} value="file-info" label="Side pane" icons="only" testid="side-tabs" />
		{:else if open}
			<PaneTabs id="pw-side" {items} bind:value={() => open.id, (id) => (picked.current = id)} label="Side pane" icons="only" testid="side-tabs" />
		{/if}
		<span class="flex-1"></span>
		{#if onclose && closeTip}
			<Button variant="ghost" size="icon-sm" aria-label={closeTip.text} onclick={onclose} data-testid="side-close" {@attach shellTooltip(closeTip)}>
				<ParasolIcon name="lucide:panel-right" class="size-4" />
			</Button>
		{/if}
	</div>
	{#if files?.current}
		<TabPanel tabs="pw-side-file" value="file-info" class="pw-side-panel parasol-scroll-inset" data-testid="side-file-info">
			<AttachmentInfo {files} ws={app.ws} />
		</TabPanel>
	{:else if open}
		<TabPanel tabs="pw-side" value={open.id} class="pw-side-panel parasol-scroll-inset" data-testid="side-{open.id}">
			{#if open.component}
				{@const Tab = open.component}
				<Tab {app} />
			{:else if open.load}
				{#await open.load() then { default: Tab }}<Tab {app} />{/await}
			{/if}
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
		padding-inline: var(--parasol-space-2);
		/* The rule under it, as the notes list's header and the page's bar draw theirs. */
		box-shadow: inset 0 -1px 0 var(--border-subtle);
	}
	:global(.pw-side-panel) {
		flex: 1;
		min-height: 0;
		overflow: auto;
	}
</style>
