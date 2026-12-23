<!--
  The toolbar's Filter or Sort button while the view has a filter bar (ViewHost `filterBar`), as
  Notion's: on a view with no filters and no sorts it lists the properties, and picking one adds
  it and shows the bar with its chip; once the view has any, it shows and hides the bar of chips
  (vm.bar), which is shut when a view opens. Its count is the filters' or sorts' number, as the
  panel buttons' is.
-->
<script lang="ts" generics="T">
	import type { Snippet } from 'svelte'
	import { ParasolIcon } from '@parasolui/ui/icon'
	import { Button } from '@parasolui/ui/button'
	import { NumberRoll } from '@parasolui/ui/number-roll'
	import { shellTooltip } from '@parasolui/ui/desktop'
	import type { IconName } from '@parasolui/ui/icon'
	import type { ViewModel } from '../view-model.svelte'
	import PanelPick from './PanelPick.svelte'

	let {
		vm,
		icon,
		label,
		count = 0,
		keys,
		testid,
		has,
		open = $bindable(false),
		items,
		key,
		name,
		itemIcon,
		onSelect,
		row,
		itemTestid,
	}: {
		vm: ViewModel
		icon: IconName
		/** Its tooltip and accessible name ("Filter"). */
		label: string
		count?: number
		keys?: string
		testid: string
		/** The bar has chips to show: the button shows and hides it instead of listing the properties. */
		has: boolean
		/** Whether the properties' list is open. */
		open?: boolean
		items: T[]
		key: (item: T) => string
		name: (item: T) => string
		itemIcon?: (item: T) => IconName | undefined
		onSelect: (item: T) => void
		row?: Snippet<[T]>
		itemTestid?: (item: T) => string | undefined
	} = $props()

	const countId = `dv-bar-count-${Math.random().toString(36).slice(2, 8)}`
</script>

{#snippet face(props: Record<string, unknown>)}
	<Button {...props} variant="ghost" size="sm" class={['text-muted-foreground gap-1.5 px-2 font-normal', count > 0 && 'text-primary hover:text-primary']} aria-describedby={count > 0 ? countId : undefined} aria-keyshortcuts={keys} data-testid={testid} {@attach shellTooltip({ text: label, keys })}>
		<ParasolIcon name={icon} class="size-4 shrink-0" />
		<span class="sr-only">{label}</span>
		{#if count > 0}<span class="dv-bar-count" aria-hidden="true"><NumberRoll value={count} /></span>{/if}
	</Button>
	{#if count > 0}<span id={countId} hidden>{count} active</span>{/if}
{/snippet}

{#if has}
	{@render face({ 'aria-pressed': vm.bar, onclick: () => (vm.bar = !vm.bar) })}
{:else}
	<PanelPick bind:open {items} {key} label={name} icon={itemIcon} {onSelect} {row} {itemTestid} listLabel={vm.words.Properties} placeholder="Find {vm.words.aProperty}" align="end">
		{#snippet button({ props })}{@render face(props)}{/snippet}
	</PanelPick>
{/if}

<style>
	.dv-bar-count {
		min-width: var(--parasol-space-4);
		padding: 0 var(--parasol-space-1);
		border-radius: var(--parasol-radius-full);
		background: color-mix(in oklab, var(--primary) 14%, transparent);
		font-size: var(--parasol-type-caption);
		font-weight: 600;
		font-variant-numeric: tabular-nums;
	}
</style>
