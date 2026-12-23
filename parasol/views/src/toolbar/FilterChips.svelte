<!--
  The filter bar: a row under the toolbar with the view's sorts and filters as chips (Notion's
  and Linear's), shown and hidden from the toolbar's Filter and Sort buttons (vm.bar, while
  ViewHost's `filterBar` is on). The sorts come first, as one chip ("↑ Date", "3 sorts") that
  opens the Sort panel, then a divider. Each simple filter (a rule at the top level) is a chip
  that reads as a sentence ("Status is Done"), each part its own picker and × to remove it
  (FilterRuleCard as a chip). The advanced filter (a group at the top level) is one chip that
  counts its rules and opens them, with Delete filter. A view whose top level matches any of
  several rules is one such chip too, opening every rule. "+ Filter" adds a simple filter, or the
  advanced one. Clear removes the filters. The chips never wrap: the row scrolls sideways (a
  trackpad, the wheel, or Tab to a chip), and never pushes the toolbar (rule 58).
  Unsaved view changes (`unsaved`, SavedViews' `changed`): Reset and Save, icon buttons pinned at
  the row's end on a fade to the bar's colour; the chips scroll on under the fade (the
  toolbar holds neither, so a narrow pane never has them overlap its tools).
  A view with a scope (ViewConfig.scope) the app names (ViewHost's `scopeChip`) leads with it as a
  quiet chip that isn't a rule: nothing in it can be changed, and Clear leaves it alone. Quick
  filters (ViewConfig.quickFilters, as Notion's) come next: chips the app pinned here, each a rule
  chip whose × and Clear empty its value and leave the chip.
-->
<script lang="ts">
	import { ParasolIcon } from '@parasolui/ui/icon'
	import { Button } from '@parasolui/ui/button'
	import * as Popover from '@parasolui/ui/popover'
	import { shellTooltip } from '@parasolui/ui/desktop'
	import { barEdges } from '@parasolui/ui/toolbar'
	import { tick } from 'svelte'
	import type { Field } from '../core/model'
	import { addAdvancedFilter, addFilter, canClearFilters, clearFilters, flatRules, isFilterGroup } from '../core/view'
	import type { SavedViews } from '../saved-views'
	import type { ViewModel } from '../view-model.svelte'
	import { chip, quiet, quietIcon } from '../parts/button-looks'
	import PanelPick from './PanelPick.svelte'
	import FilterChip from './FilterChip.svelte'
	import PanelWait from './PanelWait.svelte'
	import { toolbarPanels } from '../host-later'
	import { ADVANCED, filterChoices, type FilterChoice } from './bar-choices'


	let {
		vm,
		views,
		unsaved = false,
	}: {
		vm: ViewModel
		views?: SavedViews
		/** The view differs from how it was saved: Reset and Save show at the row's end (the toolbar decides). */
		unsaved?: boolean
	} = $props()

	/** The wheel scrolls the row sideways too (it never wraps), as a tab strip does. */
	function sideways(el: HTMLElement) {
		const onwheel = (e: WheelEvent) => {
			if (Math.abs(e.deltaY) <= Math.abs(e.deltaX) || el.scrollWidth <= el.clientWidth) return
			e.preventDefault()
			el.scrollLeft += e.deltaY
		}
		el.addEventListener('wheel', onwheel, { passive: false })
		return () => el.removeEventListener('wheel', onwheel)
	}

	const any = $derived(vm.view.match === 'any' && vm.view.filters.length > 1)
	const advanced = $derived(vm.view.filters.some(isFilterGroup))
	const choices = $derived(filterChoices(vm, !advanced && !any))
	const scope = $derived(vm.view.scope?.length ? vm.scopeChip : null)
	const sorts = $derived(vm.view.sorts)
	const firstSort = $derived(sorts.length === 1 ? vm.field(sorts[0].field) : undefined)
	const rulesIn = (n: number) => (n === 1 ? '1 rule' : `${n} rules`)

	let sortOpen = $state(false)
	let addOpen = $state(false)
	/** The advanced filter whose rules are open ('all' for a view matching any of several). */
	let groupOpen = $state<string | null>(null)
	// What the toolbar asked to open once the bar shows: the sorts, + Filter's list, an advanced filter.
	$effect(() => {
		const ask = vm.barOpens
		if (!ask) return
		vm.barOpens = null
		void tick().then(() =>
			requestAnimationFrame(() => {
				if (ask === 'sort') sortOpen = true
				else if (ask === 'add') addOpen = true
				else groupOpen = ask
			}),
		)
	})
	function choose(c: FilterChoice) {
		if (c === ADVANCED) {
			const f = vm.source.fields.find((x) => vm.canFilterBy(x))
			if (f) groupOpen = addAdvancedFilter(vm.view, f, vm.kinds).id
		} else addFilter(vm.view, c as Field, undefined, vm.kinds)
	}
</script>

{#snippet rulesChip(id: string, n: number, testid: string)}
	<Popover.Root bind:open={() => groupOpen === id, (o) => (groupOpen = o ? id : groupOpen === id ? null : groupOpen)}>
		<Popover.Trigger>
			{#snippet child({ props })}
				<Button {...props} variant="ghost" size="xs" class={chip} data-boxed data-testid={testid}>
					<ParasolIcon name="lucide:list-filter" class="size-3.5 opacity-85" />{rulesIn(n)}<ParasolIcon name="lucide:chevron-down" class="size-3 opacity-60" />
				</Button>
			{/snippet}
		</Popover.Trigger>
		<Popover.Content align="start" class="w-[28rem] p-0" data-testid="{testid}-content">
			{@const g = vm.view.filters.find((x) => x.id === id)}
			{#if toolbarPanels.current}<toolbarPanels.current.FilterPanel {vm} {views} group={g && isFilterGroup(g) ? g : undefined} />{:else}<PanelWait label="Filter" />{/if}
		</Popover.Content>
	</Popover.Root>
{/snippet}

<div class="dv-chips" role="toolbar" aria-label="Filters and sorts" data-testid="filter-chips" data-unsaved={unsaved || undefined}>
	<div class="dv-chips-scroll" data-testid="filter-chips-scroll" {@attach sideways} {@attach barEdges()}>
		{#if scope?.label}
			<span class="dv-chip-scope" data-testid="filter-chip-scope" {@attach scope.tooltip ? shellTooltip({ text: scope.tooltip }) : undefined}>{#if scope.icon}<ParasolIcon name={scope.icon} class="size-3.5 opacity-60" />{/if}{scope.label}{#if scope.tooltip}<span class="sr-only">. {scope.tooltip}</span>{/if}</span>
		{/if}
		{#if sorts.length}
			<Popover.Root bind:open={sortOpen}>
				<Popover.Trigger>
					{#snippet child({ props })}
						<Button {...props} variant="ghost" size="xs" class={chip} data-boxed data-testid="sort-chip">
							{#if firstSort}
								<ParasolIcon name={sorts[0].dir === 'asc' ? 'lucide:arrow-up' : 'lucide:arrow-down'} class="size-3.5 opacity-85" />{firstSort.name}
							{:else}
								<ParasolIcon name="lucide:arrow-down-up" class="size-3.5 opacity-85" />{sorts.length} sorts
							{/if}
							<ParasolIcon name="lucide:chevron-down" class="size-3 opacity-60" />
						</Button>
					{/snippet}
				</Popover.Trigger>
				<Popover.Content align="start" class="w-80 p-0" data-testid="sort-chip-content">{#if toolbarPanels.current}<toolbarPanels.current.SortPanel {vm} {views} />{:else}<PanelWait label="Sort" />{/if}</Popover.Content>
			</Popover.Root>
			<span class="dv-chips-divider" aria-hidden="true"></span>
		{/if}
		{#each vm.view.quickFilters ?? [] as r (r.id)}<FilterChip {vm} rule={r} quick />{/each}
		{#if any}
			{@render rulesChip('all', flatRules(vm.view.filters).length, 'filter-chip-group')}
		{:else}
			{#each vm.view.filters as x (x.id)}
				{#if isFilterGroup(x)}
					{@render rulesChip(x.id, flatRules(x.rules).length, 'filter-chip-group')}
				{:else}
					<FilterChip {vm} rule={x} />
				{/if}
			{/each}
		{/if}
		<PanelPick bind:open={addOpen} items={choices} key={(c) => (c === ADVANCED ? c : c.id)} label={(c) => (c === ADVANCED ? 'Add advanced filter' : c.name)} icon={(c) => (c === ADVANCED ? 'lucide:plus' : vm.icon(c))} onSelect={choose} listLabel={vm.words.Properties} placeholder="Find {vm.words.aProperty}" itemTestid={(c) => (c === ADVANCED ? 'chip-add-advanced' : `chip-add-${c.id}`)}>
			{#snippet button({ props })}
				<Button {...props} variant="ghost" size="xs" class={quiet} data-testid="filter-chip-add" {@attach shellTooltip({ text: 'Add a filter', keys: 'F' })}><ParasolIcon name="lucide:plus" class="size-3.5" />Filter</Button>
			{/snippet}
		</PanelPick>
		{#if canClearFilters(vm.view)}<Button variant="ghost" size="xs" class="{quiet} ms-auto" onclick={() => clearFilters(vm.view)} data-testid="filter-chips-clear">Clear</Button>{/if}
	</div>
	{#if unsaved}
		<!-- Pinned at the end, over a fade to the bar's color; the chips pass under it. -->
		<div class="dv-chips-end" data-testid="view-unsaved" {@attach barEdges()}>
			{#if views?.revert}<Button variant="ghost" size="icon-sm" class={quietIcon} aria-label="Reset" onclick={() => views.revert?.(vm.view)} data-testid="view-reset" {@attach shellTooltip({ text: 'Reset' })}><ParasolIcon name="lucide:rotate-ccw" class="size-4" /></Button>{/if}
			{#if views?.save}<Button variant="ghost" size="icon-sm" class="text-primary hover:text-primary" aria-label="Save" onclick={() => views.save?.(vm.view)} data-testid="view-save" {@attach shellTooltip({ text: 'Save' })}><ParasolIcon name="lucide:save" class="size-4" /></Button>{/if}
		</div>
	{/if}
</div>

<style>
	/* Under the toolbar, its padding and rule. */
	.dv-chips {
		position: relative;
		flex: none;
		border-bottom: 1px solid var(--border-subtle);
		min-width: 0;
		/* The toolbar's side room: the bar gutter where one is set (a DesktopShell page), so the chips line up with the bar above. */
		--dv-chips-gutter: var(--parasol-bar-gutter, var(--parasol-space-3));
		/* What Reset and Save take at the end: two icon buttons, their gap and the bar's inset. */
		--dv-chips-end: calc(2 * var(--parasol-space-7) + var(--parasol-space-0-5) + var(--dv-chips-gutter));
		--dv-chips-fade: var(--parasol-space-6);
	}
	/* One line that scrolls sideways (no bar drawn: a trackpad, the wheel or Tab moves it). */
	.dv-chips-scroll {
		display: flex;
		flex-wrap: nowrap;
		align-items: center;
		gap: var(--parasol-space-1);
		/* As the toolbar's: the gutter, less what the first and last controls' padding hangs out
		   (barEdges), so a chip's box, or a ghost button's glyph, sits on the toolbar's edges. */
		padding-block: var(--parasol-space-1-5);
		padding-inline: calc(var(--dv-chips-gutter) - var(--parasol-bar-hang-start, 0px)) calc(var(--dv-chips-gutter) - var(--parasol-bar-hang-end, 0px));
		overflow-x: auto;
		overscroll-behavior-x: none;
		overflow-y: hidden;
		scrollbar-width: none;
		&::-webkit-scrollbar {
			display: none;
		}
		& > :global(*) {
			flex: none;
		}
	}
	/* With Reset and Save, the last chip can scroll out from under them, and a focused chip stops short of them. */
	.dv-chips[data-unsaved] .dv-chips-scroll {
		padding-inline-end: calc(var(--dv-chips-end) + var(--dv-chips-fade));
		scroll-padding-inline-end: calc(var(--dv-chips-end) + var(--dv-chips-fade));
	}
	.dv-chips-end {
		position: absolute;
		inset-block: 0;
		inset-inline-end: 0;
		display: flex;
		align-items: center;
		gap: var(--parasol-space-0-5);
		padding-inline: var(--dv-chips-fade) calc(var(--dv-chips-gutter) - var(--parasol-bar-hang-end, 0px));
		background: linear-gradient(to right, transparent, var(--background) var(--dv-chips-fade));
		pointer-events: none;
		& > :global(*) {
			pointer-events: auto;
		}
	}
	/* Between the sorts and the filters, as Notion's bar has. */
	.dv-chips-divider {
		align-self: stretch;
		width: 1px;
		margin: var(--parasol-space-1) var(--parasol-space-1);
		background: var(--border-subtle);
	}
	/* The view's scope: text, not a control, at a chip's height. */
	.dv-chip-scope {
		display: inline-flex;
		align-items: center;
		gap: var(--parasol-space-1);
		height: var(--parasol-space-7);
		padding-inline: var(--parasol-space-1-5);
		color: var(--muted-foreground);
		font-size: var(--parasol-type-label);
	}
</style>
