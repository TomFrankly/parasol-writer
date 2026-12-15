<!--
  The app's Settings (⌘,, or Settings at the foot of the sidebar): the kit's SettingsDialog, a list
  of pages beside the open one. Appearance is the kit's AppearanceSettings: the theme (System,
  Light, Dark and the rest) as a dropdown, and the look on top of it. Add a page to SETTINGS_PAGES
  and draw it in `content`, as a column of SettingRows (@parasolui/ui/desktop).
-->
<script lang="ts" module>
	import type { SettingsPage } from '@parasolui/ui/desktop'
	import { WRITING_SETTINGS_PAGE } from '@parasolui/ui/writing'

	/** Settings' pages: the dialog's list, and the palette's "<Page> settings" (settingsActions in App.svelte). */
	export const SETTINGS_PAGES: SettingsPage[] = [
		{ id: 'appearance', label: 'Appearance', icon: 'lucide:palette', keywords: ['Theme', 'Dark mode', 'Light mode', 'Look', 'Layout'] },
		WRITING_SETTINGS_PAGE,
		{ id: 'plugins', label: 'Plugins', icon: 'lucide:plug', keywords: ['Extensions', 'Side pane', 'Tabs', 'Headings', 'Timer', 'Pomodoro'] },
	]
</script>

<script lang="ts">
	import { SettingRow, SettingsDialog } from '@parasolui/ui/desktop'
	import { Switch } from '@parasolui/ui/switch'
	import { WritingSettings } from '@parasolui/ui/writing'
	import type { PluginApp, PluginHost } from './lib/plugins/plugin.svelte'
	import { AppearanceSettings } from '@parasolui/ui/appearance-settings'
	import type { ThemeState } from '@parasolui/ui/theme'
	import type { LookState } from '@parasolui/ui/look'

	let {
		open = $bindable(false),
		page = $bindable(null),
		theme,
		look,
		oncustomize,
		host,
		app,
	}: {
		open?: boolean
		/** The page shown, by id; null opens on the first. */
		page?: string | null
		theme: ThemeState
		look: LookState
		/** Customize the look beside the app (the sidebar's Theme menu); left out, its rows show here. */
		oncustomize?: () => void
		host: PluginHost
		app: PluginApp
	} = $props()
</script>

<SettingsDialog bind:open bind:page pages={SETTINGS_PAGES}>
	{#snippet content(p)}
		{#if p.id === 'appearance'}
			<AppearanceSettings {theme} {look} {oncustomize} />
		{:else if p.id === 'writing'}
			<WritingSettings />
		{:else if p.id === 'plugins'}
			{#each host.plugins as plugin (plugin.id)}
				{@const on = host.on(plugin.id)}
				<SettingRow label={plugin.name} description={plugin.description}>
					<Switch checked={on} onCheckedChange={(v) => host.set(plugin.id, v)} aria-label={plugin.name} data-testid="plugin-{plugin.id}" />
				</SettingRow>
				{#if on && plugin.settings}
					{@const Rows = plugin.settings}
					<div class="pw-plugin-rows"><Rows {app} /></div>
				{/if}
			{/each}
		{/if}
	{/snippet}
</SettingsDialog>

<style>
	.pw-plugin-rows {
		padding-inline-start: var(--parasol-space-6);
	}
</style>
