<!--
  The app's Settings (⌘,, or Settings at the foot of the sidebar): the kit's SettingsDialog, a list
  of pages beside the open one. Appearance is the kit's AppearanceSettings: the theme (System,
  Light, Dark and the rest) as a dropdown, and the look on top of it. Editor and the writing modes'
  pages are the kit's WritingSettings, a section each. Add a page to SETTINGS_PAGES and draw it in
  `content`, as a column of SettingRows (@parasolui/ui/desktop).
-->
<script lang="ts" module>
	import type { SettingsPage } from '@parasolui/ui/desktop'
	import { WRITING_SECTION_PAGES } from '@parasolui/ui/writing'

	const MODES = 'Writing Modes'
	/** Settings' pages: the dialog's list, and the palette's "<Page> settings" (settingsActions in App.svelte). */
	export const SETTINGS_PAGES: SettingsPage[] = [
		{ id: 'general', label: 'General', icon: 'lucide:settings', keywords: ['Default folder', 'New notes', 'Subfolders', 'Tooltips', 'Reduce motion', 'Animation', 'Export', 'Download', 'Backup', 'Zip'] },
		{ id: 'appearance', label: 'Appearance', icon: 'lucide:palette', keywords: ['Theme', 'Dark mode', 'Light mode', 'Look', 'Layout'] },
		{ id: 'editor', label: 'Editor', icon: 'lucide:pen-line', keywords: ['Text width', 'Full width', 'Text size', 'Font size', 'Font', 'Typeface', 'Line spacing', 'Line height', 'Weight', 'Toolbar', 'Status bar', 'Indent guides', 'Paper Mode on new notes'] },
		{ id: 'spelling', label: 'Spelling', icon: 'lucide:spell-check', keywords: ['Spell check', 'Spelling', 'Dictionary', 'Language', 'English', 'Custom words', 'Ignore'] },
		{ id: 'plugins', label: 'Plugins', icon: 'lucide:plug', keywords: ['Extensions', 'Side pane', 'Tabs', 'Headings', 'Note Info', 'Edit History'] },
		{ ...WRITING_SECTION_PAGES.focus, group: MODES },
		{ ...WRITING_SECTION_PAGES.hemingway, group: MODES },
		{ ...WRITING_SECTION_PAGES.paper, group: MODES },
		{ ...WRITING_SECTION_PAGES.teleprompter, group: MODES },
		{ id: 'timer', label: 'Timer', icon: 'lucide:timer', group: MODES, keywords: ['Pomodoro', 'Writing Timer', 'Sounds', 'Status bar', 'Pause', 'Stop', 'Close', 'Reload'] },
	]
</script>

<script lang="ts">
	import { SettingRow, SettingsDialog } from '@parasolui/ui/desktop'
	import { Switch } from '@parasolui/ui/switch'
	import { Button } from '@parasolui/ui/button'
	import * as Select from '@parasolui/ui/select'
	import { WritingSettings, type WritingSection } from '@parasolui/ui/writing'
	import type { PluginApp, PluginHost } from './lib/plugins/plugin.svelte'
	import { AppearanceSettings } from '@parasolui/ui/appearance-settings'
	import type { ThemeState } from '@parasolui/ui/theme'
	import type { LookState } from '@parasolui/ui/look'
	import type { Workspace } from './lib/workspace/workspace.svelte'
	import { appSettings } from './lib/app-settings.svelte'
	import SpellingSettings from './lib/spelling/SpellingSettings.svelte'

	let {
		open = $bindable(false),
		page = $bindable(null),
		theme,
		look,
		oncustomize,
		host,
		app,
		ws,
		onexport,
		onexportall,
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
		ws: Workspace
		/** Saves the open note as a .md file. */
		onexport: () => void
		/** Saves every note as one zip. */
		onexportall: () => void
	} = $props()

	const s = appSettings.current
	const SECTIONS: Record<string, WritingSection[]> = { editor: ['text', 'view', 'new'], focus: ['focus'], hemingway: ['hemingway'], paper: ['paper'], teleprompter: ['teleprompter'] }
	/** Folders a note can be written to, each named by its path. */
	const folders = $derived(ws.folders.filter((f) => ws.rootOf(f.id)?.fs).map((f) => ({ id: f.id, name: ws.pathTo(f.id).map((x) => x.name).join(' › ') })))
	const firstFolder = 'first'
	const folderName = $derived(folders.find((f) => f.id === s.defaultFolder)?.name ?? 'First folder')
	const timer = $derived(host.plugins.find((p) => p.id === 'timer'))
</script>

<SettingsDialog bind:open bind:page pages={SETTINGS_PAGES}>
	{#snippet content(p)}
		{#if p.id === 'general'}
			<section class="pw-settings-section" aria-labelledby="pw-settings-notes">
				<h2 class="pw-settings-heading" id="pw-settings-notes">Notes</h2>
				<SettingRow label="Default folder" description="Where a new note goes when the list shows a tag, not a folder.">
					<Select.Root type="single" value={s.defaultFolder ?? firstFolder} onValueChange={(v) => v && (s.defaultFolder = v === firstFolder ? null : v)}>
						<Select.Trigger size="sm" aria-label="Default folder" data-testid="settings-default-folder">{folderName}</Select.Trigger>
						<Select.Content align="end">
							<Select.Item value={firstFolder} label="First folder" description="The first in the sidebar" />
							{#each folders as f (f.id)}<Select.Item value={f.id} label={f.name} />{/each}
						</Select.Content>
					</Select.Root>
				</SettingRow>
				<SettingRow label="Show subfolder contents" description="A folder’s list also shows the notes in the folders inside it.">
					<Switch bind:checked={s.subfolders} aria-label="Show subfolder contents" data-testid="settings-subfolders" />
				</SettingRow>
			</section>
			<section class="pw-settings-section" aria-labelledby="pw-settings-app">
				<h2 class="pw-settings-heading" id="pw-settings-app">App</h2>
				<SettingRow label="Show tooltips" description="Names and shortcuts when you hover over a button.">
					<Switch bind:checked={s.tooltips} aria-label="Show tooltips" data-testid="settings-tooltips" />
				</SettingRow>
				<SettingRow label="Reduce motion" description="Fades instead of slides and zooms, whatever your system is set to.">
					<Switch bind:checked={s.reduceMotion} aria-label="Reduce motion" data-testid="settings-reduce-motion" />
				</SettingRow>
			</section>
			<section class="pw-settings-section" aria-labelledby="pw-settings-export">
				<h2 class="pw-settings-heading" id="pw-settings-export">Export</h2>
				<SettingRow label="Export note" description="The open note, as a Markdown file.">
					<Button variant="outline" size="sm" disabled={!ws.note} onclick={onexport} data-testid="settings-export">Export</Button>
				</SettingRow>
				<SettingRow label="Export all notes" description="Every note and image, in their folders, as one zip file.">
					<Button variant="outline" size="sm" disabled={!ws.roots.some((r) => r.fs)} onclick={onexportall} data-testid="settings-export-all">Export All</Button>
				</SettingRow>
			</section>
		{:else if p.id === 'appearance'}
			<AppearanceSettings {theme} {look} {oncustomize} />
		{:else if p.id === 'spelling'}
			<SpellingSettings />
		{:else if SECTIONS[p.id]}
			<WritingSettings sections={SECTIONS[p.id]} />
		{:else if p.id === 'timer' && timer}
			<SettingRow label={timer.name} description={timer.description}>
				<Switch checked={host.on(timer.id)} onCheckedChange={(v) => host.set(timer.id, v)} aria-label={timer.name} data-testid="plugin-{timer.id}" />
			</SettingRow>
			{#if host.on(timer.id) && timer.settings}
				{@const Rows = timer.settings}
				<Rows {app} />
			{/if}
		{:else if p.id === 'plugins'}
			{#each host.plugins as plugin (plugin.id)}
				{@const on = host.on(plugin.id)}
				<SettingRow label={plugin.name} description={plugin.description}>
					<Switch checked={on} onCheckedChange={(v) => host.set(plugin.id, v)} aria-label={plugin.name} data-testid="plugin-{plugin.id}" />
				</SettingRow>
				<!-- The timer's own rows are on its page (Writing Modes › Timer). -->
				{#if on && plugin.settings && plugin.id !== 'timer'}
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
	.pw-settings-section {
		display: flex;
		flex-direction: column;
	}
	.pw-settings-section + .pw-settings-section {
		margin-top: var(--parasol-space-6);
	}
	/* As the kit's writing settings name their sections. */
	.pw-settings-heading {
		margin: 0;
		font-size: var(--parasol-type-caption);
		font-weight: var(--parasol-font-weight-semibold);
		color: var(--subtle-foreground);
	}
</style>
