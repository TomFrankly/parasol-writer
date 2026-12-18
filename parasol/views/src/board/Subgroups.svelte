<!--
  A board's sub-groups (ViewConfig.subgroup, Notion's "Sub-group"): the column heads once, then a
  row of the board per sub-group, each with its own cards under every column. A sub-group's heading
  folds it (saved with the view). A card dropped in another sub-group's column takes both values,
  and New there gives both. Each sub-group's column has its own Load more under a load limit.
  Board.svelte draws this in place of its columns; the board's pointer, keys and motion are its own.
-->
<script lang="ts">
	import { ParasolIcon } from '@parasolui/ui/icon'
	import { Button } from '@parasolui/ui/button'
	import { Tag } from '@parasolui/ui/tag'
	import { GroupHeader, type Hue } from '@parasolui/ui/group-header'
	import { shellTooltip } from '@parasolui/ui/desktop'
	import { choiceHue } from '../hue'
	import type { ViewModel } from '../view-model.svelte'
	import Cards from './Cards.svelte'
	import { rowCount, type RowGroup, type Subgroup } from '../core/query'
	import LoadMore from '../parts/LoadMore.svelte'
	import { subgroupArrow, subgroupRows } from './subgroups'

	let {
		vm,
		root,
		reveals,
		groups,
		subgroups,
		width,
	}: {
		vm: ViewModel
		root: HTMLElement | undefined
		/** The board's reveals: this adds one that looks through every sub-group's columns. */
		reveals: Map<string, (id: string) => Promise<void> | false>
		/** The board's columns: their heads are drawn once, above the sub-groups. */
		groups: RowGroup[]
		subgroups: Subgroup[]
		/** A column's width, in px. */
		width: number
	} = $props()

	const rows = $derived(subgroupRows(subgroups, !!vm.source.addRow))

	// Each sub-group's columns scroll an undrawn card into view on their own (design rule 86); the
	// board asks them all through the one entry here.
	const inner = new Map<string, Map<string, (id: string) => Promise<void> | false>>()
	const revealsOf = (key: string) => {
		let m = inner.get(key)
		if (!m) inner.set(key, (m = new Map()))
		return m
	}
	$effect(() => {
		const all = (id: string) => {
			for (const m of inner.values())
				for (const r of m.values()) {
					const shown = r(id)
					if (shown) return shown
				}
			return false as const
		}
		reveals.set('', all)
		return () => {
			if (reveals.get('') === all) reveals.delete('')
		}
	})
	// The board's arrow keys, walked sub-group by sub-group (./subgroups).
	$effect(() => {
		const arrow = (from: string, key: string) => subgroupArrow(subgroups, from, key)
		vm.arrow = arrow
		return () => {
			if (vm.arrow === arrow) vm.arrow = null
		}
	})
</script>

<div class="dv-subgroups" data-testid="board-subgroups">
	<!-- The column heads, once: each column's name, its count over every sub-group, its summary, Collapse. A folded column keeps its place as a narrow strip. -->
	<div class="dv-sub-heads" role="row" aria-rowindex={1}>
		{#each groups as g (g.key)}
			{#if g.collapsed}
				<div class="dv-sub-strip" role="columnheader" data-flip-key="column:{g.key}">
					<Button variant="ghost" size="icon-sm" class="size-6" onclick={() => vm.toggleGroup(g.key)} aria-expanded="false" aria-label="Expand {g.label}, {vm.said(rowCount(g))}" data-drop-group={g.key} data-testid="board-strip" {@attach shellTooltip({ text: `Expand ${g.label}` })}><ParasolIcon name="lucide:chevrons-left-right" class="size-3.5" /></Button>
				</div>
			{:else}
				<div class="dv-sub-head" role="columnheader" style:width="{width}px" data-testid="board-column-head" data-key={g.key} data-flip-key="column:{g.key}">
					{#if g.hue}<Tag hue={choiceHue(g.hue)} label={g.label} size="sm" />{:else}<span class="dv-sub-label font-medium" {@attach shellTooltip({ text: g.label, truncated: true })}>{g.label}</span>{/if}
					<span class="dv-sub-count">{rowCount(g).toLocaleString()}</span>{#if g.measure}<span class="dv-sub-count">{g.measure}</span>{/if}
					<span class="flex-1"></span>
					<Button variant="ghost" size="icon-sm" class="size-6" aria-label="Collapse {g.label}" onclick={() => vm.toggleGroup(g.key)} {@attach shellTooltip({ text: 'Collapse' })}><ParasolIcon name="lucide:chevrons-right-left" class="size-3.5" /></Button>
				</div>
			{/if}
		{/each}
	</div>
	{#each subgroups as s (s.key)}
		<div class="dv-subgroup" role="rowgroup" aria-label={s.label} data-testid="board-subgroup" data-key={s.key} data-flip-key="subgroup:{s.key}">
			<div class="dv-sub-title" role="row" aria-rowindex={rows.heading.get(s.key)}>
				<div class="dv-sub-title-cell" role="gridcell">
					<GroupHeader label={s.label} hue={s.hue as Hue | undefined} count={rowCount(s)} measure={s.measure} collapsed={s.collapsed} ontoggle={() => vm.toggleSubgroup(s.key)} data-testid="board-subgroup-toggle" />
				</div>
			</div>
			{#if !s.collapsed}
				<div class="dv-sub-columns">
					{#each s.groups as g (g.key)}
						{#if g.collapsed}
							<div class="dv-sub-strip" aria-hidden="true" data-flip-key="subgroup:{s.key}:column:{g.key}"></div>
						{:else}
							{@const first = rows.first.get(s.key)?.get(g.key) ?? 1}
							<div class="dv-sub-column" style:width="{width}px" data-testid="board-subgroup-column" data-key={g.key} data-subgroup={s.key} data-flip-key="subgroup:{s.key}:column:{g.key}">
								<Cards {vm} group={g} subgroup={s.key} {root} reveals={revealsOf(s.key)} {first}>
									{#if g.more}
										<!-- The view's load limit keeps cards back in this sub-group's column (ViewConfig.loadLimit). -->
										<div class="dv-new-row" role="row" aria-rowindex={first + g.rows.length} data-testid="load-more-row">
											<div class="dv-sub-new" role="gridcell"><LoadMore {vm} group={g.key} subgroup={s.key} class="justify-start" /></div>
										</div>
									{/if}
									{#if vm.source.addRow}
										<div class="dv-new-row" role="row" aria-rowindex={first + g.rows.length + (g.more ? 1 : 0)}>
											<div class="dv-sub-new" role="gridcell">
												<Button variant="ghost" size="sm" class="justify-start gap-1.5 font-normal text-muted-foreground" aria-label="New in {g.label}, {s.label}" onclick={() => vm.addRowIn(g.key, s.key)} data-parasol-row-button data-testid="board-new"><ParasolIcon name="lucide:plus" class="size-3.5" />New</Button>
											</div>
										</div>
									{/if}
								</Cards>
							</div>
						{/if}
					{/each}
				</div>
			{/if}
		</div>
	{/each}
</div>

<style>
	/* The board's one child: the heads, then a row per sub-group. It scrolls with the board, both ways. */
	.dv-subgroups {
		display: flex;
		flex-direction: column;
		flex-shrink: 0;
		gap: var(--parasol-space-2);
		min-width: max-content;
	}
	.dv-sub-heads,
	.dv-sub-columns {
		display: flex;
		align-items: flex-start;
		gap: var(--parasol-space-3);
	}
	/* The column heads stay at the top while the sub-groups scroll under them; the board's top padding scrolls away above. */
	.dv-sub-heads {
		position: sticky;
		top: calc(-1 * var(--parasol-space-3));
		z-index: 2;
		background: var(--background);
	}
	.dv-sub-head {
		display: flex;
		flex-shrink: 0;
		align-items: center;
		gap: var(--parasol-space-2);
		min-height: var(--parasol-space-10);
		/* The cards' own inset (Board.svelte): the name starts at their left edge, Collapse ends at their right. */
		padding: 0 var(--dv-column-inset, var(--parasol-space-2));
		white-space: nowrap;
	}
	/* A Tag keeps its width elsewhere (flex: none); here the name is what gives way. */
	.dv-sub-head > :global(.parasol-tag) {
		flex-shrink: 1;
	}
	.dv-sub-label {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.dv-sub-count {
		color: var(--muted-foreground);
		font-variant-numeric: tabular-nums;
		font-size: var(--parasol-type-label);
	}
	/* A folded column: Expand in the heads' row, and a gap of its width in every sub-group. */
	.dv-sub-strip {
		display: flex;
		flex-shrink: 0;
		align-items: center;
		justify-content: center;
		width: var(--parasol-space-10);
		min-height: var(--parasol-space-10);
	}
	.dv-sub-columns .dv-sub-strip {
		min-height: 0;
	}
	.dv-subgroup {
		display: flex;
		flex-direction: column;
		gap: var(--parasol-space-1);
	}
	/* A sub-group's heading stays at the start while the board scrolls sideways. */
	.dv-sub-title {
		display: flex;
	}
	.dv-sub-title-cell {
		position: sticky;
		left: 0;
	}
	/* A sub-group's column: the board column's well, as tall as its cards (the board scrolls, not the column). */
	.dv-sub-column {
		display: flex;
		flex-direction: column;
		flex-shrink: 0;
		padding-top: var(--parasol-space-2);
		border-radius: var(--parasol-radius-12);
		background: var(--color-parasol-drawer-well);
		--card: var(--dv-well-card);
	}
	.dv-sub-new {
		display: flex;
		flex-direction: column;
	}
</style>
