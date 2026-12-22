<!--
  Group: which field the rows group by (choices, dates by month, checkboxes…), how the groups are
  ordered, and whether empty groups show. The order is one picker like Group by's: the property's
  own order (a choice's options, or its values either way), A → Z, Manual (drag the groups below),
  or by count. A group can be hidden by itself (its eye in the Manual list, a board column's
  menu); hidden ones are listed to show again. Orders the rows can change hold still while you work (ViewModel.result, the Re-sort toast).
-->
<script lang="ts">
	import { barEdges } from '@parasolui/ui/toolbar'
	import { ParasolIcon } from '@parasolui/ui/icon'
	import { Button } from '@parasolui/ui/button'
	import { Switch } from '@parasolui/ui/switch'
	import { dragRow, draggedOrder, rowSlide, swallowClick } from '@parasolui/ui/drag'
	import { Tag } from '@parasolui/ui/tag'
	import { choiceHue } from '../hue'
	import { flip } from 'svelte/animate'
	import { groupable } from '../core/types'
	import { SUMMARIES } from '../core/summary'
	import { groupBy, type GroupOrder } from '../core/view'
	import { DATE_BY } from '../core/date-groups'
	import type { ViewModel } from '../view-model.svelte'
	import type { Field } from '../core/model'
	import type { IconName } from '@parasolui/ui/icon'
	import { quiet, quietIcon } from '../parts/button-looks'
	import { shellTooltip } from '@parasolui/ui/desktop'
	import PanelPick from './PanelPick.svelte'
	import NewGroup from '../parts/NewGroup.svelte'

	let { vm }: { vm: ViewModel } = $props()

	const options = $derived(vm.source.fields.filter((f) => groupable(f)))
	const current = $derived(vm.view.group ? vm.field(vm.view.group.field) : undefined)
	/** None, then every field rows can group by. */
	const choices = $derived<{ id: string; name: string; icon?: IconName; field: Field | null }[]>([{ id: 'none', name: 'None', field: null }, ...options.map((f) => ({ id: f.id, name: f.name, icon: vm.icon(f), field: f }))])
	const groups = $derived(vm.result.groups ?? [])
	/** Groups hidden one by one (GroupRule.hidden), to show again. */
	const hiddenGroups = $derived(vm.result.hiddenGroups ?? [])

	// The order: a sort order, as Notion and Sheets offer for groups (rule 111), one list like Group by's.
	const order = $derived<GroupOrder>(vm.view.group?.order ?? { by: 'default' })
	type Order = { id: string; label: string; order: GroupOrder }
	const orders = $derived.by<Order[]>(() => {
		const t = current?.type
		const own: Order[] = current?.options
			? [
					{ id: 'default', label: 'Option order', order: { by: 'default' } },
					{ id: 'name-asc', label: 'A → Z', order: { by: 'name', dir: 'asc' } },
					{ id: 'name-desc', label: 'Z → A', order: { by: 'name', dir: 'desc' } },
				]
			: (['asc', 'desc'] as const).map((dir) => ({ id: `default-${dir}`, label: valueDir(t, dir), order: { by: 'default', dir } }))
		return [
			...own,
			{ id: 'manual', label: 'Manual', order: { by: 'manual' } },
			{ id: 'count-asc', label: 'Count, Low → High', order: { by: 'count', dir: 'asc' } },
			{ id: 'count-desc', label: 'Count, High → Low', order: { by: 'count', dir: 'desc' } },
		]
	})
	/** A property's values in order, in its own words. */
	function valueDir(t: string | undefined, dir: 'asc' | 'desc') {
		const up = dir === 'asc'
		if (t === 'date') return up ? 'Old → New' : 'New → Old'
		if (t === 'number') return up ? 'Low → High' : 'High → Low'
		if (t === 'checkbox') return up ? 'Checked → Unchecked' : 'Unchecked → Checked'
		return up ? 'A → Z' : 'Z → A'
	}
	const same = (a: GroupOrder, b: GroupOrder) =>
		a.by === b.by && (a.by === 'manual' || (a.dir ?? (a.by === 'count' ? 'desc' : 'asc')) === (b.dir ?? (b.by === 'count' ? 'desc' : 'asc')))
	const picked = $derived(orders.find((o) => same(o.order, order)))
	/** A view saved with an order this list no longer offers (a summary of a property) still says what it is. */
	const orderLabel = $derived.by(() => {
		if (picked) return picked.label
		if (order.by === 'summary') {
			const f = order.field ? vm.field(order.field) : undefined
			const kind = SUMMARIES.find((k) => k.id === order.kind)?.label ?? 'Summary'
			return `${kind}${f ? ` of ${f.name}` : ''}, ${order.dir === 'asc' ? 'Low → High' : 'High → Low'}`
		}
		return orders[0]?.label ?? ''
	})

	function pickOrder(o: Order) {
		const g = vm.view.group
		if (!g) return
		if (o.order.by === 'manual') g.order = { by: 'manual', keys: groups.map((x) => x.key) }
		else if (o.order.by === 'default' && o.order.dir !== 'desc') g.order = undefined
		else g.order = { ...o.order }
	}

	// Manual: drag a group and the others slide aside, so the list shows where it will land.
	let box = $state<HTMLElement>()
	let drag = $state<{ key: string; from: number; to: number } | null>(null)
	const manual = $derived(drag ? draggedOrder(groups, drag.from, drag.to) : groups)
	function grab(e: PointerEvent, key: string) {
		if (e.button !== 0) return
		const rows = [...(box?.querySelectorAll<HTMLElement>(':scope > [data-group-row]') ?? [])]
		const from = groups.findIndex((g) => g.key === key)
		if (from < 0 || rows.length !== groups.length) return
		e.preventDefault()
		dragRow(e, rows, from, {
			move: (to) => (drag = { key, from, to }),
			end: (to) => {
				drag = null
				if (to === null || to === from) return
				swallowClick()
				const keys = draggedOrder(groups, from, to).map((g) => g.key)
				vm.view.group && (vm.view.group.order = { by: 'manual', keys })
			},
		})
	}
	/** Keyboard: a group moves one step up or down. */
	function nudge(e: KeyboardEvent, key: string) {
		const from = groups.findIndex((g) => g.key === key)
		const by = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0
		const to = from + by
		if (!by || to < 0 || to >= groups.length) return
		e.preventDefault()
		const keys = draggedOrder(groups, from, to).map((g) => g.key)
		vm.view.group && (vm.view.group.order = { by: 'manual', keys })
	}
</script>

<div class="dvp-panel" data-testid="group-panel">
	<div class="dvp-panel-body">
		<!-- Group by and Order share a label column as wide as the longer label, on one line each; the dropdowns take what's left. -->
		<div class="dv-group-rules">
			<div class="dvp-rule">
				<span class="dv-by">Group by</span>
				<PanelPick items={choices} key={(c) => c.id} label={(c) => c.name} icon={(c) => c.icon} selected={(c) => (c.field?.id ?? null) === (current?.id ?? null)} onSelect={(c) => groupBy(vm.view, c.field)} listLabel="Group by" itemTestid={(c) => `group-by-${c.id}`} name="Group by" value={current?.name ?? 'None'} valueIcon={current ? vm.icon(current) : undefined} class="flex-1" testid="group-field" />
		</div>
		{#if vm.view.group && current?.type === 'date'}
			{@const by = DATE_BY.find((d) => d.id === (vm.view.group?.dateBy ?? 'month'))}
			<div class="dvp-rule" data-testid="group-date-by">
				<span class="dv-by w-14">Date by</span>
				<PanelPick items={DATE_BY} key={(d) => d.id} label={(d) => d.label} search={false} selected={(d) => d === by} onSelect={(d) => vm.view.group && (vm.view.group.dateBy = d.id === 'month' ? undefined : d.id)} listLabel="Date by" itemTestid={(d) => `group-date-by-${d.id}`} name="Date by" value={by?.label ?? 'Month'} class="flex-1" testid="group-date-by-pick" />
			</div>
			{#if vm.view.group.dateBy === 'week'}
				<label class="dv-switch">
					<span>Start week on Monday</span>
					<Switch checked={!!vm.view.group.mondays} onCheckedChange={(on) => vm.view.group && (vm.view.group.mondays = on || undefined)} data-testid="group-mondays" />
				</label>
			{/if}
		{/if}
		{#if vm.view.group}
			<div class="dvp-rule" data-testid="group-order">
				<span class="dv-by">Order</span>
				<PanelPick items={orders} key={(o) => o.id} label={(o) => o.label} search={false} selected={(o) => o === picked} onSelect={pickOrder} listLabel="Order groups by" itemTestid={(o) => `group-order-${o.id}`} name="Order groups by" value={orderLabel} class="flex-1" testid="group-order-by" />
			</div>
		{/if}
		</div>
		{#if vm.view.group}
			{#if order.by === 'manual' && groups.length}
				<div class="flex flex-col gap-0.5" class:cursor-grabbing={drag} bind:this={box} role="list" aria-label="Group order" data-testid="group-order-list">
					{#each manual as g (g.key)}
						{@const lifted = drag?.key === g.key}
						<div class="dv-grow" class:lifted role="listitem" data-group-row={g.key} animate:flip={rowSlide(lifted)}>
							<button type="button" class="dv-grow-grab" aria-label="{g.label}: drag to move, or use the arrow keys" data-testid="group-grip-{g.key}" onpointerdown={(e) => grab(e, g.key)} onkeydown={(e) => nudge(e, g.key)}>
								<ParasolIcon name="lucide:grip-vertical" class="size-3.5 shrink-0 text-muted-foreground" />
								{#if g.hue}<Tag hue={choiceHue(g.hue)} label={g.label} size="sm" />{:else}<span class="min-w-0 truncate">{g.label}</span>{/if}
							</button>
							{#if vm.canHideGroups}<Button variant="ghost" size="icon-sm" class="dv-grow-hide {quietIcon}" aria-label="Hide {g.label}" onclick={() => vm.hideGroup(g.key)} data-testid="group-hide-{g.key}" {@attach shellTooltip('Hide')}><ParasolIcon name="lucide:eye-off" class="size-3.5" /></Button>{/if}
						</div>
					{/each}
				</div>
			{/if}
			{#if hiddenGroups.length}
				<div class="flex flex-col gap-0.5" role="list" aria-label="Hidden groups" data-testid="group-hidden-list">
					<span class="dv-by px-0.5 pt-1">Hidden groups</span>
					{#each hiddenGroups as g (g.key)}
						<div class="dv-grow dv-grow-hidden" role="listitem">
							<span class="dv-grow-name">{#if g.hue}<Tag hue={choiceHue(g.hue)} label={g.label} size="sm" />{:else}<span class="min-w-0 truncate">{g.label}</span>{/if}</span>
							<Button variant="ghost" size="icon-sm" class={quietIcon} aria-label="Show {g.label}" onclick={() => vm.showGroup(g.key)} data-testid="group-show-{g.key}" {@attach shellTooltip('Show')}><ParasolIcon name="lucide:eye" class="size-3.5" /></Button>
						</div>
					{/each}
				</div>
			{/if}
			{#if vm.canAddGroup}<NewGroup {vm} class="w-full justify-start" />{/if}
			<label class="dv-switch">
				<span>Hide empty groups</span>
				<Switch checked={!!vm.view.group.hideEmpty} onCheckedChange={(v) => vm.view.group && (vm.view.group.hideEmpty = v)} />
			</label>
		{/if}
	</div>
	{#if vm.view.group && groups.length}
		<div class="dvp-panel-foot" {@attach barEdges()}>
			<Button variant="ghost" size="sm" class={quiet} onclick={() => vm.view.group && (vm.view.group.collapsed = [])}>Expand all</Button>
			<Button variant="ghost" size="sm" class={quiet} onclick={() => vm.view.group && (vm.view.group.collapsed = groups.map((g) => g.key))}>Collapse all</Button>
		</div>
	{/if}
</div>

<style>
	.dv-group-rules {
		display: grid;
		grid-template-columns: max-content minmax(0, 1fr);
		align-items: center;
		column-gap: var(--parasol-space-2);
		row-gap: var(--parasol-space-1-5);
	}
	.dv-group-rules > :global(.dvp-rule) {
		display: contents;
	}
	.dv-by {
		flex-shrink: 0;
		white-space: nowrap;
		color: var(--muted-foreground);
		font-size: var(--parasol-type-label);
	}
	.dv-grow {
		position: relative;
		border-radius: var(--radius-sm);
		background: var(--popover);
	}
	.dv-grow {
		display: flex;
		align-items: center;
	}
	.dv-grow-hidden {
		justify-content: space-between;
		gap: var(--parasol-space-1-5);
		padding-inline-start: var(--parasol-space-1);
		font-size: var(--parasol-type-label);
	}
	.dv-grow-name {
		display: flex;
		min-width: 0;
	}
	/* The eye shows on the row under the pointer or with the focus in it. */
	.dv-grow :global(.dv-grow-hide) {
		flex: none;
		opacity: 0;
	}
	.dv-grow:hover :global(.dv-grow-hide),
	.dv-grow:focus-within :global(.dv-grow-hide) {
		opacity: 1;
	}
	.dv-grow.lifted {
		z-index: 1;
		box-shadow: var(--parasol-elevation-card);
	}
	.dv-grow-grab {
		display: flex;
		align-items: center;
		gap: var(--parasol-space-1-5);
		flex: 1;
		min-width: 0;
		height: var(--parasol-space-7);
		padding-inline: var(--parasol-space-1);
		border-radius: inherit;
		font-size: var(--parasol-type-label);
		text-align: start;
		cursor: grab;
	}
	@media (hover: hover) {
		.dv-grow-grab:hover {
			background: var(--parasol-tint-hover);
		}
	}
	.dv-grow-grab:active {
		cursor: grabbing;
	}
	.dv-switch {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--parasol-space-2);
		padding: var(--parasol-space-1) var(--parasol-space-0-5) 0;
		font-size: var(--parasol-type-label);
	}
</style>
