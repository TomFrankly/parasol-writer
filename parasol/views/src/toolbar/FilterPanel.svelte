<!--
  Filters: rules, each a card that reads as a sentence (FilterRuleCard), and groups of rules. Groups
  nest down to MAX_FILTER_DEPTH levels: a group's own "Add a group" makes one inside it, as Notion's
  advanced filter does. "Show items that match all ▾ of these rules" heads the list once it has two;
  a group has its own "Match any ▾ of these". A rule's ⋯ turns it into a group; a group of one
  item's ⋯ turns it back. The view's quick filters (ViewConfig.quickFilters) aren't listed: they
  are chips in the filter bar, though Clear all empties them too. A rule changes the view as it's edited. Shared by the
  toolbar's Filter popover and the settings panel's Filter page. Given a `group`, it edits only
  that advanced filter (its chip's popover in the filter bar): its rules, and Delete filter.
-->
<script lang="ts">
	import { barEdges } from '@parasolui/ui/toolbar'
	import { ParasolIcon } from '@parasolui/ui/icon'
	import { Button } from '@parasolui/ui/button'
	import * as DropdownMenu from '@parasolui/ui/dropdown-menu'
	import { addFilter, addFilterGroup, clearFilters, copyFilters, filterCount, isFilterGroup, MAX_FILTER_DEPTH, removeFilter, ungroupFilter, type FilterGroup, type FilterItem } from '../core/view'
	import type { SavedViews } from '../saved-views'
	import type { ViewModel } from '../view-model.svelte'
	import { quiet, quietIcon } from '../parts/button-looks'
	import PanelPick from './PanelPick.svelte'
	import FilterRuleCard from './FilterRuleCard.svelte'
	import PanelFootActions from './PanelFootActions.svelte'
	import { tick } from 'svelte'

	let { vm, views, group: only }: { vm: ViewModel; views?: SavedViews; /** An advanced filter (a top-level group) to edit on its own. */ group?: FilterGroup } = $props()

	const filterable = $derived(vm.source.fields.filter((f) => vm.canFilterBy(f)))
	// F (vm.askFilter): the properties' list opens, ready to type in, once the panel is drawn.
	let adding = $state(false)
	$effect(() => {
		if (only || !vm.filterAsked) return
		vm.filterAsked = false
		void tick().then(() => requestAnimationFrame(() => (adding = true)))
	})
	type Match = 'all' | 'any'
	const MATCHES: { id: Match; label: string }[] = [
		{ id: 'all', label: 'all' },
		{ id: 'any', label: 'any' },
	]
</script>

{#snippet matchPick(current: Match, set: (m: Match) => void, testid: string)}
	<PanelPick items={MATCHES} key={(m) => m.id} label={(m) => m.label} search={false} selected={(m) => m.id === current} onSelect={(m) => set(m.id)} listLabel="Match">
		{#snippet button({ props })}
			<Button {...props} variant="outline" size="xs" class="dvp-match-pick rounded-lg" aria-label="Match: {current}" data-testid={testid}>{current}<ParasolIcon name="lucide:chevron-down" class="size-3 opacity-60" /></Button>
		{/snippet}
	</PanelPick>
{/snippet}

<!-- `level`: how deep the list holding the group is (the view's own is 1). -->
{#snippet group(x: FilterGroup, level: number)}
	<div class="dvp-group" data-testid="filter-group" data-level={level}>
		<div class="dvp-match">
			Match {@render matchPick(x.match, (m) => (x.match = m), 'group-match')} of these
			<DropdownMenu.Root>
				<DropdownMenu.Trigger>
					{#snippet child({ props })}
						<Button {...props} variant="ghost" size="icon-xs" class="{quietIcon} ms-auto" aria-label="Group options" data-testid="group-menu"><ParasolIcon name="lucide:ellipsis" class="size-3.5" /></Button>
					{/snippet}
				</DropdownMenu.Trigger>
				<DropdownMenu.Content align="end" class="min-w-48">
					{#if x.rules.length === 1}<DropdownMenu.Item onSelect={() => ungroupFilter(vm.view, x.id)} data-testid="group-make-rule"><ParasolIcon name="lucide:ungroup" />{isFilterGroup(x.rules[0]) ? 'Ungroup' : 'Turn into a rule'}</DropdownMenu.Item>{/if}
					<DropdownMenu.Item variant="destructive" onSelect={() => removeFilter(vm.view, x.id)} data-testid="group-remove"><ParasolIcon name="lucide:trash-2" />Remove group</DropdownMenu.Item>
				</DropdownMenu.Content>
			</DropdownMenu.Root>
		</div>
		{#each x.rules as r (r.id)}{@render item(r, level + 1)}{/each}
		<span class="flex items-center gap-1 self-start">
			<PanelPick items={filterable} key={(f) => f.id} label={(f) => f.name} icon={vm.icon} onSelect={(f) => addFilter(vm.view, f, x, vm.kinds)} listLabel={vm.words.Properties} placeholder="Find {vm.words.aProperty}" itemTestid={(f) => `group-rule-add-${f.id}`}>
				{#snippet button({ props })}
					<Button {...props} variant="ghost" size="xs" class={quiet} data-testid="group-add"><ParasolIcon name="lucide:plus" class="size-3" />Add a rule</Button>
				{/snippet}
			</PanelPick>
			<!-- A group inside this one, while its rules would still sit within MAX_FILTER_DEPTH levels. -->
			{#if level + 2 <= MAX_FILTER_DEPTH}
				<PanelPick items={filterable} key={(f) => f.id} label={(f) => f.name} icon={vm.icon} onSelect={(f) => addFilterGroup(vm.view, f, x, vm.kinds)} listLabel={vm.words.Properties} placeholder="Find {vm.words.aProperty}" itemTestid={(f) => `group-group-add-${f.id}`}>
					{#snippet button({ props })}
						<Button {...props} variant="ghost" size="xs" class={quiet} data-testid="group-add-group"><ParasolIcon name="lucide:plus" class="size-3" />Add a group</Button>
					{/snippet}
				</PanelPick>
			{/if}
		</span>
	</div>
{/snippet}

{#snippet item(x: FilterItem, level: number)}
	{#if isFilterGroup(x)}{@render group(x, level)}{:else}<FilterRuleCard {vm} rule={x} grouped={level > 1} />{/if}
{/snippet}

<div class="dvp-panel" data-testid="filter-panel">
	<div class="dvp-panel-body">
		{#if only}
			{@const g = only}
			{#if g.rules.length > 1}
				<div class="dvp-match">Show items that match {@render matchPick(g.match, (m) => (g.match = m), 'filter-match')} of these rules</div>
			{/if}
			{#each g.rules as x (x.id)}{@render item(x, 2)}{/each}
		{:else}
		{#if vm.view.filters.length > 1}
			<div class="dvp-match">Show items that match {@render matchPick(vm.view.match, (m) => (vm.view.match = m), 'filter-match')} of these rules</div>
		{/if}
		{#each vm.view.filters as x (x.id)}
			{@render item(x, 1)}
		{:else}
			<p class="dvp-panel-empty">No filters. Every {vm.words.row} shows.</p>
		{/each}
		{/if}
	</div>
	{#if only}
		{@const g = only}
		<div class="dvp-panel-foot" {@attach barEdges()}>
			<span class="flex items-center gap-1">
				<PanelPick items={filterable} key={(f) => f.id} label={(f) => f.name} icon={vm.icon} onSelect={(f) => addFilter(vm.view, f, g, vm.kinds)} listLabel={vm.words.Properties} placeholder="Find {vm.words.aProperty}" itemTestid={(f) => `filter-add-${f.id}`}>
					{#snippet button({ props })}
						<Button {...props} variant="ghost" size="sm" class={quiet} data-testid="filter-add"><ParasolIcon name="lucide:plus" class="size-3.5" />Add a rule</Button>
					{/snippet}
				</PanelPick>
				{#if 3 <= MAX_FILTER_DEPTH}
					<PanelPick items={filterable} key={(f) => f.id} label={(f) => f.name} icon={vm.icon} onSelect={(f) => addFilterGroup(vm.view, f, g, vm.kinds)} listLabel={vm.words.Properties} placeholder="Find {vm.words.aProperty}" itemTestid={(f) => `group-add-${f.id}`}>
						{#snippet button({ props })}
							<Button {...props} variant="ghost" size="sm" class={quiet} data-testid="filter-add-group"><ParasolIcon name="lucide:plus" class="size-3.5" />Add a group</Button>
						{/snippet}
					</PanelPick>
				{/if}
			</span>
			<Button variant="ghost" size="sm" class={quiet} onclick={() => removeFilter(vm.view, g.id)} data-testid="filter-delete"><ParasolIcon name="lucide:trash-2" class="size-3.5" />Delete filter</Button>
		</div>
	{:else}
	<div class="dvp-panel-foot" {@attach barEdges()}>
		<span class="flex items-center gap-1">
			<PanelPick bind:open={adding} items={filterable} key={(f) => f.id} label={(f) => f.name} icon={vm.icon} onSelect={(f) => addFilter(vm.view, f, undefined, vm.kinds)} listLabel={vm.words.Properties} placeholder="Find {vm.words.aProperty}" itemTestid={(f) => `filter-add-${f.id}`}>
				{#snippet button({ props })}
					<Button {...props} variant="ghost" size="sm" class={quiet} data-testid="filter-add"><ParasolIcon name="lucide:plus" class="size-3.5" />Add a rule</Button>
				{/snippet}
			</PanelPick>
			<PanelPick items={filterable} key={(f) => f.id} label={(f) => f.name} icon={vm.icon} onSelect={(f) => addFilterGroup(vm.view, f, undefined, vm.kinds)} listLabel={vm.words.Properties} placeholder="Find {vm.words.aProperty}" itemTestid={(f) => `group-add-${f.id}`}>
				{#snippet button({ props })}
					<Button {...props} variant="ghost" size="sm" class={quiet} data-testid="filter-add-group"><ParasolIcon name="lucide:plus" class="size-3.5" />Add a group</Button>
				{/snippet}
			</PanelPick>
		</span>
		<PanelFootActions {vm} {views} what="filters" testid="filters" count={(v) => filterCount(v, vm.source.fields, vm.kinds)} clear={() => clearFilters(vm.view)} copy={(from) => copyFilters(vm.view, from)} />
	</div>
	{/if}
</div>
