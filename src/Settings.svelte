<!--
  The app's Settings (⌘,, or Settings at the foot of the sidebar): the kit's SettingsDialog, a list
  of pages beside the open one. Appearance is the kit's AppearanceSettings: the theme (System,
  Light, Dark and the rest) as a dropdown, and the look on top of it. Editor and the writing modes'
  pages are the kit's WritingSettings, a section each. Add a page to SETTINGS_PAGES
  (settings-pages.ts) and draw it in `content`, as a column of SettingRows (@parasolui/ui/desktop).
  App.svelte loads it the first time Settings opens, so the first screen doesn't wait for it.
-->
<script lang="ts">
	import { SettingRow, SettingsDialog } from '@parasolui/ui/desktop'
	import { SETTINGS_PAGES } from './settings-pages'
	import { Switch } from '@parasolui/ui/switch'
	import { viewport } from '@parasolui/ui/viewport'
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
	import { storage } from './lib/workspace/storage.svelte'
	import { MATCH_THEME, SYNTAX_THEMES } from './lib/code/syntax-themes.palette'
	import AboutSettings from './lib/about/AboutSettings.svelte'
	import WorkspaceSettings from './panes/WorkspaceSettings.svelte'
	import SourcesSettings from './panes/SourcesSettings.svelte'
	import BackupSettings from './panes/BackupSettings.svelte'
	import AccountSettings from './panes/AccountSettings.svelte'
	import { blockTree } from './lib/blocks/block-tree.svelte'
	import { phoneHome } from './lib/phone/capture.svelte'
	import { keptHere, onDevice, thisPlace } from './lib/place'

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
		onimport,
		onbackup,
		onrestored,
	}: {
		open?: boolean
		/** The page shown, by id; null opens on the first. */
		page?: string | null
		theme: ThemeState
		/** Left out on a phone: a look is the desktop window's layout. */
		look?: LookState
		/** Customize the look beside the app (the sidebar's Theme menu); left out, its rows show here. */
		oncustomize?: () => void
		host: PluginHost
		app: PluginApp
		ws: Workspace
		/** Saves the open note as a .md file. */
		onexport: () => void
		/** Saves every note as one zip. */
		onexportall: () => void
		/** Brings Markdown files or a zip into the folder shown. */
		onimport?: () => void
		/** Download Backup: the workspace as one file. */
		onbackup: () => void
		/** A backup from the backup folder came back as a new workspace. */
		onrestored: (workspace: string) => void
	} = $props()

	const s = appSettings.current
	// A phone has no Focus Mode, so no page for it.
	const pages = $derived(viewport.phone ? SETTINGS_PAGES.filter((p) => p.id !== 'focus') : SETTINGS_PAGES)
	/** A Notes or Block Tree workspace: its notes aren't files, so the folder settings and Import don't apply. */
	const inDatabase = $derived(blockTree.status === 'ready')
	const SECTIONS: Record<string, WritingSection[]> = { editor: ['text', 'view', 'new'], focus: ['focus'], hemingway: ['hemingway'], paper: ['paper'], teleprompter: ['teleprompter'] }
	/** Folders a note can be written to, each named by its path. */
	const folders = $derived(ws.folders.filter((f) => ws.rootOf(f.id)?.fs).map((f) => ({ id: f.id, name: ws.pathTo(f.id).map((x) => x.name).join(' › ') })))
	const firstFolder = 'first'
	const folderName = $derived(folders.find((f) => f.id === s.defaultFolder)?.name ?? 'First folder')
	const syntaxName = $derived(SYNTAX_THEMES.find((t) => t.id === s.syntaxTheme)?.label ?? 'Match App Theme')
	const timer = $derived(host.plugins.find((p) => p.id === 'timer'))
	/** Notes kept in the browser (or this window only): Storage says whether the browser keeps them. */
	const inBrowser = $derived(ws.roots.some((r) => r.kind === 'private' || r.kind === 'database'))
	const inWindow = $derived(ws.roots.some((r) => r.kind === 'session'))
	$effect(() => {
		if (open && inBrowser) void storage.check()
	})
	// The phone app has no browser to name: it says what the phone does.
	const keptText = $derived(
		storage.kept === true
			? onDevice()
				? `Kept on ${thisPlace()}.`
				: 'Kept on this device. The browser won’t clear them to make room.'
			: storage.kept === false
				? `Not kept yet: ${onDevice() ? thisPlace() : 'the browser'} may clear these if space runs low. Export them now and then to keep a copy.`
				: onDevice()
					? 'Export them now and then to keep a copy.'
					: 'This browser doesn’t say whether it keeps them. Export them now and then to keep a copy.',
	)
</script>

<SettingsDialog bind:open bind:page {pages}>
	{#snippet content(p)}
		{#if p.id === 'general'}
			{#if inDatabase && blockTree.notes}
			<section class="pw-settings-section" aria-labelledby="pw-settings-capture">
				<h2 class="pw-settings-heading" id="pw-settings-capture">Notes</h2>
				<SettingRow label="Default folder" description="Where Quick capture on a phone saves a new note, recording or photo.">
					<Select.Root type="single" value={phoneHome.folder ?? ''} onValueChange={(v) => v && (phoneHome.folder = v)}>
						<Select.Trigger size="sm" aria-label="Default folder" data-testid="settings-capture-folder">{phoneHome.folderName}</Select.Trigger>
						<Select.Content align="end">
							{#each phoneHome.folders() as f (f.id)}<Select.Item value={f.id} label={f.title} />{/each}
						</Select.Content>
					</Select.Root>
				</SettingRow>
			</section>
			{/if}
			{#if !inDatabase}
			<section class="pw-settings-section" aria-labelledby="pw-settings-notes">
				<h2 class="pw-settings-heading" id="pw-settings-notes">Notes</h2>
				<SettingRow label="Default folder" description="Where a new note goes when the list shows a tag, not a folder.">
					<Select.Root type="single" value={s.defaultFolder ?? firstFolder} onValueChange={(v) => v && (s.defaultFolder = v === firstFolder ? null : v)}>
						<Select.Trigger size="sm" aria-label="Default folder" data-testid="settings-default-folder">{folderName}</Select.Trigger>
						<Select.Content align="end">
							<Select.Item value={firstFolder} label="First folder" />
							{#each folders as f (f.id)}<Select.Item value={f.id} label={f.name} />{/each}
						</Select.Content>
					</Select.Root>
				</SettingRow>
				<SettingRow label="Show notes in sidebar" description="Each folder’s notes and files sit under it in the sidebar, as in Obsidian or VS Code. A folder opens in place; the notes list shows for All Notes, Bookmarks and tags.">
					<Switch bind:checked={s.treeNotes} aria-label="Show notes in sidebar" data-testid="settings-tree-notes" />
				</SettingRow>
				<SettingRow label="Show subfolder contents" description="A folder’s list also shows the notes in the folders inside it.">
					<Switch bind:checked={s.subfolders} aria-label="Show subfolder contents" data-testid="settings-subfolders" />
				</SettingRow>
			</section>
			{/if}
			<section class="pw-settings-section" aria-labelledby="pw-settings-app">
				<h2 class="pw-settings-heading" id="pw-settings-app">App</h2>
				<!-- Nothing hovers on a phone. -->
				{#if !viewport.phone}
					<SettingRow label="Show tooltips" description="Names and shortcuts when you hover over a button.">
						<Switch bind:checked={s.tooltips} aria-label="Show tooltips" data-testid="settings-tooltips" />
					</SettingRow>
				{/if}
				<SettingRow label="Reduce motion" description="Fades instead of slides and zooms, whatever your system is set to.">
					<Switch bind:checked={s.reduceMotion} aria-label="Reduce motion" data-testid="settings-reduce-motion" />
				</SettingRow>
			</section>
			{#if inBrowser || inWindow}
				<section class="pw-settings-section" aria-labelledby="pw-settings-storage">
					<h2 class="pw-settings-heading" id="pw-settings-storage">Storage</h2>
					{#if inBrowser}
						<SettingRow label="Notes {keptHere()}" description={keptText}>
							<!-- Not kept: just the button (the description says why), so no word floats beside it. -->
							{#if storage.kept === false}
								<Button variant="outline" size="sm" onclick={() => void storage.request()} data-testid="settings-storage-keep">Keep on This Device</Button>
							{:else if storage.kept}
								<span class="pw-settings-state" data-testid="settings-storage">Kept</span>
							{/if}
						</SettingRow>
					{/if}
					{#if inWindow}
						<SettingRow label="Temporary Notes" description="Kept in this window only. They’re gone when you close it, so export the ones you want to keep.">
							<span class="pw-settings-state" data-testid="settings-storage-temporary">Not saved</span>
						</SettingRow>
					{/if}
				</section>
			{/if}
			<section class="pw-settings-section" aria-labelledby="pw-settings-export">
				<h2 class="pw-settings-heading" id="pw-settings-export">Import and Export</h2>
				{#if onimport && (!inDatabase || blockTree.notes)}
					<SettingRow label="Import notes" description="Markdown files, or a zip of them, into the folder shown.">
						<Button variant="outline" size="sm" disabled={!inDatabase && !ws.roots.some((r) => r.fs)} onclick={onimport} data-testid="settings-import">Import…</Button>
					</SettingRow>
				{/if}
				<!-- A phone's Settings opens from Home, where no note is open: a note's own menu has Export. -->
				{#if !viewport.phone}
				<SettingRow label="Export note" description="The open note, as a Markdown file.">
					<Button variant="outline" size="sm" disabled={inDatabase ? !(blockTree.notes ? blockTree.isNote(blockTree.current) : blockTree.currentPage) : !ws.note} onclick={onexport} data-testid="settings-export">Export</Button>
				</SettingRow>
				{/if}
				<SettingRow label="Export all notes" description="Every note and image, in their folders, as one zip file.">
					<Button variant="outline" size="sm" disabled={!inDatabase && !ws.roots.some((r) => r.fs)} onclick={onexportall} data-testid="settings-export-all">Export All</Button>
				</SettingRow>
			</section>
		{:else if p.id === 'workspace'}
			<WorkspaceSettings />
		{:else if p.id === 'backups'}
			<BackupSettings ondownload={onbackup} {onrestored} />
		{:else if p.id === 'account'}
			<AccountSettings onopen={onrestored} />
		{:else if p.id === 'sources'}
			<SourcesSettings />
		{:else if p.id === 'appearance'}
			<AppearanceSettings {theme} {look} {oncustomize} />
			<section class="pw-settings-section pw-settings-after" aria-labelledby="pw-settings-pages">
				<h2 class="pw-settings-heading" id="pw-settings-pages">Pages</h2>
				<SettingRow label="Covers" description="Full width runs a page’s cover from edge to edge. Inset gives it rounded corners and a margin, which suits Paper Mode.">
					<Select.Root type="single" value={s.covers} onValueChange={(v) => (v === 'full' || v === 'inset') && (s.covers = v)}>
						<Select.Trigger class="w-40" aria-label="Covers" data-testid="settings-covers">{s.covers === 'inset' ? 'Inset' : 'Full width'}</Select.Trigger>
						<Select.Content>
							<Select.Item value="full">Full width</Select.Item>
							<Select.Item value="inset">Inset</Select.Item>
						</Select.Content>
					</Select.Root>
				</SettingRow>
			</section>
			<section class="pw-settings-section pw-settings-after" aria-labelledby="pw-settings-code">
				<h2 class="pw-settings-heading" id="pw-settings-code">Code</h2>
				<SettingRow label="Syntax theme" description="The colors of code in code blocks, Plain Text Mode and code files. Each has a light and a dark version that follow the app theme.">
					<Select.Root type="single" value={s.syntaxTheme} onValueChange={(v) => v && (s.syntaxTheme = v)}>
						<Select.Trigger size="sm" aria-label="Syntax theme" data-testid="settings-syntax-theme">{syntaxName}</Select.Trigger>
						<Select.Content align="end">
							<Select.Item value={MATCH_THEME} label="Match App Theme" />
							<Select.Separator />
							{#each SYNTAX_THEMES as t (t.id)}<Select.Item value={t.id} label={t.label} />{/each}
						</Select.Content>
					</Select.Root>
				</SettingRow>
			</section>
		{:else if p.id === 'spelling'}
			<SpellingSettings />
		{:else if SECTIONS[p.id]}
			<WritingSettings sections={SECTIONS[p.id]} />
		{:else if p.id === 'about'}
			<AboutSettings />
		{:else if p.id === 'crt'}
			{#await import('./lib/crt/CrtSettings.svelte') then { default: CrtSettings }}<CrtSettings />{/await}
		{:else if p.id === 'plain'}
			<SettingRow label="Full width" description="The text fills the pane, whatever the text width is.">
				<Switch bind:checked={s.plainFullWidth} aria-label="Full width" data-testid="settings-plain-full-width" />
			</SettingRow>
			<SettingRow label="Line numbers" description="Each line’s number beside it. Also in code files.">
				<Switch bind:checked={s.plainLineNumbers} aria-label="Line numbers" data-testid="settings-plain-line-numbers" />
			</SettingRow>
			<SettingRow label="Minimap" description="The whole text in miniature at the right. Click or drag it to scroll. Also in code files.">
				<Switch bind:checked={s.plainMinimap} aria-label="Minimap" data-testid="settings-plain-minimap" />
			</SettingRow>
			<SettingRow label="Margins" description="Room round the text, as on a page. Turn off to fill the pane edge to edge, as a code editor does. Also in code files.">
				<Switch bind:checked={s.plainMargins} aria-label="Margins" data-testid="settings-plain-margins" />
			</SettingRow>
			<SettingRow label="Show title" description="The name over the text. Without it, click the name in the path bar to rename. Also in code files.">
				<Switch bind:checked={s.plainTitle} aria-label="Show title" data-testid="settings-plain-title" />
			</SettingRow>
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
	/* Global: the pages drawn by their own components (Workspace, Backups, Sources) use these too. */
	:global(.pw-settings-section) {
		display: flex;
		flex-direction: column;
	}
	:global(.pw-settings-section + .pw-settings-section) {
		margin-top: var(--parasol-settings-section-gap, var(--parasol-space-10));
	}
	:global(.pw-settings-after) {
		margin-top: var(--parasol-settings-section-gap, var(--parasol-space-10));
	}
	.pw-settings-state {
		font-size: var(--parasol-type-label);
		color: var(--muted-foreground);
	}
	/* As the kit's writing settings name their sections. */
	:global(.pw-settings-heading) {
		margin: 0;
		font-size: var(--parasol-type-caption);
		font-weight: var(--parasol-font-weight-semibold);
		color: var(--subtle-foreground);
	}
</style>
