<!--
  A view whose rows are still on their way (ViewHost's `loading`): the layout it will have, drawn as
  skeleton bars (design rule 12, a loading state has the layout the content will have). What the view
  already knows shows at once: the table's column names at their widths, the board's columns. The
  rest is the kit's Skeleton in each layout's own places: table rows under the header, list rows
  with their title and properties line (and picture box), gallery cards with their cover, board
  cards in their columns. ViewHost keeps it to the spinner timing rules (useDelayedBusy): it is laid
  out at once but drawn (`shown`) only once the load has lasted 300ms, then for at least 500ms, so a
  quick load never flashes it.
-->
<script lang="ts">
	import { Skeleton } from '@parasolui/ui/desktop'
	import { Tag } from '@parasolui/ui/tag'
	import { ParasolIcon } from '@parasolui/ui/icon'
	import { holdFirstContent } from '@parasolui/ui/host'
	import { choiceHue } from '../hue'
	import type { ViewModel } from '../view-model.svelte'
	import { BARE_GUTTER, columns, GUTTER, template } from '../table/layout'
	import { rowHeightOf } from '../core/view'

	let { vm, shown = true }: { vm: ViewModel; shown?: boolean } = $props()

	const kind = $derived(vm.view.kind)
	/** A width that varies from bar to bar but is the same each time it's drawn. */
	const vary = (i: number, from: number, span: number) => `${from + ((i * 17) % span)}%`

	// Table: the real columns at their widths, as the table lays them out.
	let room = $state(0)
	// The table's gutter as it will be: bare without row numbers and checkboxes.
	const gutter = $derived(vm.rowNumbers || vm.checkboxes ? GUTTER : BARE_GUTTER)
	const cols = $derived(columns(vm.view, vm.fields, room, gutter))
	const tpl = $derived(template(cols, gutter))
	const rowH = $derived(rowHeightOf(vm.view))

	// List: a properties line when there's more than the title; the picture box when the view has a cover.
	const subline = $derived(vm.fields.length > 1)
	const cover = $derived(!!vm.view.gallery.cover)

	// Gallery and board: the cards' size, and how many lines of properties a card shows (up to three).
	const min = $derived({ s: 180, m: 240, l: 320 }[vm.view.gallery.size])
	const colWidth = $derived({ s: 220, m: 272, l: 320 }[vm.view.gallery.size])
	const lines = $derived(Math.min(3, Math.max(0, vm.fields.length - 1)))
	const columnsOf = $derived(vm.result.groups?.length ? vm.result.groups.slice(0, 8) : [null, null, null])
	// The rows are the app's first content: what loads after it (the kit's whenFirstContent) waits for them.
	$effect(() => holdFirstContent())
</script>

{#snippet card(i: number, withCover: boolean)}
	<div class="dv-sk-card">
		{#if withCover}<div class="dv-sk-cover"><Skeleton width="100%" height="100%" radius="0" /></div>{/if}
		<div class="dv-sk-card-body">
			<Skeleton width={vary(i, 45, 35)} height="0.875rem" />
			{#each { length: lines }, j (j)}
				<div class="dv-sk-card-line"><Skeleton width={vary(i + j * 3, 30, 45)} height="0.625rem" /></div>
			{/each}
		</div>
	</div>
{/snippet}

<div class="dv-sk dv-sk-{kind}" aria-hidden="true" data-testid="view-skeleton" data-kind={kind} data-shown={shown || undefined}>
	{#if kind === 'table'}
		<div class="dv-sk-scroll" bind:clientWidth={room}>
			<div class="dv-sk-row dv-sk-headrow" style:grid-template-columns={tpl}>
				<span></span>
				{#each cols as c (c.field.id)}
					<span class="dv-sk-hcell"><ParasolIcon name={vm.icon(c.field)} class="size-3.5 shrink-0 opacity-60" /><span class="dv-sk-name">{c.field.name}</span></span>
				{/each}
				<span></span>
			</div>
			{#each { length: 24 }, i (i)}
				<div class="dv-sk-row" style:grid-template-columns={tpl} style:height="{rowH + 1}px" data-testid="skeleton-row">
					<span></span>
					{#each cols as c, j (c.field.id)}
						<span class="dv-sk-cell"><Skeleton width={c.field.primary ? vary(i, 50, 35) : vary(i + j * 5, 30, 45)} /></span>
					{/each}
					<span></span>
				</div>
			{/each}
		</div>
	{:else if kind === 'list'}
		<div class="dv-sk-list">
			{#each { length: 16 }, i (i)}
				<div class="dv-sk-item" class:tall={subline} data-testid="skeleton-row">
					<span class="dv-sk-item-lines">
						<Skeleton width={vary(i, 30, 30)} height="0.875rem" />
						{#if subline}<Skeleton width={vary(i * 3, 20, 35)} height="0.625rem" />{/if}
					</span>
					{#if cover}<span class="dv-sk-thumb"><Skeleton width="100%" height="100%" radius="var(--parasol-radius-4)" /></span>{/if}
				</div>
			{/each}
		</div>
	{:else if kind === 'gallery'}
		<div class="dv-sk-gallery" style:grid-template-columns="repeat(auto-fill, minmax({min}px, 1fr))">
			{#each { length: 12 }, i (i)}
				<div class="dv-sk-cell-card" data-testid="skeleton-card">{@render card(i, cover)}</div>
			{/each}
		</div>
	{:else if kind === 'graph'}
		<div class="dv-sk-graph" data-testid="skeleton-graph">
			{#each { length: 3 }, c (c)}
				<div class="dv-sk-cards" style:width="{min}px">
					{#each { length: 3 - c }, i (i)}<div data-testid="skeleton-card">{@render card(i + c * 2, false)}</div>{/each}
				</div>
			{/each}
		</div>
	{:else if kind === 'calendar'}
		<div class="dv-sk-calendar" data-testid="skeleton-calendar">
			{#each { length: 35 }, i (i)}
				<div class="dv-sk-day">{#if i % 4 === 1}<Skeleton width={vary(i, 50, 40)} height="0.875rem" />{/if}</div>
			{/each}
		</div>
	{:else}
		<div class="dv-sk-board">
			{#each columnsOf as g, c (g?.key ?? c)}
				<div class="dv-sk-column" style:width="{colWidth}px" data-testid="skeleton-column">
					<div class="dv-sk-colhead">
						{#if g?.hue}<Tag hue={choiceHue(g.hue)} label={g.label} size="sm" />{:else if g}<span class="dv-sk-label font-medium">{g.label}</span>{:else}<Skeleton width="5rem" height="0.875rem" />{/if}
					</div>
					<div class="dv-sk-cards">
						{#each { length: 3 - (c % 2) }, i (i)}<div data-testid="skeleton-card">{@render card(i + c * 2, false)}</div>{/each}
					</div>
				</div>
			{/each}
		</div>
	{/if}
</div>

<style>
	.dv-sk-graph {
		display: flex;
		gap: calc(var(--parasol-space-12) * 2);
		padding: var(--parasol-space-4);
	}
	.dv-sk-calendar {
		display: grid;
		grid-template-columns: repeat(7, minmax(0, 1fr));
		grid-auto-rows: minmax(calc(var(--parasol-space-12) * 2), 1fr);
		gap: 1px;
		height: 100%;
		margin: var(--parasol-space-12) var(--parasol-space-4) var(--parasol-space-3);
		border: 1px solid var(--border);
		border-radius: var(--parasol-radius-8);
		background: var(--border);
		overflow: hidden;
	}
	.dv-sk-day {
		padding: var(--parasol-space-8) var(--parasol-space-1) 0;
		background: var(--background);
	}
	/* Hidden until it is shown, then it fades in (opacity only, rule 12). */
	.dv-sk {
		height: 100%;
		overflow: hidden;
		opacity: 0;
	}
	.dv-sk[data-shown] {
		opacity: 1;
		animation: dv-sk-in var(--parasol-duration-reveal, 150ms) var(--parasol-ease-out, ease-out) both;
	}
	@keyframes dv-sk-in {
		from {
			opacity: 0;
		}
	}

	/* Table: the table's header and rules, its rows at the density's height. */
	.dv-sk-scroll {
		height: 100%;
		overflow: hidden;
		font-size: var(--parasol-type-body);
	}
	.dv-sk-row {
		display: grid;
		box-sizing: border-box;
		border-bottom: 1px solid var(--border);
	}
	.dv-sk-headrow {
		height: var(--parasol-space-9);
		color: var(--muted-foreground);
	}
	.dv-sk-hcell {
		display: flex;
		align-items: center;
		gap: var(--parasol-space-1-5);
		min-width: 0;
		padding-inline: var(--parasol-space-2);
		border-inline-end: 1px solid var(--border);
	}
	.dv-sk-name {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.dv-sk-cell {
		display: flex;
		align-items: center;
		min-width: 0;
		padding-inline: var(--parasol-space-2);
	}

	/* List: the list's padding, its items' padding and the rule between them. */
	.dv-sk-list {
		display: flex;
		flex-direction: column;
		padding: var(--parasol-space-3) var(--parasol-space-4) var(--parasol-space-6);
	}
	.dv-sk-item {
		position: relative;
		display: flex;
		align-items: center;
		gap: var(--parasol-space-3);
		box-sizing: border-box;
		height: 40px;
		padding: var(--parasol-space-2);
	}
	.dv-sk-item.tall {
		height: 58px;
	}
	.dv-sk-item + .dv-sk-item::before {
		content: '';
		position: absolute;
		top: 0;
		left: var(--parasol-space-2);
		right: var(--parasol-space-2);
		height: 1px;
		background: var(--border);
	}
	.dv-sk-item-lines {
		display: flex;
		flex: 1;
		flex-direction: column;
		gap: var(--parasol-space-2);
		min-width: 0;
	}
	.dv-sk-thumb {
		flex-shrink: 0;
		width: var(--parasol-space-12);
		height: var(--parasol-space-9);
	}

	/* Gallery: its padding, columns and gap. */
	.dv-sk-gallery {
		display: grid;
		gap: var(--parasol-space-3);
		padding: var(--parasol-space-4);
	}
	.dv-sk-cell-card {
		display: flex;
		flex-direction: column;
	}

	/* A card: RecordCard's border, corners, cover and body padding. */
	.dv-sk-card {
		overflow: hidden;
		border: 1px solid var(--border);
		border-radius: var(--parasol-radius-8);
		background: var(--card, var(--background));
	}
	.dv-sk-cover {
		aspect-ratio: 16 / 10;
		border-bottom: 1px solid var(--border);
	}
	.dv-sk-card-body {
		display: flex;
		flex-direction: column;
		gap: var(--parasol-space-1);
		padding: var(--parasol-space-2-5) var(--parasol-space-3) var(--parasol-space-3);
	}
	.dv-sk-card-line {
		display: flex;
		align-items: center;
		min-height: calc(var(--parasol-space-5) + var(--parasol-space-0-5));
	}

	/* Board: its columns, wells and headers, the cards lifted above the well (views.css --dv-well-card). */
	.dv-sk-board {
		display: flex;
		align-items: flex-start;
		gap: var(--parasol-space-3);
		padding: var(--parasol-space-3) var(--parasol-space-4);
	}
	.dv-sk-column {
		display: flex;
		flex-direction: column;
		flex-shrink: 0;
		border-radius: var(--parasol-radius-12);
		background: var(--color-parasol-drawer-well);
		--card: var(--dv-well-card);
	}
	.dv-sk-colhead {
		display: flex;
		align-items: center;
		min-height: var(--parasol-space-10);
		padding: 0 var(--parasol-space-1) 0 var(--parasol-space-3);
	}
	.dv-sk-label {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.dv-sk-cards {
		display: flex;
		flex-direction: column;
		gap: var(--parasol-space-2);
		padding: 0 var(--parasol-space-2) var(--parasol-space-2);
	}
</style>
