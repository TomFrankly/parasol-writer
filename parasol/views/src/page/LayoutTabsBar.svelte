<!--
  A page's tabs while its layout is edited in place (Customize layout, page/layout.ts): the tab bar
  shows even with only Content, with + at its end to add a relation as a tab. Tabs drag to reorder
  (the kit's drag: a ghost and a line where it lands, Esc to cancel); Move left and Move right in a
  tab's settings, or ⌥← ⌥→ on a focused tab, do the same from the keyboard.

  Clicking a tab shows it and opens its settings in one popover under it (Notion's View settings):
  a square icon button (the kit's IconPicker, the app's icon sources) beside the tab's name, then
  for a relation tab its view's own settings (ViewSettings: Layout, Properties, Filter, Sort, Group,
  each drilling in within the popover), then Set as default, Move left, Move right and Delete tab.
  The view's settings are the tab's view model's (`viewOf`, the shown relation tab's), so its
  toolbar's Settings button opens this popover too (the host turns its docked panel off).

  Looks like the kit's tab switcher (SegmentedControl): same height, padding, radius and chosen
  fill. It never wraps: past the bar's width it scrolls sideways, fading at the cut edge.
-->
<script lang="ts">
	import { tick, untrack, type Snippet } from 'svelte'
	import { ParasolIcon } from '@parasolui/ui/icon'
	import { Button } from '@parasolui/ui/button'
	import { Input } from '@parasolui/ui/input'
	import * as DropdownMenu from '@parasolui/ui/dropdown-menu'
	import * as Popover from '@parasolui/ui/popover'
	import { EditableIcon, Icon } from '@parasolui/ui/icon-picker'
	import { iconText } from '@parasolui/ui/icon-value'
	import { TabCount, shellTooltip, tabCount, type TabCountValue } from '@parasolui/ui/desktop'
	import { dragFrom, dropIndex, dropLine, liftGhost, LIFTED } from '@parasolui/ui/drag'
	import { stripFadeMask, scrollEdges, wheelSideways } from '@parasolui/ui/tab-strip'
	import type { Field } from '../core/model'
	import type { ViewModel } from '../view-model.svelte'
	import ViewSettings from '../toolbar/ViewSettings.svelte'
	import { quietIcon } from '../parts/button-looks'
	import { addTab, defaultTab, editTab, hiddenTabs, moveTabBefore, removeTab, setDefaultTab, shownTabs, tabCandidates, MAX_TABS, type PageLayout, type ShownTab } from './layout'
	import { firstTabView } from './tab-view.svelte'

	let {
		layout,
		onchange,
		fields,
		value,
		onselect,
		related,
		iconOf,
		canOpen,
		count,
		viewOf,
		end,
		menu = $bindable(null),
	}: {
		/** The draft. */
		layout: PageLayout
		/** Gets the new draft after each change. */
		onchange: (layout: PageLayout) => void
		/** The database's properties. */
		fields: Field[]
		/** The tab showing. */
		value: string
		/** Gets the id of the tab clicked, to show it. */
		onselect: (id: string) => void
		/** A relation's database's properties (a new tab's first view). */
		related?: (field: Field) => Field[]
		/** A relation tab's icon when it has none of its own (its database's). */
		iconOf?: (field: Field) => string | undefined
		/** Whether this person can open what a relation points at (one they can't isn't offered). */
		canOpen?: (field: Field) => boolean
		/** A number after a tab's name (its related rows), null while it isn't known yet (as PageTabs'). */
		count?: (tab: ShownTab) => TabCountValue
		/** The shown relation tab's view model, for its settings in the popover. */
		viewOf?: (tab: string) => ViewModel | null | undefined
		/** Drawn after the tabs (a relation tab's view toolbar). */
		end?: Snippet
		/**
		 * The tab whose settings popover is open. Bind it: the host keeps it, so the popover stays
		 * open when picking a tab redraws the page's body (and this bar) for a relation tab.
		 */
		menu?: string | null
	} = $props()

	const opts = $derived({ canOpen, iconOf })
	const tabs = $derived(shownTabs(layout, fields, opts))
	const first = $derived(defaultTab(layout))
	const candidates = $derived(tabCandidates(layout, fields).filter((f) => !canOpen || canOpen(f)))
	const hidden = $derived(hiddenTabs(layout))
	const full = $derived(layout.tabs.length >= MAX_TABS)

	// ---------------------------------------------------------------------------------------------
	// The popover: one tab's at a time. A relation tab's view settings are its view model's
	// (`vm.settings` is the page it shows), so the view's own Settings button opens it too.

	/** The view model the open popover last set up. */
	let synced: ViewModel | null = null
	const vmFor = $derived(menu ? (viewOf?.(menu) ?? null) : null)
	function setMenu(id: string | null) {
		const was = menu
		if (was && was !== id) {
			const vm = viewOf?.(was)
			if (vm?.settings) vm.settings = null
		}
		synced = null
		menu = id
		if (id && id !== value) onselect(id)
	}
	// Opened: its view's settings start on their first page. Shut from inside (its ×, Esc): the popover goes.
	$effect(() => {
		const vm = vmFor
		if (!vm) return
		const page = vm.settings
		untrack(() => {
			if (synced !== vm) {
				synced = vm
				if (!page) vm.settings = 'root'
			} else if (page === null) menu = null
		})
	})
	// The shown tab's view opened its settings itself (its toolbar's Settings button): here, under the tab.
	$effect(() => {
		const vm = viewOf?.(value)
		const page = vm?.settings
		untrack(() => {
			if (page && vm && menu !== value) {
				menu = value
				synced = vm
			}
		})
	})

	const raw = (id: string) => layout.tabs.find((t) => t.id === id)
	const edit = (id: string, patch: Parameters<typeof editTab>[2]) => onchange(editTab(layout, id, patch))
	function nudge(id: string, by: -1 | 1) {
		const at = tabs.findIndex((t) => t.id === id)
		const other = tabs[at + by]
		if (!other) return
		onchange(moveTabBefore(layout, id, by < 0 ? other.id : (tabs[at + 2]?.id ?? null)))
	}
	/** A tab added opens its settings at once, to name it (the + menu's focus stays put, not back on +). */
	let added = false
	function add(f: Field) {
		const r = addTab(layout, f, firstTabView(f, related?.(f) ?? []))
		onchange(r.layout)
		setMenu(r.id)
		added = true
	}
	function closed(e: Event) {
		if (added) e.preventDefault()
		added = false
	}
	function remove(id: string) {
		setMenu(null)
		if (value === id) onselect(tabs.find((t) => t.id !== id)?.id ?? 'content')
		onchange(removeTab(layout, id))
	}

	// ---------------------------------------------------------------------------------------------
	// Drag to reorder, among the tabs shown.

	let bar = $state<HTMLElement>()
	function grab(e: PointerEvent, id: string) {
		if (e.button !== 0) return
		const el = e.currentTarget as HTMLElement
		let ghost: ReturnType<typeof liftGhost> | null = null
		let line: ReturnType<typeof dropLine> | null = null
		let before: string | null | undefined
		const others = () => [...(bar?.querySelectorAll<HTMLElement>('[data-layout-tab]') ?? [])].filter((x) => x !== el)
		dragFrom(e, {
			scroller: bar,
			start: () => {
				setMenu(null)
				ghost = liftGhost([el], e, { axis: 'x' })
				line = dropLine(el)
				el.classList.add(LIFTED)
			},
			move: (ev) => {
				ghost?.move(ev)
				const els = others()
				if (!els.length) return
				const at = dropIndex(els, ev.clientX, 'x')
				before = els[at]?.dataset.layoutTab ?? null
				const r = (els[at] ?? els[at - 1]).getBoundingClientRect()
				line?.show({ x: at < els.length ? r.left - 3 : r.right + 1, y: r.top, w: 2, h: r.height })
			},
			end: (dragged, _ev, cancelled) => {
				el.classList.remove(LIFTED)
				line?.remove()
				const ok = dragged && !cancelled && before !== undefined
				ghost?.drop(ok ? () => bar?.querySelector(`[data-layout-tab="${CSS.escape(id)}"]`) : 'start')
				if (ok) onchange(moveTabBefore(layout, id, before ?? null))
			},
		})
	}
	function key(e: KeyboardEvent, id: string) {
		if (!e.altKey || e.metaKey || e.ctrlKey || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return
		e.preventDefault()
		nudge(id, e.key === 'ArrowLeft' ? -1 : 1)
		void tick().then(() => bar?.querySelector<HTMLElement>(`[data-layout-tab="${CSS.escape(id)}"]`)?.focus())
	}

	// No scroll bar: a fade at the side that has more.
	let edges = $state({ start: false, end: false })
	$effect(() => {
		if (!bar) return
		const el = bar
		const ro = new ResizeObserver(() => (edges = scrollEdges(el)))
		ro.observe(el)
		return () => ro.disconnect()
	})
	$effect(() => {
		void tabs.length
		if (bar) edges = scrollEdges(bar)
	})
</script>

<div class="dv-ltabs-row" data-testid="page-tabs" data-editing>
	<!-- svelte-ignore a11y_no_static_element_interactions -->
	<div
		class="dv-ltabs"
		role="toolbar"
		aria-label="Page tabs"
		bind:this={bar}
		style:mask-image={stripFadeMask(edges)}
		style:-webkit-mask-image={stripFadeMask(edges)}
		onscroll={() => bar && (edges = scrollEdges(bar))}
		onwheel={(e) => bar && wheelSideways(e, bar)}
	>
		{#each tabs as t, i (t.id)}
			{@const n = tabCount(count?.(t))}
			<Popover.Root bind:open={() => menu === t.id, (o) => (o ? setMenu(t.id) : menu === t.id && setMenu(null))}>
				<Popover.Trigger>
					{#snippet child({ props })}
						<button
							{...props}
							type="button"
							class="dv-ltab"
							class:on={t.id === value}
							data-layout-tab={t.id}
							data-testid="layout-tab-{t.id}"
							aria-label="{t.name} tab"
							aria-current={t.id === value ? 'page' : undefined}
							aria-keyshortcuts="Alt+ArrowLeft Alt+ArrowRight"
							onpointerdown={(e) => grab(e, t.id)}
							onkeydown={(e) => key(e, t.id)}
							onclick={() => setMenu(menu === t.id ? null : t.id)}
							{@attach shellTooltip({ text: 'Drag to move · click for settings' })}
						>
							<Icon value={t.icon} size="0.875rem" /><span class="dv-ltab-label" data-testid="page-tab-{t.id}">{t.name}</span>
							{#if n !== undefined}<TabCount count={n} data-testid="page-tab-count-{t.id}" />{/if}
							{#if t.id === first}<span class="dv-ltab-default" role="img" aria-label="Default tab" data-testid="layout-tab-default"></span>{/if}
							<ParasolIcon name="lucide:chevron-down" class="size-3 opacity-60" />
						</button>
					{/snippet}
				</Popover.Trigger>
				<Popover.Content align="start" class="w-80 gap-0 p-0" aria-label="{t.name} tab settings" data-testid="layout-tab-settings">
					{@render settings(t, i)}
				</Popover.Content>
			</Popover.Root>
		{/each}
		<DropdownMenu.Root>
			<DropdownMenu.Trigger>
				{#snippet child({ props })}
					<Button {...props} variant="ghost" size="icon-sm" class={quietIcon} aria-label="Add a tab" disabled={full} data-testid="layout-add-tab" {@attach shellTooltip({ text: full ? `A page has at most ${MAX_TABS} tabs` : 'Add a tab' })}><ParasolIcon name="lucide:plus" /></Button>
				{/snippet}
			</DropdownMenu.Trigger>
			<DropdownMenu.Content align="start" class="min-w-64" onCloseAutoFocus={closed}>
				<DropdownMenu.Label>Add a tab</DropdownMenu.Label>
				{#each candidates as f (f.id)}
					<DropdownMenu.Item onSelect={() => add(f)} data-testid="layout-add-{f.id}"><Icon value={iconOf?.(f) ?? 'lucide:arrow-up-right'} size="1rem" /><DropdownMenu.ItemText text={f.name} /></DropdownMenu.Item>
				{/each}
				{#each hidden as t (t.id)}
					<DropdownMenu.Item onSelect={() => edit(t.id, { hidden: false })} data-testid="layout-show-{t.id}"><ParasolIcon name="lucide:eye" /><DropdownMenu.ItemText before="Show " text={t.name || (t.kind === 'content' ? 'Content' : (fields.find((f) => f.id === t.field)?.name ?? 'tab'))} /></DropdownMenu.Item>
				{/each}
				{#if !candidates.length && !hidden.length}
					<p class="dv-ltabs-note">Every relation already has a tab.</p>
				{/if}
				<p class="dv-ltabs-note">A tab lists the pages this one links to through a relation, as a view.</p>
			</DropdownMenu.Content>
		</DropdownMenu.Root>
	</div>
	{#if end}<span class="dv-ltabs-end">{@render end()}</span>{/if}
</div>

{#snippet settings(t: ShownTab, i: number)}
	{@const lt = raw(t.id)}
	{@const vm = t.kind === 'relation' ? vmFor : null}
	{#snippet name()}
		<div class="dv-ltab-name">
			<span class="dv-ltab-iconbox">
				<EditableIcon value={t.icon} onchange={(v) => edit(t.id, { icon: v ? iconText(v) : undefined })} size="1rem" label="{t.name} tab icon" tip="Change icon" data-testid="layout-tab-icon" />
			</span>
			<Input class="h-8 flex-1" value={lt?.name ?? ''} placeholder={t.kind === 'content' ? 'Content' : (t.field?.name ?? 'Tab')} aria-label="Tab name" data-testid="layout-tab-name" onchange={(e: Event) => edit(t.id, { name: (e.currentTarget as HTMLInputElement).value.trim().slice(0, 200) })} />
		</div>
	{/snippet}
	{#snippet rows()}
		<div class="dv-ltab-rows" role="group" aria-label="Tab">
			<div class="dv-ltab-sep" role="separator"></div>
			<button type="button" class="dv-ltab-row" disabled={t.id === first} onclick={() => onchange(setDefaultTab(layout, t.id))} data-testid="layout-tab-default-set">
				<ParasolIcon name="lucide:star" class="size-4 shrink-0 text-muted-foreground" /><span class="dv-ltab-row-label">{t.id === first ? 'Default tab' : 'Set as default'}</span>{#if t.id === first}<ParasolIcon name="lucide:check" class="size-4 text-muted-foreground" />{/if}
			</button>
			<button type="button" class="dv-ltab-row" disabled={i === 0} onclick={() => nudge(t.id, -1)} data-testid="layout-tab-left">
				<ParasolIcon name="lucide:arrow-left" class="size-4 shrink-0 text-muted-foreground" /><span class="dv-ltab-row-label">Move left</span>
			</button>
			<button type="button" class="dv-ltab-row" disabled={i === tabs.length - 1} onclick={() => nudge(t.id, 1)} data-testid="layout-tab-right">
				<ParasolIcon name="lucide:arrow-right" class="size-4 shrink-0 text-muted-foreground" /><span class="dv-ltab-row-label">Move right</span>
			</button>
			{#if t.kind === 'relation'}
				<button type="button" class="dv-ltab-row destructive" onclick={() => remove(t.id)} data-testid="layout-tab-remove">
					<ParasolIcon name="lucide:trash-2" class="size-4 shrink-0" /><span class="dv-ltab-row-label">Delete tab</span>
				</button>
			{/if}
		</div>
	{/snippet}
	{#if vm}
		<ViewSettings {vm} embedded {name} extra={rows} />
	{:else}
		<div class="dv-ltab-plain">
			<h2 class="dv-ltab-title">{t.kind === 'relation' ? 'Customize view' : 'Tab settings'}</h2>
			{@render name()}
			{#if t.kind === 'relation'}<p class="dv-ltabs-note">The view’s settings show once its rows are in.</p>{/if}
			{@render rows()}
		</div>
	{/if}
{/snippet}

<style>
	.dv-ltabs-row {
		display: flex;
		align-items: center;
		gap: var(--parasol-space-1);
		min-width: 0;
		white-space: nowrap;
	}
	.dv-ltabs {
		display: flex;
		align-items: center;
		gap: var(--parasol-space-0-5);
		min-width: 0;
		height: var(--parasol-control-h-md);
		overflow-x: auto;
		overscroll-behavior-x: none;
		overflow-y: hidden;
		scrollbar-width: none;
	}
	.dv-ltabs::-webkit-scrollbar {
		display: none;
	}
	.dv-ltabs > :global(*) {
		flex-shrink: 0;
	}
	.dv-ltabs-end {
		display: inline-flex;
		align-items: center;
		margin-inline-start: auto;
	}
	/* The kit's tab switcher's look (SegmentedControl's .parasol-seg-item). */
	.dv-ltab {
		display: inline-flex;
		align-items: center;
		gap: 0.3125rem;
		height: var(--parasol-bar-control-h, calc(var(--parasol-control-h-md) - var(--parasol-space-1)));
		padding: 0 0.5rem;
		border-radius: var(--parasol-radius-6);
		color: var(--muted-foreground);
		font-size: var(--parasol-type-label);
		font-weight: 500;
		white-space: nowrap;
		cursor: grab;
		touch-action: none;
	}
	@media (hover: hover) {
		.dv-ltab:hover:not(.on) {
			color: var(--foreground);
			background: var(--parasol-tint-hover);
		}
	}
	.dv-ltab.on {
		background: var(--parasol-tint-active);
		color: var(--foreground);
	}
	.dv-ltab:focus-visible {
		outline: var(--parasol-focus-ring-width) solid var(--parasol-focus-ring-color);
		outline-offset: var(--parasol-focus-ring-offset-inset);
	}
	.dv-ltab-default {
		width: 0.375rem;
		height: 0.375rem;
		border-radius: 50%;
		background: var(--primary);
	}
	.dv-ltabs-note {
		margin: 0;
		padding: var(--parasol-space-1) var(--parasol-space-2);
		color: var(--muted-foreground);
		font-size: var(--parasol-type-label);
		white-space: normal;
	}
	/* The popover's first row: the icon, a square button the field's height, beside the name. */
	.dv-ltab-name {
		display: flex;
		align-items: center;
		gap: var(--parasol-space-1-5);
	}
	.dv-ltab-iconbox {
		display: inline-grid;
		flex: none;
		place-items: center;
		width: 2rem;
		height: 2rem;
		border: 1px solid var(--input);
		border-radius: var(--parasol-radius-6);
	}
	.dv-ltab-iconbox :global(.parasol-editable-icon) {
		width: 100%;
		height: 100%;
	}
	.dv-ltab-plain {
		display: flex;
		flex-direction: column;
		gap: var(--parasol-space-2);
		padding: var(--parasol-space-2) var(--parasol-space-3) var(--parasol-space-2);
	}
	.dv-ltab-title {
		margin: var(--parasol-space-1) 0 0;
		font-size: var(--parasol-type-body);
		/* ViewSettings' title's, which takes its place once the view's rows are in. */
		font-weight: var(--parasol-font-weight-semibold);
	}
	.dv-ltab-plain .dv-ltab-rows {
		padding: 0;
	}
	/* As ViewSettings' rows (its own are scoped to it). */
	.dv-ltab-rows {
		display: flex;
		flex-direction: column;
		padding: 0 var(--parasol-space-1-5) var(--parasol-space-2);
	}
	.dv-ltab-sep {
		height: 1px;
		margin: var(--parasol-space-1) var(--parasol-space-1-5);
		background: var(--border-subtle);
	}
	.dv-ltab-row {
		display: flex;
		align-items: center;
		gap: var(--parasol-space-2);
		height: var(--parasol-space-8);
		padding: 0 var(--parasol-space-1-5);
		border-radius: var(--parasol-radius-6);
		font-size: var(--parasol-type-body);
		text-align: start;
	}
	@media (hover: hover) {
		.dv-ltab-row:hover:not(:disabled) {
			background: var(--accent);
		}
	}
	.dv-ltab-row:disabled {
		color: var(--muted-foreground);
		cursor: default;
	}
	.dv-ltab-row:focus-visible {
		outline: var(--parasol-focus-ring-width) solid var(--parasol-focus-ring-color);
		outline-offset: -2px;
	}
	.dv-ltab-row.destructive {
		color: var(--destructive);
	}
	.dv-ltab-row-label {
		flex: 1;
		min-width: 0;
	}
</style>
