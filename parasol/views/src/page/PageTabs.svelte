<!--
  A page's tabs (page/layout.ts): the Content tab and each relation shown as a tab, as Notion's
  tabbed page layout has them, under the title and properties. The kit's tab switcher, the same as
  the view toolbar's (ViewTabs), so every switcher in an app looks alike. It never wraps: the bar
  measures itself (fitBar) and the last tabs fold into an "N more" menu one by one (the tab you're
  on always keeps a tab, rule 105), then the labels go, then every tab folds into one menu.
  A tab's `count` follows its name as a view tab's does (TabCount): `null` while it isn't known yet.
-->
<script lang="ts">
	import * as DropdownMenu from '@parasolui/ui/dropdown-menu'
	import { ParasolIcon } from '@parasolui/ui/icon'
	import { Button } from '@parasolui/ui/button'
	import { SegmentedControl, TabCount, shellTooltip, tabCount, tabCountName, type TabCountValue } from '@parasolui/ui/desktop'
	import { barEdges, fitBar } from '@parasolui/ui/toolbar'
	import { Icon } from '@parasolui/ui/icon-picker'
	import type { Snippet } from 'svelte'
	import type { ShownTab } from './layout'
	import { quiet } from '../parts/button-looks'

	let {
		tabs,
		value,
		onchange,
		count,
		end,
	}: {
		/** The tabs to show, in order: Content and each relation shown as a tab. */
		tabs: ShownTab[]
		/** The tab showing. */
		value: string
		/** Gets the id of the tab picked. */
		onchange: (id: string) => void
		/** A number after a tab's name (a relation's related rows): `null` while it isn't known yet (a placeholder holds two figures' room, so the tab doesn't move when it arrives), `undefined` for none. The number is part of the tab's name ("Orders, 3"). */
		count?: (tab: ShownTab) => TabCountValue
		/** Drawn after the tabs (the app's own buttons). */
		end?: Snippet
	} = $props()

	let fit = $state(0)
	const toFold = $derived(Math.max(0, tabs.length - 1))
	const fold = $derived(Math.min(fit, toFold))
	const step = $derived(Math.max(0, fit - toFold))
	const collapsed = $derived(step >= 2)
	const room = $derived(collapsed ? tabs.length : Math.max(1, tabs.length - fold))
	/** The tab showing always has a tab: folded away, it takes the last shown tab's place. */
	const order = $derived.by(() => {
		const at = tabs.findIndex((t) => t.id === value)
		if (at < room) return tabs
		const rest = tabs.filter((t) => t.id !== value)
		rest.splice(room - 1, 0, tabs[at])
		return rest
	})
	const countOf = (t: ShownTab) => tabCount(count?.(t))
	const options = $derived((collapsed ? tabs : order.slice(0, room)).map((t) => ({ value: t.id, label: t.name, name: tabCountName(t.name, countOf(t)), count: countOf(t) })))
	const hidden = $derived(collapsed ? [] : order.slice(room))
	const byId = $derived(new Map(tabs.map((t) => [t.id, t])))
</script>

<div class="dv-page-tabs" data-testid="page-tabs" {@attach barEdges()} {@attach fitBar({ steps: toFold + 2, step: () => fit, set: (n) => (fit = n) })}>
	<SegmentedControl kind="tabs" label="Page tabs" {value} {options} labels={step >= 1 ? 'hide' : 'show'} {collapsed} fit={false} onchange={(id) => onchange(id)}>
		{#snippet item(o)}
			<Icon value={byId.get(o.value)?.icon} size="0.875rem" /><span class="parasol-seg-label" data-testid="page-tab-{o.value}">{o.label}</span>{#if o.count !== undefined && step < 1}{' '}<TabCount count={o.count} data-testid="page-tab-count-{o.value}" />{/if}
		{/snippet}
	</SegmentedControl>
	{#if hidden.length}
		<DropdownMenu.Root>
			<DropdownMenu.Trigger>
				{#snippet child({ props })}
					<Button {...props} variant="ghost" size="sm" class={quiet} aria-label="{hidden.length} more tabs" data-testid="page-tabs-more" {@attach shellTooltip({ text: 'Tabs that don’t fit' })}>{hidden.length} more<ParasolIcon name="lucide:chevron-down" class="size-3 opacity-60" /></Button>
				{/snippet}
			</DropdownMenu.Trigger>
			<DropdownMenu.Content align="start" class="min-w-56">
				{#each hidden as t (t.id)}
					<DropdownMenu.Item onSelect={() => onchange(t.id)} data-testid="page-tabs-more-{t.id}"><Icon value={t.icon} size="1rem" /><DropdownMenu.ItemText text={t.name} />{#if typeof countOf(t) === 'number'}<DropdownMenu.Shortcut>{countOf(t)}</DropdownMenu.Shortcut>{/if}</DropdownMenu.Item>
				{/each}
			</DropdownMenu.Content>
		</DropdownMenu.Root>
	{/if}
	{#if end}<span class="dv-page-tabs-end">{@render end()}</span>{/if}
</div>

<style>
	/* fitBar measures what each form needs, so nothing in the bar shrinks or wraps. */
	/* In a page's column (PageShell) it has no padding of its own: the column places it. Stacked
	   under a PageHeader in a DesktopShell page, it pads by the bar gutter, less what its first
	   tab's padding hangs out (barEdges), so its first icon lines up with the header's glyphs. */
	.dv-page-tabs {
		padding-inline: calc(var(--parasol-bar-gutter, 0px) - var(--parasol-bar-hang-start, 0px)) calc(var(--parasol-bar-gutter, 0px) - var(--parasol-bar-hang-end, 0px));
		display: flex;
		align-items: center;
		gap: var(--parasol-space-0-5);
		min-width: 0;
		flex-wrap: nowrap;
		white-space: nowrap;
	}
	.dv-page-tabs > :global(*) {
		flex-shrink: 0;
	}
	.dv-page-tabs-end {
		display: inline-flex;
		align-items: center;
		margin-inline-start: auto;
	}
</style>
