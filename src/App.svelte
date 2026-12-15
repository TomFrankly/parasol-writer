<!--
  The starter's window: a DesktopShell with a Sidebar (a SidebarDrawer on a phone), two pages, the
  theme, Settings, a Toaster and a ⌘K CommandPalette fed by an ActionRegistry. Each piece is one a
  new app keeps; the pages are the part to replace.

  The sidebar's top holds the app's content pages. Settings and Theme are pinned at its foot (the
  Sidebar's `footer`), so they stay there as pages are added, in a rail and in the phone's drawer.
-->
<script lang="ts">
	import { DesktopShell, Sidebar, SidebarDrawer, SidebarItem, SidebarSection, CommandPalette, settingsActions } from '@parasolui/ui/desktop'
	import { Toaster } from '@parasolui/ui/toast'
	import { ActionRegistry, bindingKeys, hostPlatform } from '@parasolui/ui/actions'
	import { createTheme, themeAction } from '@parasolui/ui/theme'
	import { createLook } from '@parasolui/ui/look'
	import { ThemeMenu, type ThemePickerPage } from '@parasolui/ui/theme-picker'
	import { viewport } from '@parasolui/ui/viewport'
	import Page from './Page.svelte'
	import Settings, { SETTINGS_PAGES } from './Settings.svelte'
	import { toaster } from './toaster'
	import { LOOK_KEY, THEME } from './theme-options'

	// The same options the Vite plugin boots with (theme-options.ts), so a reload keeps the theme with no flash.
	const theme = createTheme(THEME)
	// The look on top of every theme (layout, tones, backdrop): Settings › Appearance and the Theme menu change it.
	const look = createLook({ key: LOOK_KEY, theme })

	const PAGES = [
		{ id: 'home', title: 'Home', icon: 'lucide:house', emptyTitle: 'Nothing here yet', empty: 'Your first page. Replace this with what the app shows.' },
		{ id: 'projects', title: 'Projects', icon: 'lucide:folder', emptyTitle: 'No projects yet', empty: 'A second page, to show the sidebar moving between pages.' },
	] as const
	type PageId = (typeof PAGES)[number]['id']

	let current = $state<PageId>('home')
	const page = $derived(PAGES.find((p) => p.id === current) ?? PAGES[0])

	// On a phone the sidebar is a drawer, opened from the menu button PageHeader shows there.
	const phone = $derived(viewport.size === 'phone')
	let mode = $state<'open' | 'rail' | 'hidden'>('open')
	let drawerOpen = $state(false)
	let themeOpen = $state(false)
	let themePage = $state<ThemePickerPage>('themes')

	let settingsOpen = $state(false)
	let settingsPage = $state<string | null>(null)
	function openSettings(page: string | null = null) {
		settingsPage = page
		settingsOpen = true
	}
	// Settings › Appearance › Customize… opens the Theme menu on its Look page, beside the app, so each
	// change shows as it's made. A phone has no room beside the app: the look's rows show in Settings.
	function customizeLook() {
		settingsOpen = false
		themePage = 'look'
		themeOpen = true
	}

	let paletteOpen = $state(false)
	let paletteAt = $state<string | null>(null)

	// Every command lives here once: the palette lists them, and the window's keydown runs their keys.
	const actions = new ActionRegistry().register(
		{
			id: 'palette.open',
			label: 'Command bar',
			group: 'View',
			icon: 'lucide:command',
			keys: ['Mod+K'],
			hidden: true,
			run: () => {
				paletteAt = null
				paletteOpen = true
			},
		},
		{
			id: 'view.toggleSidebar',
			label: 'Show or hide sidebar',
			labelNow: () => (mode === 'open' ? 'Collapse sidebar' : 'Expand sidebar'),
			group: 'View',
			icon: 'lucide:panel-left',
			keys: ['Mod+.'],
			run: () => {
				if (phone) drawerOpen = !drawerOpen
				else mode = mode === 'open' ? 'rail' : 'open'
			},
		},
		{
			id: 'app.settings',
			label: 'Settings',
			group: 'View',
			icon: 'lucide:settings',
			keys: ['Mod+,'],
			inFields: true,
			run: () => openSettings(),
		},
		...PAGES.map((p) => ({ id: `go.${p.id}`, label: `Go to ${p.title}`, group: 'Go to', icon: p.icon, run: () => (current = p.id) })),
		// "Appearance settings" and one for each page added to SETTINGS_PAGES, found by the settings' names.
		...settingsActions(SETTINGS_PAGES, (id) => openSettings(id)),
		// "Set theme…": the palette opens on a page of themes, each one tried as it's highlighted.
		themeAction(theme, () => {
			paletteAt = 'theme.set'
			paletteOpen = true
		}),
	)
	/** Settings' shortcut as key caps, for its row's tooltip. */
	const settingsKeys = $derived.by(() => {
		const binding = actions.keysOf('app.settings')[0]
		return binding ? bindingKeys(binding, hostPlatform() === 'mac') : undefined
	})
</script>

<svelte:window onkeydown={(e) => actions.handleKey(e)} />

<!-- The nav, shared by the Sidebar and the phone's drawer; `after` closes the drawer once a page is picked. -->
{#snippet nav(after?: () => void)}
	<SidebarSection>
		{#each PAGES as p (p.id)}
			<SidebarItem
				icon={p.icon}
				label={p.title}
				active={p.id === current}
				onclick={() => {
					current = p.id
					after?.()
				}}
			/>
		{/each}
	</SidebarSection>
{/snippet}

<!--
  The sidebar's footer: Settings, then Theme, pinned at its foot. A new page goes in `nav`, never
  here. The ThemeMenu opens beside the sidebar; on a phone it opens upward from the drawer.
-->
{#snippet foot(after?: () => void)}
	<SidebarSection>
		<SidebarItem
			icon="lucide:settings"
			label="Settings"
			title={{ text: 'Settings', keys: settingsKeys }}
			onclick={() => {
				after?.()
				openSettings()
			}}
		/>
		<ThemeMenu {theme} {look} bind:open={themeOpen} bind:page={themePage} side={phone ? 'top' : 'right'} align={phone ? 'start' : 'end'}>
			{#snippet trigger(props)}<SidebarItem {...props} icon="lucide:palette" label="Theme" />{/snippet}
		</ThemeMenu>
	</SidebarSection>
{/snippet}

<DesktopShell fill="window">
	{#snippet sidebar()}
		{#if phone}
			<SidebarDrawer bind:open={drawerOpen} title="Parasol Writer">
				{@render nav(() => (drawerOpen = false))}
				{#snippet footer()}{@render foot(() => (drawerOpen = false))}{/snippet}
			</SidebarDrawer>
		{:else}
			<Sidebar title="Parasol Writer" bind:mode>
				{@render nav()}
				{#snippet footer()}{@render foot()}{/snippet}
			</Sidebar>
		{/if}
	{/snippet}
	<!-- The overlay holds what floats over the window: the one Toaster, the one CommandPalette and the app's dialogs. -->
	{#snippet overlay()}
		<Toaster {toaster} undoKey />
		<Settings bind:open={settingsOpen} bind:page={settingsPage} {theme} {look} oncustomize={phone ? undefined : customizeLook} />
		<CommandPalette {actions} bind:open={paletteOpen} at={paletteAt} placeholder="Search commands" />
	{/snippet}
	<main class="flex min-h-0 min-w-0 flex-1 flex-col">
		{#key page.id}
			<Page title={page.title} icon={page.icon} emptyTitle={page.emptyTitle} empty={page.empty} onmenu={phone ? () => (drawerOpen = true) : undefined} />
		{/key}
	</main>
</DesktopShell>
