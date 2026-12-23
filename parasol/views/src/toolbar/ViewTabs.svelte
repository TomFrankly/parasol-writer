<!--
  The view toolbar's tabs (design rule 100): the source's saved views by name, each with its
  own icon (ViewConfig.icon) or else its layout's, the current one selected, so they match the sidebar's list. Without saved views,
  the one view's tab. The view's menu opens from the view's own tab: a click on the view you're in
  (Enter or Space on it), or a right-click on any tab (which switches to that view first); a click
  on another view only switches to it. There's no separate chevron button. In the bar's narrowest
  form one button (the view's icon and a chevron) stands for the tabs, and its menu has both: every
  view, then the view's own items; with no room for + either (`foldAdd`), New view is in it too.
  The menu has Rename, Duplicate, Duplicate as (a copy with the same filters and
  sorts in another layout, named after that layout), the app's items (SavedViews' `menu`) and
  Delete (at once, with Undo in its toast), all in the one DropdownMenu.Content below. A view's layout is in its settings (Layout), not in this menu: it's
  part of how the view is set up, and changing it keeps the view's name. + adds a view, picking its
  layout.
  The menu acts on the view you're in and says so by name ("Rename “By status”"); Rename opens the
  view's settings with the caret in its name.
  When there's no room for every tab, the last ones fold into an "N more" menu (`fold` of them,
  from the bar's fit); picking one there puts it in the last tab's place, and that tab goes into
  the menu (design rule 105), so the view you're in always shows as a selected tab. Narrower
  still, all the tabs fold into that one button (`collapsed`).

  A view's count (SavedViews' `count`, the rows still to deal with) follows its name, muted, in its
  tab, the "N more" menu, the one button's menu and the `tabs={false}` name; with the labels hidden it's
  in the tab's tooltip.

  `tabs={false}`, for an app whose sidebar lists the views (rule 100): no tabs and no +, only the
  view you're in, its icon and name, as the button that opens its menu.

  Unsaved changes (SavedViews' `changed`, view-draft.ts): while the view's filters, sorts, grouping
  or layout differ from how it was saved, the view's menu adds Save as new view, which then opens
  the copy's name to rename it. Reset and Save are at the end of the filter bar under the toolbar
  (FilterChips), which shows while there are unsaved changes, so they never crowd a narrow bar.
-->
<script lang="ts">
	import { toolbarPanels } from '../host-later'
	import * as DropdownMenu from '@parasolui/ui/dropdown-menu'
	import { ParasolIcon } from '@parasolui/ui/icon'
	import { Button } from '@parasolui/ui/button'
	import { Skeleton } from '@parasolui/ui/skeleton'
	import { SegmentedControl, TabCount, shellTooltip, tabCountName, tabCountText } from '@parasolui/ui/desktop'
	import { tick, untrack } from 'svelte'
	import type { ViewConfig, ViewKind } from '../core/view'
	import type { IconName } from '@parasolui/ui/icon'
	import { LAYOUTS, layoutOf } from '../layouts'
	import type { SavedViews } from '../saved-views'
	import { deleteView } from '../delete-view.svelte'
	import type { ViewModel } from '../view-model.svelte'
	import { quiet, quietIcon } from '../parts/button-looks'

	let {
		vm,
		views,
		labels,
		collapsed,
		fold = 0,
		foldAdd = false,
		menu = $bindable(false),
		tabs = true,
	}: {
		vm: ViewModel
		views?: SavedViews
		labels: 'show' | 'hide'
		collapsed: boolean
		/** How many tabs don't fit: they go into the "N more" menu. */
		fold?: number
		/** No room for +: New view is in the one button's menu (with `collapsed`). */
		foldAdd?: boolean
		/** Whether the view's menu is open: the bar keeps its form meanwhile. */
		menu?: boolean
		/** The views as tabs (rule 100); false shows only the current view's name, for a sidebar that lists them. */
		tabs?: boolean
	} = $props()

	const list = $derived(views?.all.length ? views.all : [vm.view])
	const nameOf = (v: { name: string; kind: ViewKind }) => v.name || layoutOf(v.kind).label
	const iconOf = (v: { kind: ViewKind; icon?: string }): IconName => (v.icon as IconName | undefined) || layoutOf(v.kind).icon
	/** The view's count (SavedViews' `count`): a number, `wait` while it isn't known yet (null), or null for none. */
	const countOf = (v: ViewConfig): number | 'wait' | null => {
		const n = views?.count?.(v)
		if (n === null) return 'wait'
		return typeof n === 'number' && Number.isFinite(n) ? n : null
	}
	const counted = $derived(!!views?.count)
	/** The name with its count, as it's read ("Open, 2"): it holds the tab's visible text in order. Loading, only the name. */
	const spokenOf = (v: ViewConfig) => {
		const n = countOf(v)
		return tabCountName(nameOf(v), n === 'wait' ? null : n)
	}
	const optionOf = (v: ViewConfig) => {
		const n = countOf(v)
		// With the labels hidden the count goes with the name in the tooltip.
		return { value: v.id, label: nameOf(v), name: spokenOf(v), icon: iconOf(v), title: typeof n === 'number' && labels === 'hide' ? `${nameOf(v)} (${tabCountText(n)})` : undefined, count: n === 'wait' ? null : (n ?? undefined) }
	}

	/**
	 * The tabs' order on screen: the views' own order, except that a view picked from the "N more"
	 * menu has taken the last tab's place. Kept while the views stay, so the tab you swapped in
	 * doesn't jump back into the menu when you pick another one.
	 */
	let order = $state<string[]>([])
	const ids = $derived(list.map((v) => v.id))
	const known = $derived.by(() => {
		const kept = order.filter((id) => ids.includes(id))
		return [...kept, ...ids.filter((id) => !kept.includes(id))]
	})
	const room = $derived(collapsed ? known.length : Math.max(1, known.length - fold))
	/** The current view always has a tab: hidden, it takes the last shown tab's place (rule 105). */
	const shownOrder = $derived.by(() => {
		const cur = vm.view.id
		const at = known.indexOf(cur)
		if (at < room) return known
		const next = known.filter((id) => id !== cur)
		next.splice(room - 1, 0, cur)
		return next
	})
	/**
	 * Swaps are kept once a view has been picked from the "N more" menu. Before that they're passing
	 * (a narrow first paint, views still arriving) and keeping one would move a tab for good.
	 */
	let picked = false
	function pickHidden(id: string) {
		picked = true
		views?.select(id)
	}
	$effect(() => {
		const next = shownOrder
		if (!picked) return
		if (next.join('\u0000') !== untrack(() => order.join('\u0000'))) order = next
	})
	const byId = $derived(new Map(list.map((v) => [v.id, v])))
	const options = $derived(
		collapsed ? [] : shownOrder.slice(0, room).flatMap((id) => (byId.get(id) ? [optionOf(byId.get(id)!)] : [])),
	)
	const hidden = $derived(collapsed ? [] : shownOrder.slice(room).flatMap((id) => (byId.get(id) ? [byId.get(id)!] : [])))
	let box = $state<HTMLElement>()
	/** The tab the menu hangs from (with the tabs showing); otherwise it hangs from its own trigger. */
	let anchor = $state<HTMLElement | null>(null)
	/** The menu's own button (no tabs showing). Named as the anchor: it comes and goes with the bar's form, and the menu doesn't find one that came later by itself. */
	let button = $state<HTMLElement | null>(null)
	/** The menu opens from the tabs themselves, not a trigger of its own. */
	const fromTabs = $derived(tabs && !collapsed)
	const tabOf = (id: string) => box?.querySelector<HTMLElement>(`.parasol-seg-item[data-value="${CSS.escape(id)}"]`) ?? null
	/**
	 * A refit can swap the tabs for the one button, or back, while either has focus or the menu is
	 * open (picking a view changes what else is in the bar). The form coming in takes the focus the
	 * other one lost, and an open menu hangs from it.
	 */
	$effect.pre(() => {
		void collapsed
		if (!untrack(() => menu || !!box?.contains(document.activeElement))) return
		void tick().then(() => {
			if (fromTabs) anchor = tabOf(vm.view.id)
			if (menu || (document.activeElement && document.activeElement !== document.body)) return
			;(fromTabs ? anchor : box?.querySelector<HTMLElement>('[data-view-menu]'))?.focus({ preventScroll: true })
		})
	})
	/**
	 * A click on the view's tab while its menu is open shuts it: the press already shut it (a press
	 * outside the menu), so the click that follows mustn't open it again. A key's click (detail 0)
	 * always toggles.
	 */
	let shutAt = 0
	let wasOpen = false
	$effect(() => {
		if (wasOpen && !menu) shutAt = performance.now()
		wasOpen = menu
	})
	function reselect(el: HTMLElement, e?: MouseEvent) {
		if (!menu && e?.detail && performance.now() - shutAt < 500) return
		anchor = el
		menu = !menu
	}
	/** Opens the menu at a view's tab, switching to that view first (a right-click on another tab). */
	async function openAt(id: string) {
		if (id !== vm.view.id) {
			views?.select(id)
			await tick()
		}
		anchor = tabOf(vm.view.id)
		menu = true
	}
	/** What the menu closed to do in Customize view: rename (focus and select the name) or edit (the panel open, focus on its name). */
	let renaming: false | 'rename' | 'edit' = false
	/** Copy link to view: the app's own (`views.copyLink`), else the view's address with its sorts, group, filter and search. */
	function copyLink() {
		if (views?.copyLink) return views.copyLink(vm.view)
		const link = vm.linkOf?.()
		if (!link) return
		void navigator.clipboard?.writeText(link).then(
			() => vm.tell('Copied link to view', null),
			() => vm.tell("Couldn't copy the link", null),
		)
	}
	function rename() {
		renaming = 'rename'
		vm.panel = null
		vm.settings = 'root'
	}
	/** Edit view (Notion's): the view's settings, open on their first page. */
	function edit() {
		renaming = 'edit'
		vm.panel = null
		vm.settings = 'root'
	}
	function menuClosed(e: Event) {
		if (!renaming) {
			// Opened from a tab, focus goes back to the view's tab (there's no trigger to go back to).
			if (!fromTabs) return
			e.preventDefault()
			tabOf(vm.view.id)?.focus({ preventScroll: true })
			return
		}
		const select = renaming === 'rename'
		renaming = false
		e.preventDefault()
		// Once the settings panel's code is in and drawn (it may still be on its way).
		void toolbarPanels.load().then(() => tick(), () => tick()).then(() => {
			const name = document.querySelector<HTMLInputElement>('[data-testid="settings-name"]')
			name?.focus()
			if (select) name?.select()
		})
	}
	const addInMenu = $derived(collapsed && foldAdd && !!views?.add)
	const can = $derived({ duplicate: !!views?.duplicate, remove: !!views?.remove && list.length > 1 })
	/** The view's filters, sorts, grouping or layout differ from how it was saved. */
	const unsaved = $derived(!!views?.changed?.(vm.view))
	function saveAsNew() {
		views?.saveAsNew?.(vm.view)
		rename()
	}
	/** The view's tab is the menu's button: it says it opens one, and whether it's open. */
	function tabProps(o: { value: string }, on: boolean): Record<string, unknown> {
		const right = (e: MouseEvent) => {
			e.preventDefault()
			void openAt(o.value)
		}
		return on ? { 'aria-haspopup': 'menu', 'aria-expanded': menu, 'data-testid': 'view-options', oncontextmenu: right } : { oncontextmenu: right }
	}
</script>

<!-- A view's count: the number, or while it isn't known a placeholder as wide as two figures, so
     the tab is its width before the number arrives (the kit's TabCount, as a page's tabs count). -->
{#snippet countMark(n: number | 'wait' | null)}
	{#if n !== null}<TabCount count={n === 'wait' ? null : n} data-testid="view-count" />{/if}
{/snippet}

<!-- A tab with its count after the name (SavedViews' `count`). -->
{#snippet tabItem(o: { value: string; label: string; icon?: IconName; count?: number | null })}
	{#if o.icon}<ParasolIcon name={o.icon} class="parasol-seg-icon size-(--parasol-icon-md)" />{/if}
	<span class="parasol-seg-label">{o.label}</span>
	<!-- The space keeps the tab's text "Orders 2", so it matches its name "Orders, 2". -->
	{#if o.count !== undefined}{' '}<TabCount count={o.count} data-testid="view-count" />{/if}
{/snippet}

<!-- New view's choices: the layouts. -->
{#snippet layoutsToAdd()}
	{#each LAYOUTS as l (l.id)}
		<DropdownMenu.Item disabled={!vm.canShowAs(l.id)} onSelect={() => views?.add?.(l.id)} onpointerenter={l.preload} onfocus={l.preload}><ParasolIcon name={l.icon} />{l.label}</DropdownMenu.Item>
	{/each}
{/snippet}

<!-- A view in a menu: its icon, name and count. -->
{#snippet viewRow(v: ViewConfig)}
	{@const n = countOf(v)}
	<ParasolIcon name={iconOf(v)} /><DropdownMenu.ItemText text={nameOf(v)} />{#if typeof n === 'number'}<DropdownMenu.Shortcut data-testid="view-count">{n}</DropdownMenu.Shortcut>{:else if n === 'wait'}<DropdownMenu.Shortcut data-testid="view-count" data-wait><Skeleton class="dv-view-count-wait" /></DropdownMenu.Shortcut>{/if}
{/snippet}

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div
	bind:this={box}
	class="dv-view-tabs"
	data-testid="view-tabs"
	data-bulk-after
	oncontextmenu={(e) => {
		// A tab's own right-click opens its menu (tabProps); the narrow forms' buttons open the view's.
		if (e.defaultPrevented || !(e.target as HTMLElement).closest('[data-view-menu]')) return
		e.preventDefault()
		menu = true
	}}
>
	{#if fromTabs}
	<SegmentedControl label="Views" kind="tabs" value={vm.view.id} {options} {labels} onchange={(id) => id !== vm.view.id && views?.select(id)} onreselect={(_, el, e) => reselect(el, e)} optionProps={tabProps} item={counted ? tabItem : undefined} />
	{/if}
	{#if tabs && hidden.length}
		<DropdownMenu.Root>
			<DropdownMenu.Trigger>
				{#snippet child({ props })}
					<Button {...props} variant="ghost" size="sm" class={quiet} aria-label="{hidden.length} more views" data-testid="view-tabs-more" {@attach shellTooltip({ text: 'Views that don’t fit' })}>{hidden.length} more<ParasolIcon name="lucide:chevron-down" class="size-3 opacity-60" /></Button>
				{/snippet}
			</DropdownMenu.Trigger>
			<DropdownMenu.Content align="start" class="min-w-56">
				{#each hidden as v (v.id)}
					<DropdownMenu.Item onSelect={() => pickHidden(v.id)}>{@render viewRow(v)}</DropdownMenu.Item>
				{/each}
			</DropdownMenu.Content>
		</DropdownMenu.Root>
	{/if}
	<!-- The view's menu: its one list of items (Rename, Duplicate, Duplicate as, the app's, Delete); in the narrowest bar, under every view. -->
	<DropdownMenu.Root bind:open={menu}>
		{#if !fromTabs}
		<DropdownMenu.Trigger>
			{#snippet child({ props })}
				{#if tabs}
					<!-- The narrowest bar: one button for the tabs, whose menu lists the views over the view's own items. -->
					<Button bind:ref={button} {...props} variant="ghost" size="sm" class="gap-1 px-2 font-normal" aria-label="Views: {nameOf(vm.view)}" data-collapsed data-view-menu data-testid="view-options" {@attach shellTooltip(`Views: ${nameOf(vm.view)}`)}><ParasolIcon name={iconOf(vm.view)} class="size-4" /><ParasolIcon name="lucide:chevron-down" class="size-3 opacity-60" /></Button>
				{:else}
					<Button bind:ref={button} {...props} variant="ghost" size="sm" class={[quiet, 'dv-view-title']} aria-label={typeof countOf(vm.view) === 'number' ? `${spokenOf(vm.view)}, options` : `${nameOf(vm.view)} options`} data-view-menu data-testid="view-options" {@attach shellTooltip({ text: `Options for “${nameOf(vm.view)}”` })}><ParasolIcon name={iconOf(vm.view)} class="size-4" /><span class="dv-view-name" data-testid="view-title">{nameOf(vm.view)}</span>{@render countMark(countOf(vm.view))}<ParasolIcon name="lucide:chevron-down" class="size-3 opacity-60" /></Button>
				{/if}
			{/snippet}
		</DropdownMenu.Trigger>
		{/if}
		<DropdownMenu.Content align="start" class="min-w-56" customAnchor={fromTabs ? anchor : button} onCloseAutoFocus={menuClosed} data-testid="view-menu">
			{#if tabs && collapsed && (list.length > 1 || addInMenu)}
				{#if list.length > 1}
				<DropdownMenu.RadioGroup value={vm.view.id} onValueChange={(id) => id !== vm.view.id && views?.select(id)}>
					{#each list as v (v.id)}<DropdownMenu.RadioItem value={v.id} data-value={v.id}>{@render viewRow(v)}</DropdownMenu.RadioItem>{/each}
				</DropdownMenu.RadioGroup>
				{/if}
				{#if addInMenu}
					<DropdownMenu.Sub>
						<DropdownMenu.SubTrigger data-testid="view-add"><ParasolIcon name="lucide:plus" />New view</DropdownMenu.SubTrigger>
						<DropdownMenu.SubContent class="min-w-44">{@render layoutsToAdd()}</DropdownMenu.SubContent>
					</DropdownMenu.Sub>
				{/if}
				<DropdownMenu.Separator />
			{/if}
			{#if unsaved && views?.saveAsNew}<DropdownMenu.Item onSelect={saveAsNew} data-testid="view-save-as-new"><ParasolIcon name="lucide:copy-plus" />Save as new view</DropdownMenu.Item>{/if}
			<DropdownMenu.Item onSelect={edit} data-testid="view-edit"><ParasolIcon name="lucide:settings-2" />Edit view</DropdownMenu.Item>
			<DropdownMenu.Item onSelect={rename} data-testid="view-rename"><ParasolIcon name="lucide:pencil" /><DropdownMenu.ItemText before="Rename “" text={nameOf(vm.view)} after="”" /></DropdownMenu.Item>
			{#if views?.copyLink || vm.linkOf}<DropdownMenu.Item onSelect={copyLink} data-testid="view-copy-link"><ParasolIcon name="lucide:link" />Copy link to view</DropdownMenu.Item>{/if}
			{#if views?.duplicate}<DropdownMenu.Item onSelect={() => views.duplicate?.(vm.view)} data-testid="view-duplicate"><ParasolIcon name="lucide:copy" /><DropdownMenu.ItemText before="Duplicate “" text={nameOf(vm.view)} after="”" /></DropdownMenu.Item>{/if}
			{#if views?.duplicateAs}
				<DropdownMenu.Sub>
					<DropdownMenu.SubTrigger data-testid="view-duplicate-as"><ParasolIcon name="lucide:copy-plus" />Duplicate as</DropdownMenu.SubTrigger>
					<DropdownMenu.SubContent class="min-w-44">
						{#each LAYOUTS as l (l.id)}
							<DropdownMenu.Item disabled={!vm.canShowAs(l.id)} onSelect={() => views.duplicateAs?.(vm.view, l.id)} onpointerenter={l.preload} onfocus={l.preload} data-testid="view-duplicate-as-{l.id}"><ParasolIcon name={l.icon} />{l.label}</DropdownMenu.Item>
						{/each}
					</DropdownMenu.SubContent>
				</DropdownMenu.Sub>
			{/if}
			{#each views?.menu?.(vm.view) ?? [] as item (item.id)}<DropdownMenu.Item disabled={item.disabled} onSelect={item.run} data-testid="view-menu-{item.id}">{#if item.icon}<ParasolIcon name={item.icon as IconName} />{/if}<DropdownMenu.ItemText text={item.label} /></DropdownMenu.Item>{/each}
			{#if views?.remove}<DropdownMenu.Item variant="destructive" disabled={!can.remove} onSelect={() => deleteView(views, vm.view, vm.toaster, true)} data-testid="view-delete"><ParasolIcon name="lucide:trash-2" /><DropdownMenu.ItemText before="Delete “" text={nameOf(vm.view)} after="”" /></DropdownMenu.Item>{/if}
		</DropdownMenu.Content>
	</DropdownMenu.Root>
	{#if tabs && views?.add && !addInMenu}
		<DropdownMenu.Root>
			<DropdownMenu.Trigger>
				{#snippet child({ props })}
					<Button {...props} variant="ghost" size="icon-sm" class={quietIcon} aria-label="New view" data-testid="view-add" {@attach shellTooltip({ text: 'New view' })}><ParasolIcon name="lucide:plus" class="size-4" /></Button>
				{/snippet}
			</DropdownMenu.Trigger>
			<DropdownMenu.Content align="start" class="min-w-48">
				<DropdownMenu.Label>New view</DropdownMenu.Label>
				{@render layoutsToAdd()}
			</DropdownMenu.Content>
		</DropdownMenu.Root>
	{/if}
</div>

<style>
	/* A view's icon in its tab at the toolbar's icon size (16px, as Notion's view tabs), not a switcher's 12px:
	   it tells views apart at a glance. */
	.dv-view-tabs :global(.parasol-seg-icon) {
		width: var(--parasol-icon-md);
		height: var(--parasol-icon-md);
	}
	.dv-view-tabs {
		display: flex;
		align-items: center;
		gap: var(--parasol-space-0-5);
		min-width: 0;
	}
	/* The view's name stays whole while there's room and ends in … when there isn't. */
	.dv-view-tabs :global(.dv-view-title) {
		min-width: 0;
	}
	/* A count still loading in a menu row: two figures' room, at the figures' height (TabCount's in a tab). */
	:global([data-wait]:has(> .dv-view-count-wait)) {
		display: inline-flex;
		align-items: center;
	}
	:global(.dv-view-count-wait) {
		width: 2ch;
		height: 0.75em;
	}
	.dv-view-name {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		font-weight: 600;
	}
</style>
