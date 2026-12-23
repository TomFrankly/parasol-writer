<!--
  The view's settings, titled Customize view, docked at the view's end beside the layout (ClickUp's
  Customize view, Notion's View settings): every setting of the view in one place, so each change lands in the
  view beside it. Its first page has the view's icon and name and a row per part that drills in: Layout
  (the layout and its own options), Properties, Filter, Sort and Group, each showing what it's set
  to. Properties and Group are only here (the toolbar has no buttons for them); Filter and Sort are
  the toolbar's own panels, so a setting is the same control from either place. Every layout has
  every row: which properties show (and in what order) is kept per layout (ViewConfig.layouts).
  The toolbar's Settings button opens and shuts it; Esc goes back a page, then shuts it.

  `embedded` draws it inside something else (a page tab's popover in Customize layout, Notion's
  View settings under a tab): no border of its own, as tall as its page. `name` takes the place of
  the view's name field (the tab's icon and name), and `extra` adds rows after the settings (the
  tab's own actions). ViewHost's `settingsDocked={false}` keeps it from docking beside the view too.
-->
<script lang="ts">
	import { tick, type Snippet } from 'svelte'
	import { ParasolIcon } from '@parasolui/ui/icon'
	import type { IconName } from '@parasolui/ui/icon'
	import { Button } from '@parasolui/ui/button'
	import { Input } from '@parasolui/ui/input'
	import { EditableIcon } from '@parasolui/ui/icon-picker'
	import { iconSources, iconText } from '@parasolui/ui/icon-value'
	import { settingRows, shellTooltip } from '@parasolui/ui/desktop'
	import { barEdges } from '@parasolui/ui/toolbar'
	import { listFade } from '@parasolui/ui/list'
	import { filterCount } from '../core/view'
	import { layoutOf } from '../layouts'
	import type { SettingsPage, ViewModel } from '../view-model.svelte'
	import type { SavedViews } from '../saved-views'
	import { quietIcon } from '../parts/button-looks'
	import { PAGED_OFF } from '../sources/paged.svelte'
	import FieldsPanel from './FieldsPanel.svelte'
	import FilterPanel from './FilterPanel.svelte'
	import SortPanel from './SortPanel.svelte'
	import GroupPanel from './GroupPanel.svelte'
	import LayoutOptions from './LayoutOptions.svelte'
	import PropertyEditor from '../parts/PropertyEditor.svelte'

	let {
		vm,
		views,
		embedded = false,
		name,
		extra,
	}: {
		vm: ViewModel
		views?: SavedViews
		/** Inside a popover or panel of the host's: no border, as tall as its page. */
		embedded?: boolean
		/** In place of the view's name field on the first page. */
		name?: Snippet
		/** More rows after the settings on the first page. */
		extra?: Snippet
	} = $props()

	const page = $derived(vm.settings ?? 'root')
	/** A view's icon is an icon from a set (ViewConfig.icon is an Iconify name the tabs draw), the one-colour sets and Iconify's search: no Recent, Emoji, pictures or Upload, and no Colour (the name doesn't keep it). */
	const viewIconSources = iconSources().filter((s) => !s.pixelArt && (s.color || s.id === 'iconify'))
	const layout = $derived(layoutOf(vm.view.kind))
	const shownCount = $derived(vm.fields.length)
	const sortText = $derived.by(() => {
		const [first, ...rest] = vm.view.sorts
		const f = first && vm.field(first.field)
		return f ? f.name + (rest.length ? ` +${rest.length}` : '') : 'None'
	})
	const groupText = $derived((vm.view.group && vm.field(vm.view.group.field)?.name) || 'None')
	const ruleCount = $derived(filterCount(vm.view, vm.source.fields, vm.kinds))
	const filterText = $derived(ruleCount ? `${ruleCount} ${ruleCount === 1 ? 'rule' : 'rules'}` : 'None')

	/** `off`: why the row can't be opened (it stays, so the setting is still found here). */
	type Row = { id: Exclude<SettingsPage, 'root'>; label: string; icon: IconName; value: string; off?: string }
	const rows = $derived<Row[]>([
		{ id: 'layout', label: 'Layout', icon: layout.icon, value: layout.label },
		{ id: 'fields', label: vm.words.Properties, icon: 'lucide:list', value: `${shownCount} shown` },
		{ id: 'filter', label: 'Filter', icon: 'lucide:list-filter', value: filterText },
		{ id: 'sort', label: 'Sort', icon: 'lucide:arrow-down-up', value: sortText },
		// A paged source can't group (it holds only the rows near the screen): the row stays, off, and says why.
		{ id: 'group', label: 'Group', icon: 'lucide:group', value: vm.canGroup ? groupText : 'Off', off: vm.canGroup ? undefined : PAGED_OFF },
	])
	const title = $derived(page === 'root' ? 'Customize view' : page === 'layout' ? `${layout.label} settings` : page === 'property' ? `Edit ${vm.words.property}` : rows.find((r) => r.id === page)?.label)
	/** Where Back (and Esc) goes: a property's page goes back to Properties. */
	const up = $derived<SettingsPage>(page === 'property' ? 'fields' : 'root')

	let box = $state<HTMLElement>()
	/** Goes to a page, focus on its first control (or back on the row it came from). */
	async function go(to: SettingsPage) {
		const from = page
		vm.settings = to
		await tick()
		const el =
			to === 'root'
				? box?.querySelector<HTMLElement>(`[data-settings-row="${from}"]`)
				: from === 'property' && to === 'fields' && vm.settingsField
					? box?.querySelector<HTMLElement>(`[data-testid="field-edit-${CSS.escape(vm.settingsField)}"]`)
					: box?.querySelector<HTMLElement>('.dv-settings-body :is(button, input, [tabindex="0"])')
		el?.focus()
	}
	function shut() {
		vm.settings = null
		vm.root?.focus({ preventScroll: true })
	}
	function onkeydown(e: KeyboardEvent) {
		if (e.key !== 'Escape' || e.defaultPrevented) return
		e.preventDefault()
		e.stopPropagation()
		if (page === 'root') shut()
		else go(up)
	}
</script>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<aside class="dv-settings" class:embedded bind:this={box} aria-label="Customize view" data-testid="settings-panel" {onkeydown}>
	<header class="dv-settings-head" {@attach barEdges()}>
		{#if page !== 'root'}
			<Button variant="ghost" size="icon-sm" class={quietIcon} aria-label="Back" onclick={() => go(up)} data-testid="settings-back" {@attach shellTooltip({ text: 'Back (Esc)' })}><ParasolIcon name="lucide:chevron-left" class="size-4" /></Button>
		{/if}
		<h2 class="dv-settings-title">{title}</h2>
		<Button variant="ghost" size="icon-sm" class={quietIcon} aria-label="Close settings" onclick={shut} data-testid="settings-close" {@attach shellTooltip({ text: page === 'root' ? 'Close (Esc)' : 'Close' })}><ParasolIcon name="lucide:x" class="size-4" /></Button>
	</header>
	<div class="dv-settings-body parasol-scroll-inset" class:fill={page === 'fields'} {@attach settingRows()} {@attach listFade()}>
		{#if page === 'root'}
			<div class="dv-settings-name">
				{#if name}{@render name()}{:else}
					<!-- The view's icon beside its name (Notion's): unset, its layout's; Remove goes back to that. -->
					<span class="dv-settings-iconbox">
						<EditableIcon value={vm.view.icon || layout.icon} onchange={(v) => (vm.view.icon = v ? iconText(v) : undefined)} sources={viewIconSources} upload={false} colors={false} size="1rem" label="View icon" tip="Change icon" data-testid="settings-icon" />
					</span>
					<Input class="h-8 flex-1" value={vm.view.name} placeholder={layout.label} aria-label="View name" onchange={(e) => (vm.view.name = e.currentTarget.value.trim())} data-testid="settings-name" />
				{/if}
			</div>
			<nav class="dv-settings-rows" aria-label="Settings">
				{#each rows as r (r.id)}
					<button type="button" class="dv-settings-row" class:off={!!r.off} aria-disabled={r.off ? 'true' : undefined} onclick={() => !r.off && go(r.id)} data-settings-row={r.id} data-testid="settings-{r.id}" {@attach shellTooltip(r.off ? { text: r.off } : null)}>
						<ParasolIcon name={r.icon} class="size-4 shrink-0 text-muted-foreground" />
						<span class="dv-settings-label">{r.label}</span>
						<span class="dv-settings-value">{r.value}</span>
						<ParasolIcon name="lucide:chevron-right" class="size-3.5 shrink-0 text-muted-foreground" />
					</button>
				{/each}
			</nav>
			{@render extra?.()}
		{:else if page === 'layout'}
			<LayoutOptions {vm} />
		{:else if page === 'fields'}
			<FieldsPanel {vm} fill />
		{:else if page === 'filter'}
			<FilterPanel {vm} {views} />
		{:else if page === 'sort'}
			<SortPanel {vm} {views} />
		{:else if page === 'group' && vm.canGroup}
			<GroupPanel {vm} />
		{:else if page === 'property' && vm.settingsField && vm.field(vm.settingsField)}
			<div class="dv-settings-prop"><PropertyEditor {vm} field={vm.settingsField} ondone={() => go('fields')} /></div>
		{:else if page === 'property'}
			<FieldsPanel {vm} fill />
		{/if}
	</div>
</aside>

<style>
	.dv-settings {
		display: flex;
		flex-direction: column;
		width: 20rem;
		max-width: 100%;
		min-height: 0;
		flex: none;
		border-inline-start: 1px solid var(--border);
		background: var(--background);
		/* Its edges: the rows' gutter, a row's side padding, and where the title and name field start.
		   ViewBody sets them to the list's when the panel takes the view's place (stacked), so the
		   panel's text starts where the rows' titles did. */
		/* Docked: a 12px gutter, so the name row's boxes and the rows' hover stand clear of the pane's edge. */
		--g: var(--dv-settings-gutter, var(--parasol-space-3));
		--p: var(--dv-settings-pad, var(--parasol-space-1-5));
		/* Where every page's text starts and ends: the first page's rows' icons and chevrons. */
		--dv-settings-inset: calc(var(--g) + var(--p));
		/* Where the head's Close ends: on the toolbar's end (the bar gutter, or a toolbar's own 12px). */
		--dv-settings-end: var(--parasol-bar-gutter, var(--parasol-space-3));
	}
	/* In a host's popover: its own edge is the popover's; the drill-in pages that fill (Properties)
	   get a height to fill. */
	.dv-settings.embedded {
		/* In a popover, its own padding is the gutter. */
		--g: var(--dv-settings-gutter, var(--parasol-space-1-5));
		/* No toolbar beside it: Close ends with the pages. */
		--dv-settings-end: var(--dv-settings-inset);
		width: 100%;
		border-inline-start: none;
		background: transparent;
	}
	.dv-settings.embedded:has(.dv-settings-body.fill) {
		height: min(28rem, 70vh);
	}
	.dv-settings-head {
		/* bar-ok: the panel's own top bar, a pane's height (rule 90). */
		display: flex;
		align-items: center;
		gap: var(--parasol-space-1);
		height: calc(var(--parasol-control-h-md) + var(--parasol-inset));
		/* A bar (barEdges): Back's and Close's icons, not their buttons, sit on its edges, so the title
		   or Back starts where the page's text does and Close ends where the toolbar's last icon does. */
		--parasol-bar-gutter: var(--dv-settings-end);
		padding: 0 calc(var(--dv-settings-end) - var(--parasol-bar-hang-end, 0px)) 0 calc(var(--dv-settings-inset) - var(--parasol-bar-hang-start, 0px));
		flex: none;
	}
	.dv-settings-title {
		flex: 1;
		min-width: 0;
		margin: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		font-size: var(--parasol-type-body);
		font-weight: var(--parasol-font-weight-semibold);
	}
	.dv-settings-body {
		flex: 1;
		min-height: 0;
		overflow: clip auto;
		overscroll-behavior-y: none;
	}
	.dv-settings-body.fill {
		display: flex;
		flex-direction: column;
		overflow: hidden;
	}
	/* The name's row keeps the page's inset on both sides: the icon's box starts where the rows' icons
	   do (Layout, Filter…) and the field ends where their chevrons do. */
	.dv-settings-name {
		display: flex;
		align-items: center;
		gap: var(--parasol-space-1-5);
		padding: var(--parasol-space-1) var(--dv-settings-inset) var(--parasol-space-2);
	}
	.dv-settings-iconbox {
		display: inline-grid;
		flex: none;
		place-items: center;
		width: 2rem;
		height: 2rem;
		/* The name field's own box: its border, radius and fill (Input). */
		border: 1px solid var(--input);
		border-radius: var(--radius-lg, var(--parasol-radius-8));
		background: var(--color-parasol-field-bg);
	}
	@media (hover: hover) {
		.dv-settings-iconbox:hover {
			border-color: var(--input-hover);
		}
	}
	/* Every page keeps the first page's edges. The panels' own padding is a popover's; here their text
	   (a label, a search field, a rule's card) starts and ends on the inset, and a list of rows with a
	   hover fill (Properties) has its rows' boxes where the first page's rows have theirs. */
	.dv-settings-body :global(:is(.dvp-panel-head, .dvp-panel-body)) {
		padding-inline: var(--dv-settings-inset);
	}
	/* The foot and the tabs are bars (barEdges): a ghost button's or a tab's icon and label, not its
	   fill, sit on the inset. */
	.dv-settings-body :global(:is(.dvp-panel-foot, .dv-tabs)) {
		--parasol-bar-gutter: var(--dv-settings-inset);
		padding-inline: calc(var(--dv-settings-inset) - var(--parasol-bar-hang-start, 0px)) calc(var(--dv-settings-inset) - var(--parasol-bar-hang-end, 0px));
	}
	.dv-settings-body :global(.dvp-panel-empty) {
		padding-inline: 0;
	}
	.dv-settings-body :global(.dv-fields) {
		padding-inline: var(--g);
	}
	/* A property's type icon (or the grip in its place) and eye (or lock) icons, not their boxes, on the
	   inset, as the first page's rows' icons and chevrons are: each box is wider than its 14px icon by
	   the room around it. */
	.dv-settings-body :global(.dv-fields .dv-field) {
		padding-inline: calc(var(--p) - (var(--parasol-space-5) - 0.875rem) / 2) calc(var(--p) - (var(--parasol-space-6) - 0.875rem) / 2);
	}
	/* Shown and Hidden on the inset, and Hide all's label (an xs ghost button's) ending on it. */
	.dv-settings-body :global(.dv-fields .dv-head) {
		padding-inline: var(--p) calc(var(--p) - var(--parasol-space-2));
	}
	/* A popover's foot is ruled off from its list; here the page goes on below it, so a rule would
	   cut it in two. */
	.dv-settings-body :global(.dvp-panel-foot) {
		border-top: 0;
	}
	.dv-settings-iconbox :global(.parasol-editable-icon) {
		width: 100%;
		height: 100%;
	}
	.dv-settings-prop {
		padding: 0 var(--dv-settings-inset) var(--parasol-space-3);
	}
	.dv-settings-rows {
		display: flex;
		flex-direction: column;
		padding: 0 var(--g) var(--parasol-space-2);
	}
	.dv-settings-row {
		display: flex;
		align-items: center;
		gap: var(--parasol-space-2);
		height: var(--parasol-space-8);
		padding: 0 var(--p);
		border-radius: var(--parasol-radius-6);
		font-size: var(--parasol-type-body);
		text-align: start;
	}
	@media (hover: hover) {
		.dv-settings-row:hover:not(.off) {
			background: var(--accent);
		}
	}
	.dv-settings-row.off {
		cursor: default;
		opacity: 0.5;
	}
	.dv-settings-row:focus-visible {
		outline: var(--parasol-focus-ring-width) solid var(--parasol-focus-ring-color);
		outline-offset: -2px;
	}
	.dv-settings-label {
		flex: 1;
		min-width: 0;
	}
	.dv-settings-value {
		min-width: 0;
		max-width: 50%;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		/* What the row is set to ("9 shown", "None"): a role quieter than the row's name, so the name reads first. */
		color: var(--subtle-foreground);
	}
</style>
