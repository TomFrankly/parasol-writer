<!--
  Over any view: the views' tabs at the start (ViewTabs: the source's saved views, design rule 100;
  a view's layout is in its settings; a click on the view you're in opens its menu); at the end
  Filter and Sort as icon-only buttons with their name in the kit tooltip, hidden rows, search,
  Settings (the view's settings panel, docked at its end: ViewSettings, which holds the layout,
  Properties and Group) and the ⋯ menu, drawn only when the app put something in it (more-items.ts).
  Properties and Group have no
  buttons of their own: asked for elsewhere (vm.panel 'fields' or 'group'), they
  open on their page in Settings. When it's narrow,
  labels go and icons stay; it never wraps to a second line. It is one Tab stop for its buttons
  (rovingToolbar, flourish 115): ← → move between them and Tab comes back to the last one used.
  Under 440px of its own width an open search doesn't fit in it: the magnifier opens a search row
  under the bar instead (× or Esc closes it). Unsaved view changes show the filter bar under it
  (FilterChips) with Reset and Save at its end, never in the bar.

  `toolbar="compact"` is the bar for one fixed view in an app that lists its views elsewhere (a
  support desk's inbox, whose sidebar holds the views): no tabs, panel buttons or ⋯ menu, only
  `lead` (the view's name), search, Settings (where Properties, Filter, Sort and Group live, with
  the rules and sorts counted on its button), ⋯ when it has items, and the app's `end` and New.
  With `tabs` it has the views' tabs as well, after `lead`: they fold as the full bar's do (into
  "N more", then one menu), before anything else in it gets smaller.
  A view with hidden rows shows their count on an eye button, whose menu shows them or unhides them all.
-->
<script lang="ts">
	import * as DropdownMenu from '@parasolui/ui/dropdown-menu'
	import { ParasolIcon } from '@parasolui/ui/icon'
	import { NumberRoll } from '@parasolui/ui/number-roll'
	import { Button } from '@parasolui/ui/button'
	import { SearchField, SidebarToggle, shellTooltip } from '@parasolui/ui/desktop'
	import { onMount, tick, untrack, type Snippet } from 'svelte'
	import { barEdges, fitBar, refitBar, rovingToolbar } from '@parasolui/ui/toolbar'
	import { addAdvancedFilter, addFilter, filterCount, type ViewKind } from '../core/view'
	import { viewport } from '@parasolui/ui/viewport'
	import { moreGroups } from './more-items'
	import type { Field } from '../core/model'
	import FilterBarButton from './FilterBarButton.svelte'
	import { ADVANCED, filterChoices, type FilterChoice } from './bar-choices'
	import { allRows } from '../core/query'
	import type { SavedViews } from '../saved-views'
	import ViewTabs from './ViewTabs.svelte'
	import type { Panel, ViewModel } from '../view-model.svelte'
	import { quiet, quietIcon } from '../parts/button-looks'
	import PanelButton from './PanelButton.svelte'
	import PanelWait from './PanelWait.svelte'
	import BulkBar from '../parts/BulkBar.svelte'
	import { toolbarPanels, uploadChecks } from '../host-later'
	import { reloadPage, reloadSays } from '@parasolui/ui/lazy'
	import FilterChips from './FilterChips.svelte'
	// The kinds alone up front; the checks (take, with DOMPurify) come with the first file picked.
	import { acceptOf } from '@parasolui/uploads/kinds'
	import type { UploadRule } from '@parasolui/uploads/take'

	/**
	 * The layouts the selection bar shows over: only a table. Every other layout acts
	 * on its selected items from their right-click menu (RowActions), which has the bar's actions.
	 */
	const BULK = new Set<ViewKind>(['table'])

	let {
		vm,
		views,
		lead,
		end,
		settingsButton,
		onnew,
		newLabel = 'New',
		searchPlaceholder,
		toolbar = 'full',
		tabs,
		sidebarToggle = true,
	}: {
		vm: ViewModel
		views?: SavedViews
		/** Drawn before the views' tabs: the phone's sidebar button. */
		lead?: Snippet
		/** Drawn at the bar's end, after ⋯ (an app's own buttons: Upload). */
		end?: Snippet
		/** Drawn in place of the Settings button: the app's own (a short panel of its own, which can open the full one with `vm.settings`). */
		settingsButton?: Snippet
		/** The bar's New button, last in it (Notion's): the app's own way to add one (a dialog). Without it there's no button. */
		onnew?: () => void
		/** New's label, its tooltip once the bar is narrow and it is an icon. */
		newLabel?: string
		/** The search field's placeholder, and the search button's tooltip: what it finds ('Find rows'). */
		searchPlaceholder?: string
		/** `full`: the views' tabs, the panel buttons and ⋯. `compact`: only `lead`, search and Settings (which holds the panels and counts the rules), then ⋯, `end` and New. */
		toolbar?: 'full' | 'compact'
		/** The views as tabs (rule 100; on by default in the full bar, off in the compact one); false for an app whose sidebar lists them: the current view's name only (the full bar), nothing (the compact one). `'none'`: nothing in either bar (the app draws its own switcher). */
		tabs?: boolean | 'none'
		/** The button that shows a hidden sidebar (only while it's hidden, in a DesktopShell); false when the app has its own. */
		sidebarToggle?: boolean
	} = $props()
	const compact = $derived(toolbar === 'compact')
	/** The views' tabs: the full bar's unless turned off, the compact bar's only when asked for. */
	const showTabs = $derived(tabs === 'none' ? false : (tabs ?? !compact))
	/** The views' part of the bar (their tabs, or the view's name): none when the app draws its own switcher. */
	const viewsPart = $derived(tabs !== 'none' && (!compact || showTabs))

	/**
	 * The bar takes the largest form that fits its own width (rule 58, the kit's fitBar): 0 full
	 * labels on the views' tabs (Filter and Sort are always icon-only); 1 icons only and a shorter search; 2 a shorter search still; 3 the views' tabs
	 * become a menu; 4 Filter and Sort fold into one button; 5 New view (+) goes into the views' menu.
	 */
	let fit = $state(0)
	/**
	 * Before any of those, the views' tabs that don't fit fold one by one into their "N more" menu
	 * (rule 105), so the first `tabsToFold` fits only fold tabs; `step` is the ladder above, after them.
	 */
	const tabsToFold = $derived(!showTabs ? 0 : Math.max(0, (views?.all.length ?? 1) - 1))
	const fold = $derived(Math.min(fit, tabsToFold))
	const step = $derived(Math.max(0, fit - tabsToFold))
	/**
	 * The views' one button (step 3 on) has its menu open: trying a larger form would take the rows
	 * out from under the focus, so the bar keeps this form or a smaller one until the menu closes.
	 */
	let viewMenu = $state(false)
	const held = $derived(viewMenu && step >= 3)
	$effect(() => {
		if (!held) untrack(() => refitBar(bar))
	})
	const labels = $derived<'show' | 'hide'>(step >= 1 ? 'hide' : 'show')
	const folded = $derived(step >= 4)
	const ruleCount = $derived(filterCount(vm.view, vm.source.fields, vm.kinds))
	/**
	 * Each badge counts one thing, as Notion's do: Filter its rules, Sort its sorts. Folded into one
	 * button, the badge is the rules and sorts together. Group and Properties say what they're set to
	 * in Settings ("Status", "4 shown").
	 */
	const counted = $derived(ruleCount + vm.view.sorts.length)
	const hiddenRows = $derived(vm.view.hiddenRows.length)
	const findLabel = $derived(searchPlaceholder ?? `Find ${vm.words.rows}`)
	const unhideAll = $derived(hiddenRows === 1 ? `Unhide the hidden ${vm.words.row}` : `Unhide all ${hiddenRows} ${vm.words.rows}`)
	const showHiddenLabel = $derived(hiddenRows === 1 ? `Show the hidden ${vm.words.row}` : `Show the ${hiddenRows} hidden ${vm.words.rows}`)
	const more = $derived(moreGroups({ more: vm.more, view: vm.view, paged: vm.paged, canImport: !!vm.source.addRow && vm.source.can.edit, canEdit: vm.source.can.edit, phone: viewport.phone, trash: !!vm.source.trashed }))

	let file = $state<HTMLInputElement>()
	let bar = $state<HTMLElement>()
	/**
	 * Two or more rows are selected in a table: the selection bar (BulkBar) shows
	 * over the tools. One selected row (a click that closed its page leaves it marked, an arrow key,
	 * a single ticked checkbox) shows no bar: its actions are in its right-click menu and its keys,
	 * and the bar coming up on every click was noise.
	 */
	const bulk = $derived(!!bar && BULK.has(vm.view.kind) && vm.sel.rows.length > 1 && !vm.sel.size)
	const panels = $derived(toolbarPanels.current)
	/** Settles once the settings panel's code is in and it has drawn. */
	const settingsDrawn = () => toolbarPanels.load().then(() => tick(), () => tick())
	let search = $state<SearchField>()
	let searchOpen = $state(false)
	/**
	 * Under this width (the bar's own, not the window's) an open search has no room in the bar: the
	 * tools there at their smallest (the view's name or its tabs' menu, the folded panels, Settings,
	 * ⋯, an app's end and New) leave less than the field's narrowest form. So the magnifier opens a
	 * search row of its own under the bar instead, the pane's full width.
	 */
	const SEARCH_ROW_BELOW = 440
	let barWidth = $state(0)
	const searchRow = $derived(barWidth > 0 && barWidth < SEARCH_ROW_BELOW)
	/** The row shows while it's open or holds a search (as the collapsible field stays open with text). */
	const rowShown = $derived(searchRow && (searchOpen || !!vm.view.search))
	let rowSearch = $state<SearchField>()
	let searchButton = $state<HTMLElement | null>(null)
	const rowId = `dv-search-row-${Math.random().toString(36).slice(2, 8)}`
	/** Tracks the bar's width for `searchRow`. */
	function measure(el: HTMLElement) {
		if (typeof ResizeObserver === 'undefined') return
		const ro = new ResizeObserver(() => (barWidth = el.clientWidth))
		ro.observe(el)
		barWidth = el.clientWidth
		return () => ro.disconnect()
	}
	async function openRow() {
		searchOpen = true
		await tick()
		rowSearch?.focus()
	}
	/** Closes the row and ends the search (closed, it couldn't show what it's searching for); focus goes back to the magnifier. */
	async function closeRow() {
		vm.view.search = ''
		searchOpen = false
		await tick()
		searchButton?.focus()
	}
	function rowKeys(e: KeyboardEvent) {
		// The field's own Esc clears its text first; on an empty field it comes here and closes the row.
		if (e.key !== 'Escape' || e.isComposing || e.defaultPrevented) return
		e.preventDefault()
		e.stopPropagation()
		void closeRow()
	}
	// vm.focusSearch (an app's `/`): opens the field (or the row) and puts the caret in it.
	let asked = untrack(() => vm.searchAsked)
	$effect(() => {
		const n = vm.searchAsked
		if (n === asked) return
		asked = n
		untrack(() => (searchRow ? openRow() : search?.focus()))
	})
	// The kit's icons draw a moment after mount (Iconify), widening the bar's parts; fit again once
	// they're in, before the first frame. With the panels icon-only, the full form nearly fits, so
	// that frame could otherwise show it overflowing.
	onMount(() => {
		tick().then(() => refitBar(bar))
	})
	/** Safe for spreadsheets, on each time a view opens. */
	let safeCSV = $state(true)
	function download() {
		const a = document.createElement('a')
		a.href = URL.createObjectURL(new Blob([vm.exportCSV({ safe: safeCSV })], { type: 'text/csv' }))
		a.download = `${vm.view.name || 'view'}.csv`
		a.click()
		URL.revokeObjectURL(a.href)
		vm.tell(`Exported ${allRows(vm.result).length} ${vm.words.rows}`, null)
	}
	/** A CSV to import, checked by @parasolui/uploads. */
	const CSV: UploadRule = { kinds: [{ id: 'csv', label: 'CSV files', types: ['text/plain'], extensions: ['csv', 'tsv', 'txt'], maxBytes: 50_000_000, accept: ['.csv', 'text/csv'] }], maxFiles: 1 }
	async function picked() {
		const chosen = file?.files?.[0]
		// Cleared now, so picking the same file again is a new pick.
		if (file) file.value = ''
		if (chosen) await importFile(chosen)
	}
	/** Checks `chosen` and imports it. If the checks don't load, a toast keeps the file, with Try again. */
	async function importFile(chosen: File): Promise<void> {
		const take = await uploadChecks.load().catch((): null => null)
		if (!take) {
			const action = uploadChecks.reload ? { label: 'Reload', onClick: (): void => void reloadPage({ toaster: vm.toaster }) } : { label: 'Try again', onClick: (): void => void importFile(chosen) }
			vm.toaster?.error(`${chosen.name} wasn't imported`, { description: uploadChecks.reload ? reloadSays() : "The import didn't load.", action })
			return
		}
		const { file: f, rejected } = await take.takeFile([chosen], CSV)
		const message = take.rejectionMessage(rejected)
		if (message) vm.tell(message, null)
		if (f) vm.importCSV(await f.text())
	}

	/** Opens a panel from the folded menu, once the menu has closed and let go of the focus. */
	const later = (panel: Exclude<Panel, null>) => setTimeout(() => (vm.panel = panel), 0)

	/**
	 * Properties and Group live in Settings (no buttons of their own): a call for either panel (an
	 * app's command, an older caller) opens Settings on its page, focus on its first control.
	 */
	$effect(() => {
		const p = vm.panel
		if (p !== 'fields' && p !== 'group') return
		untrack(() => {
			vm.panel = null
			vm.settings = p === 'group' && !vm.canGroup ? 'root' : p
			void settingsDrawn().then(() => document.querySelector<HTMLElement>('[data-testid="settings-panel"] .dv-settings-body :is(button, input, [tabindex="0"])')?.focus())
		})
	})

	/**
	 * The filter bar (FilterChips), Notion's: shut when a view opens (open while it has quick
	 * filters, which the app pinned there); Filter and Sort show and hide it once the view has
	 * filters or sorts, and before that list the properties to add one. Without `filterBar` they
	 * open their panels instead; a compact bar has no such buttons and shows it while there are rules.
	 */
	const barMode = $derived(vm.filterBar && !compact)
	const barHas = $derived(vm.view.filters.length > 0 || vm.view.sorts.length > 0 || !!vm.view.quickFilters?.length)
	/**
	 * The view differs from how it was saved (SavedViews' `changed`): the filter bar shows, whether
	 * or not it was open, with Reset and Save at its end; saved or reset, it goes back to how it was
	 * (vm.bar is left alone). A compact bar has no view menu, so no Reset or Save either.
	 */
	const unsaved = $derived(!compact && !!views?.changed?.(vm.view) && !!(views.revert || views.save))
	// With viewSettings off the app owns the view's rules, so no bar shows them to change.
	const barShows = $derived(vm.viewSettings && (unsaved || (vm.filterBar && (compact ? vm.view.filters.length > 0 || !!vm.view.quickFilters?.length || !!(vm.scopeChip?.label && vm.view.scope?.length) : vm.bar && barHas))))
	let filterPick = $state(false)
	let sortPick = $state(false)
	let shownView = ''
	$effect(() => {
		const id = vm.view.id
		if (id === shownView) return
		shownView = id
		untrack(() => (vm.bar = !!vm.view.quickFilters?.length))
	})
	$effect(() => {
		if (!barHas) untrack(() => (vm.bar = false))
	})
	// A column's Filter, the folded menu and F ask for a panel (vm.panel): with the bar, it shows
	// (F opens its + Filter), or with nothing in it yet the button's list opens.
	$effect(() => {
		const p = vm.panel
		if (!barMode || (p !== 'filter' && p !== 'sort')) return
		untrack(() => {
			vm.panel = null
			const asked = vm.filterAsked
			vm.filterAsked = false
			if (barHas) {
				vm.bar = true
				if (asked) vm.barOpens = 'add'
				return
			}
			// Once the key or menu that asked has let go of the focus, as the Filter panel's list does.
			void tick().then(() =>
				requestAnimationFrame(() => {
					if (p === 'filter') filterPick = true
					else sortPick = true
				}),
			)
		})
	})
	const sortable = $derived(vm.source.fields.filter((f) => vm.canSortBy(f)))
	function addFirstFilter(c: FilterChoice) {
		const f = c === ADVANCED ? vm.source.fields.find((x) => vm.canFilterBy(x)) : c
		if (!f) return
		if (c === ADVANCED) vm.barOpens = addAdvancedFilter(vm.view, f, vm.kinds).id
		else addFilter(vm.view, f as Field, undefined, vm.kinds)
		vm.bar = true
	}
	function addFirstSort(f: Field) {
		vm.view.sorts.push({ field: f.id, dir: 'asc' })
		vm.bar = true
		vm.barOpens = 'sort'
	}
	/** Opens or shuts the view's settings panel; opened, focus goes to its first row. */
	function toggleSettings() {
		vm.panel = null
		vm.settings = vm.settings ? null : 'root'
		// Focus goes in once the panel's code is in and drawn (the placeholder has nothing to focus).
		if (vm.settings) void settingsDrawn().then(() => document.querySelector<HTMLElement>('[data-testid="settings-panel"] [data-settings-row]')?.focus())
	}
</script>

<!-- Hidden rows: their count on an eye button whose menu shows them (a checkbox, so it stays open) or unhides them all. -->
{#snippet hiddenMenu()}
	<DropdownMenu.Root>
		<DropdownMenu.Trigger>
			{#snippet child({ props })}
				<Button {...props} variant="ghost" size="sm" class={[quiet, vm.view.showHidden && 'text-primary hover:text-primary']} data-testid="show-hidden" aria-label="{hiddenRows} hidden {vm.words.rows}" {@attach shellTooltip({ text: `Hidden ${vm.words.rows}` })}>
					<ParasolIcon name="lucide:eye-off" class="size-4" /><span class="tabular-nums">{hiddenRows}</span>
				</Button>
			{/snippet}
		</DropdownMenu.Trigger>
		<DropdownMenu.Content align="end" class="min-w-52">
			<DropdownMenu.CheckboxItem checked={vm.view.showHidden} onCheckedChange={(v) => (vm.view.showHidden = v)} data-testid="show-hidden-rows">{showHiddenLabel}</DropdownMenu.CheckboxItem>
			<DropdownMenu.Separator />
			<DropdownMenu.Item onSelect={() => vm.unhide([...vm.view.hiddenRows])} data-testid="unhide-all"><ParasolIcon name="lucide:eye" />{unhideAll}</DropdownMenu.Item>
		</DropdownMenu.Content>
	</DropdownMenu.Root>
{/snippet}

<!-- One Tab stop for the buttons (rule 30, rovingToolbar): ← → move between them; the views' tabs and the search field keep their own stops and keys. -->
<div class="dv-toolbar" role="toolbar" aria-label="View" bind:this={bar} {@attach measure} {@attach rovingToolbar()} data-step={step} data-fold={fold || undefined} data-bulk={bulk || undefined} data-compact={compact || undefined} data-testid="toolbar" {@attach barEdges()} {@attach fitBar({ get steps() { return 4 + (showTabs && views?.add ? 1 : 0) + tabsToFold }, step: () => fit, set: (n) => (fit = n), min: () => (held ? fit : 0) })}>
	<!-- A hidden sidebar's button (only while it's hidden, in a DesktopShell). -->
	{#if sidebarToggle}<SidebarToggle />{/if}
	{#if lead}<div class="dv-lead">{@render lead()}</div>{/if}
	{#if viewsPart}<ViewTabs {vm} {views} {labels} {fold} tabs={showTabs} collapsed={step >= 3} foldAdd={step >= 5} bind:menu={viewMenu} />{/if}
	<div class="dv-end">
	{#if compact}
		{#if hiddenRows}{@render hiddenMenu()}{/if}
	{:else}
	<div class="dv-fold">
		{#if folded && vm.viewSettings}
			<!-- The smallest form: one button lists Filter and Sort; each still opens from here (its own button is folded away under this one). -->
			<DropdownMenu.Root>
				<DropdownMenu.Trigger>
					{#snippet child({ props })}
						<Button {...props} variant="ghost" size="sm" class={[quiet, counted > 0 && 'text-primary hover:text-primary']} aria-label="Filter and sort" data-testid="view-settings" {@attach shellTooltip({ text: 'Filter and sort' })}><ParasolIcon name="lucide:list-filter" class="size-4" />{#if counted}<span class="font-semibold tabular-nums"><NumberRoll value={counted} /></span>{/if}</Button>
					{/snippet}
				</DropdownMenu.Trigger>
				<DropdownMenu.Content align="end" class="min-w-52">
					<DropdownMenu.Item onSelect={() => later('filter')}><ParasolIcon name="lucide:list-filter" />Filter{#if ruleCount}<DropdownMenu.Shortcut>{ruleCount}</DropdownMenu.Shortcut>{/if}</DropdownMenu.Item>
					<DropdownMenu.Item onSelect={() => later('sort')}><ParasolIcon name="lucide:arrow-down-up" />Sort{#if vm.view.sorts.length}<DropdownMenu.Shortcut>{vm.view.sorts.length}</DropdownMenu.Shortcut>{/if}</DropdownMenu.Item>
					{#if hiddenRows}
						<DropdownMenu.Separator />
						<DropdownMenu.CheckboxItem checked={vm.view.showHidden} onCheckedChange={(v) => (vm.view.showHidden = v)}>{showHiddenLabel}</DropdownMenu.CheckboxItem>
						<DropdownMenu.Item onSelect={() => vm.unhide([...vm.view.hiddenRows])}><ParasolIcon name="lucide:eye" />{unhideAll}</DropdownMenu.Item>
					{/if}
				</DropdownMenu.Content>
			</DropdownMenu.Root>
		{/if}
	<div class="dv-tools" class:folded>
		{#if !vm.viewSettings}
			<!-- ViewHost's viewSettings is off: the app sets the view up, so there's no Filter or Sort. -->
		{:else if barMode}
			<FilterBarButton {vm} icon="lucide:list-filter" label="Filter" count={ruleCount} keys="F" testid="panel-filter" has={barHas} bind:open={filterPick} items={filterChoices(vm, true)} key={(c) => (c === ADVANCED ? c : c.id)} name={(c) => (c === ADVANCED ? 'Add advanced filter' : c.name)} itemIcon={(c) => (c === ADVANCED ? 'lucide:plus' : vm.icon(c))} onSelect={addFirstFilter} itemTestid={(c) => (c === ADVANCED ? 'filter-pick-advanced' : `filter-pick-${c.id}`)} />
			<FilterBarButton {vm} icon="lucide:arrow-down-up" label="Sort" count={vm.view.sorts.length} testid="panel-sort" has={barHas} bind:open={sortPick} items={sortable} key={(f) => f.id} name={(f) => f.name} itemIcon={vm.icon} onSelect={addFirstSort} itemTestid={(f) => `sort-pick-${f.id}`} />
		{:else}
			<PanelButton {vm} id="filter" icon="lucide:list-filter" label="Filter" count={ruleCount} keys="F" width="w-96">{#if panels}<panels.FilterPanel {vm} {views} />{:else}<PanelWait label="Filter" />{/if}</PanelButton>
			<PanelButton {vm} id="sort" icon="lucide:arrow-down-up" label="Sort" count={vm.view.sorts.length} width="w-80">{#if panels}<panels.SortPanel {vm} {views} />{:else}<PanelWait label="Sort" />{/if}</PanelButton>
		{/if}
		{#if hiddenRows}{@render hiddenMenu()}{/if}
	</div>
	</div>
	{/if}
		<!-- Search is the magnifier until it's used (rule 101): it eases open to a bare field, so the bar stays calm. -->
		{#if vm.canSearch && searchRow}
			<!-- Narrow: the magnifier opens the search row under the bar (and closes it). -->
			<Button bind:ref={searchButton} variant="ghost" size="icon-sm" class={[quietIcon, !!vm.view.search && 'text-primary hover:text-primary']} aria-label="Search this view" aria-expanded={rowShown} aria-controls={rowShown ? rowId : undefined} onclick={() => (rowShown ? closeRow() : openRow())} data-testid="search-button" {@attach shellTooltip({ text: rowShown ? 'Close search' : findLabel })}><ParasolIcon name="lucide:search" class="size-4" /></Button>
		{:else if vm.canSearch}<div class={['dv-search', (searchOpen || !!vm.view.search) && 'open', (searchOpen || !!vm.view.search) && (step >= 2 ? 'w-28' : step >= 1 ? 'w-36' : 'w-48')]}><SearchField collapsible bind:this={search} bind:open={searchOpen} bind:value={vm.view.search} placeholder={findLabel} label="Search this view" testid="search-button" /></div>{/if}
		{#if !vm.viewSettings}
			<!-- No Settings either (ViewHost's viewSettings). -->
		{:else if settingsButton}
			{@render settingsButton()}
		{:else if compact}
			<!-- Compact: Settings holds the panels, so it counts the rules and sorts and takes the colour while any are on, as the folded button does. -->
			<Button variant="ghost" size={counted ? 'sm' : 'icon-sm'} class={[counted ? quiet : quietIcon, (vm.settings || counted > 0 || !!vm.view.group) && 'text-primary hover:text-primary', 'dv-settings']} aria-label="Settings" aria-pressed={!!vm.settings} onclick={toggleSettings} data-testid="settings-toggle" {@attach shellTooltip({ text: vm.settings ? 'Close settings' : `Layout, ${vm.words.properties}, filter, sort and group` })}><ParasolIcon name="lucide:settings-2" class="size-4" />{#if counted}<span class="font-semibold tabular-nums" data-testid="settings-count"><NumberRoll value={counted} /></span>{/if}</Button>
		{:else}
		<Button variant="ghost" size="icon-sm" class={[quietIcon, vm.settings && 'text-primary hover:text-primary']} aria-label="Settings" aria-pressed={!!vm.settings} onclick={toggleSettings} data-testid="settings-toggle" {@attach shellTooltip({ text: vm.settings ? 'Close settings' : `Layout, ${vm.words.properties} and group` })}><ParasolIcon name="lucide:settings-2" class="size-4" /></Button>
		{/if}
		<!-- The app's items only (more-items.ts); with none, no button. Undo and Redo are ⌘Z and ⇧⌘Z, in the menu only on a phone. -->
		{#if more.length}
		<DropdownMenu.Root>
			<DropdownMenu.Trigger>
				{#snippet child({ props })}
					<Button {...props} variant="ghost" size="icon-sm" class={quietIcon} aria-label="More" data-testid="view-more" {@attach shellTooltip({ text: 'More' })}><ParasolIcon name="lucide:ellipsis" class="size-4" /></Button>
				{/snippet}
			</DropdownMenu.Trigger>
			<DropdownMenu.Content align="end" class="min-w-48">
				{#each more as group, i (i)}
					{#if i}<DropdownMenu.Separator />{/if}
					{#each group as m (m.kind === 'app' ? `app-${m.item.id}` : m.kind)}
						{#if m.kind === 'undo'}<DropdownMenu.Item disabled={!vm.canUndo} onSelect={() => vm.undo()} data-testid="view-undo"><ParasolIcon name="lucide:undo-2" />Undo</DropdownMenu.Item>
						{:else if m.kind === 'redo'}<DropdownMenu.Item disabled={!vm.canRedo} onSelect={() => vm.redo()} data-testid="view-redo"><ParasolIcon name="lucide:redo-2" />Redo</DropdownMenu.Item>
						{:else if m.kind === 'export-csv'}<DropdownMenu.Item onSelect={download} data-testid="export-csv"><ParasolIcon name="lucide:download" />Export as CSV</DropdownMenu.Item>
							<DropdownMenu.CheckboxItem bind:checked={safeCSV} indicator="switch" data-testid="export-csv-safe" {@attach shellTooltip({ text: 'Text that starts with =, +, - or @ is exported with an apostrophe before it, so a spreadsheet doesn’t run it as a formula' })}><ParasolIcon name="lucide:file-check" />Safe for spreadsheets</DropdownMenu.CheckboxItem>
						{:else if m.kind === 'trash'}<DropdownMenu.Item onSelect={() => (vm.trashOpen = true)} data-testid="view-trash"><ParasolIcon name="lucide:trash-2" />Trash</DropdownMenu.Item>
						{:else if m.kind === 'import-csv'}<DropdownMenu.Item onSelect={() => file?.click()} data-testid="import-csv"><ParasolIcon name="lucide:upload" />Import CSV…</DropdownMenu.Item>
						{:else}<DropdownMenu.Item disabled={m.item.disabled} onSelect={m.item.run} data-testid="view-more-{m.item.id}">{#if m.item.icon}<ParasolIcon name={m.item.icon} />{/if}<DropdownMenu.ItemText text={m.item.label} />{#if m.item.keys}<DropdownMenu.Shortcut keys={m.item.keys} />{/if}</DropdownMenu.Item>{/if}
					{/each}
				{/each}
			</DropdownMenu.Content>
		</DropdownMenu.Root>
		{/if}
		{#if end}<div class="dv-lead">{@render end()}</div>{/if}
		{#if onnew}
			<!-- Its word while there's room, then its icon with the word in the tooltip (the bar never wraps). -->
			<Button variant="default" size={labels === 'hide' ? 'icon-sm' : 'sm'} class="dv-new" aria-label={labels === 'hide' ? newLabel : undefined} onclick={onnew} data-testid="view-new" {@attach shellTooltip(labels === 'hide' ? { text: newLabel } : null)}><ParasolIcon name="lucide:plus" class="size-4" />{#if labels !== 'hide'}{newLabel}{/if}</Button>
		{/if}
	</div>
	{#if more.some((g) => g.some((m) => m.kind === 'import-csv'))}<input bind:this={file} type="file" class="hidden" accept={acceptOf(CSV.kinds)} onchange={picked} tabindex="-1" aria-hidden="true" data-testid="csv-file" />{/if}
</div>
<!-- A narrow bar's search, in a row of its own under it: the pane's full width, × or Esc on an empty field closes it. -->
{#if rowShown}
	<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
	<div class="dv-search-row" id={rowId} role="search" data-testid="search-row" onkeydown={rowKeys}>
		<SearchField bind:this={rowSearch} bind:value={vm.view.search} placeholder={findLabel} label="Search this view" />
		<Button variant="ghost" size="icon-sm" class={quietIcon} aria-label="Close search" onclick={closeRow} data-testid="search-row-close" {@attach shellTooltip({ text: 'Close search', keys: 'esc' })}><ParasolIcon name="lucide:x" class="size-4" /></Button>
	</div>
{/if}
<!-- The view's sorts and filters as chips, in a row of their own under the bar (it never wraps). -->
{#if barShows}<FilterChips {vm} {views} {unsaved} />{/if}
<!-- Only in a table (every other layout acts on selected items from their right-click menu). Outside the toolbar, so the toolbar's own fitting never measures it. -->
{#if bulk && bar}<BulkBar {vm} toolbar={bar} />{/if}

<style>
	.dv-lead {
		display: flex;
		flex: none;
		align-items: center;
	}
	/* Compact: the lead is the view's name, which shortens (its own ellipsis) before the tools would leave the bar. */
	.dv-toolbar[data-compact] > .dv-lead {
		flex: 0 1 auto;
		min-width: 0;
		overflow: hidden;
	}
	.dv-toolbar {
		display: flex;
		align-items: center;
		gap: var(--parasol-space-2);
		/* A pane's top bar: the same height as every other pane's (design rule 90). */
		height: calc(var(--parasol-control-h-md) + var(--parasol-inset));
		/* Every control in the bar is one height, the icon buttons' (rule 101): tabs, search, menus. */
		--parasol-bar-control-h: var(--parasol-finger, var(--parasol-space-7)); /* the icon buttons' size-7; under a finger, its target */
		/* The bar gutter where one is set (a DesktopShell page), less what its first and last controls'
		   padding hangs out (barEdges), so its glyphs line up with the page's other bars. */
		padding-block: 0;
		padding-inline: calc(var(--parasol-bar-gutter, var(--parasol-space-3)) - var(--parasol-bar-hang-start, 0px)) calc(var(--parasol-bar-gutter, var(--parasol-space-3)) - var(--parasol-bar-hang-end, 0px));
		border-bottom: 1px solid var(--border-subtle);
		min-width: 0;
		overflow: hidden;
	}
	/* A phone under a finger: the targets touch, so they all fit. */
	@media (pointer: coarse) {
		:global([data-phone]) .dv-toolbar {
			gap: 0;
		}
	}
	.dv-toolbar :global(button) {
		min-height: var(--parasol-bar-control-h);
		min-width: var(--parasol-finger, 0px);
	}
	/* Nothing in the bar shrinks under its neighbour: the bar picks smaller forms instead (rule 58). */
	.dv-tools {
		display: flex;
		align-items: center;
		gap: var(--parasol-space-0-5);
		flex-shrink: 0;
	}
	.dv-fold {
		position: relative;
		display: flex;
		align-items: center;
		flex-shrink: 0;
	}
	/* Folded, the panels' own buttons sit unseen under the one button, so each panel still opens from there. */
	/* Icon-only, the panel buttons are square like the ⋯ button (28 × 28); a count widens them. */
	.dv-tools > :global(button) {
		min-width: var(--parasol-bar-control-h);
		padding-inline: var(--parasol-space-1);
	}
	.dv-tools.folded {
		position: absolute;
		inset: 0;
		overflow: hidden;
		visibility: hidden;
	}
	/* The selection bar sits over the tools (BulkBar): they step aside, so none shows around it, and
	   keep room for the bar's smallest form, so the tabs fold before the bar would run past the end. */
	.dv-toolbar[data-bulk] .dv-end {
		visibility: hidden;
		min-width: var(--dv-bulk-least, 0px);
	}
	.dv-end {
		display: flex;
		align-items: center;
		gap: var(--parasol-space-0-5);
		margin-inline-start: auto;
		flex-shrink: 0;
	}
	.dv-toolbar :global(.dv-settings) {
		min-width: var(--parasol-bar-control-h);
		padding-inline: var(--parasol-space-1);
	}
	.dv-toolbar :global(.dv-new) {
		flex: none;
		margin-inline-start: var(--parasol-space-1);
	}
	/* Under the bar, the pane's width: the field fills it, Close at its end. */
	.dv-search-row {
		display: flex;
		flex: none;
		align-items: center;
		gap: var(--parasol-space-1);
		--parasol-bar-control-h: var(--parasol-finger, var(--parasol-space-7));
		padding: var(--parasol-space-1-5) var(--parasol-bar-gutter, var(--parasol-space-3));
		border-bottom: 1px solid var(--border-subtle);
		min-width: 0;
		& > :global(.parasol-search) {
			flex: 1;
			min-width: 0;
		}
	}
	.dv-search {
		flex: none;
		&.open {
			margin-inline: var(--parasol-space-1);
		}
	}
</style>
