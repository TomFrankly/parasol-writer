<!--
  A view's frame over its view model: the toolbar, the layout, the status line, and the settings
  panel (ViewSettings) docked at their end while it's open. ViewHost draws it; an app that keeps its
  own view model (the catalog's task lists, a project page's Tasks tab) draws it too, so every view
  has the same toolbar, settings and keys. Place it in a flex column that gives it the height.

    <div class="my-view"><ViewBody {vm} /></div>

  `children` replaces the layout (ViewHost's empty, loading and error states); `lead` is drawn at the
  toolbar's start, `end` at its end, and `onnew` adds its New button.
-->
<script lang="ts">
	import type { Snippet } from 'svelte'
	import type { ViewModel } from './view-model.svelte'
	import type { SavedViews } from './saved-views'
	import { layoutOf } from './layouts'
	import Toolbar from './toolbar/Toolbar.svelte'
	import StatusBar from './StatusBar.svelte'
	import SettingsWait from './toolbar/SettingsWait.svelte'
	import { toolbarPanels } from './host-later'

	let {
		vm,
		views,
		lead,
		end,
		settingsButton,
		onnew,
		newLabel,
		searchPlaceholder,
		toolbar = 'full',
		tabs,
		sidebarToggle = true,
		busy = false,
		settingsDocked = true,
		children,
	}: {
		/** The view model the toolbar, layout and settings draw. */
		vm: ViewModel
		/** The source's saved views, for the toolbar's tabs and the settings panel. */
		views?: SavedViews
		/** Drawn at the toolbar's start. */
		lead?: Snippet
		/** Drawn at the toolbar's end, after ⋯. */
		end?: Snippet
		/** Drawn in place of the toolbar's Settings button. */
		settingsButton?: Snippet
		/** The toolbar's New button (last in it), and its label ('New'). */
		onnew?: () => void
		/** The New button's label. Default: 'New'. */
		newLabel?: string
		/** The search field's placeholder. Default: 'Find rows'. */
		searchPlaceholder?: string
		/** The toolbar's form: `full`, or `compact` (lead, search and Settings only). */
		toolbar?: 'full' | 'compact'
		/** The views as the toolbar's tabs (on by default in the full toolbar, off in the compact one); false when the app's sidebar lists them; `'none'` when the app draws its own switcher. */
		tabs?: boolean | 'none'
		/** The toolbar's button that shows a hidden sidebar; false when the app has its own. */
		sidebarToggle?: boolean
		/** The rows are on their way (aria-busy on the layout). */
		busy?: boolean
		/** The settings panel docks beside the layout while it's open (`vm.settings`); false when the host shows it elsewhere (a page tab's popover). */
		settingsDocked?: boolean
		/** Drawn in place of the layout. */
		children?: Snippet
	} = $props()

	const Layout = $derived(layoutOf(vm.layout).component)
</script>

<Toolbar {vm} {views} {lead} {end} {settingsButton} {onnew} {newLabel} {searchPlaceholder} {toolbar} {tabs} {sidebarToggle} />
<div class="dv-body">
	<div class="dv-main">
		<div class="dv-layout" aria-busy={busy || undefined}>
			{#if children}{@render children()}{:else}{#key vm}<Layout {vm} />{/key}{/if}
		</div>
		<StatusBar {vm} />
	</div>
	{#if vm.settings && settingsDocked && vm.viewSettings}{#if toolbarPanels.current}<toolbarPanels.current.ViewSettings {vm} {views} />{:else}<SettingsWait />{/if}{/if}
</div>

<style>
	/* The layout and its status line, with the settings panel docked at their end. */
	.dv-body {
		position: relative;
		display: flex;
		flex: 1;
		min-height: 0;
	}
	.dv-main {
		display: flex;
		flex-direction: column;
		flex: 1;
		min-width: 0;
	}
	/* On a phone the settings panel takes the view's place under the toolbar. */
	:global([data-stacked]) .dv-body > :global(.dv-settings) {
		position: absolute;
		inset: 0;
		z-index: 6;
		width: auto;
		border-inline-start: 0;
		/* The list's edges (ListPane: a 16px gutter and 12px in each row), so the panel lines up with the rows it covers. */
		--dv-settings-gutter: var(--parasol-space-4);
		--dv-settings-pad: var(--parasol-space-3);
	}
	.dv-layout {
		position: relative;
		flex: 1;
		min-height: 0;
	}
</style>
