<!--
  Before a row's title, when the view nests sub-items (ViewConfig.subitems): in a table or list, the
  row's indent and, on a parent, the toggle that shows or hides its sub-items; on a card, a button
  with how many it has, which shows them as cards after it. RowIcon draws it.

  Which parents are open lives on the view model (`openRows`), not in the saved view, as in Notion.
  The count is of the parent's sub-items in the view; when a filter or the search leaves some out it
  says so ("Show 1 of 3 sub-items"), and a parent with none that pass has no toggle. A greyed parent
  (shown only for its sub-items) is always open, so it has no toggle either.

  In a list on a phone the two come apart (`part`): the indent stays before the row and the toggle
  goes to the row's end, as Todoist's app has it, so a thumb reaching for a row's checkbox can't
  catch the toggle instead.

  Keyboard: the toggle is a kit Button, a Tab stop like a row's Open button; Enter and Space press
  it. The row's menu (⌘/) has the same action as "Show sub-items" / "Hide sub-items".
-->
<script lang="ts">
	import { ParasolIcon } from '@parasolui/ui/icon'
	import { Button } from '@parasolui/ui/button'
	import { shellTooltip } from '@parasolui/ui/desktop'
	import type { ViewModel } from '../view-model.svelte'
	import { subitemsLabel } from './items'

	let {
		vm,
		id,
		place,
		part = 'both',
	}: {
		vm: ViewModel
		id: string
		/** Which layout draws it. */
		place: 'table' | 'list' | 'card'
		/** Both the indent and the toggle (before the title), the indent alone, or the toggle alone (at a phone row's end). */
		part?: 'both' | 'indent' | 'toggle'
	} = $props()

	const depth = $derived(vm.result.depth?.[id] ?? 0)
	const count = $derived(vm.result.subitems?.[id])
	const shown = $derived(vm.result.dim?.[id] ? 0 : (count?.shown ?? 0))
	const open = $derived(vm.openRows.has(id))
	const label = $derived(count ? subitemsLabel(count, open) : '')
	const left = $derived(count ? count.total - count.shown : 0)
	const tip = $derived(!open && left ? `${label} · ${left.toLocaleString()} filtered out` : label)

	// The press is the toggle's alone: it doesn't select, drag or open the row, and the layout's keys don't take Enter or Space from it.
	const own = (e: Event) => e.stopPropagation()
	const key = (e: KeyboardEvent) => (e.key === 'Enter' || e.key === ' ') && e.stopPropagation()
</script>

{#if place !== 'card' && part === 'indent'}
	<span class="dv-sub-indent" style:--dv-depth={depth} data-testid="subitem-lead" data-depth={depth}></span>
{:else if place !== 'card'}
	<span class={['dv-sub', part === 'toggle' && 'end']} style:--dv-depth={depth} data-testid={part === 'toggle' ? 'subitem-end' : 'subitem-lead'} data-depth={depth}>
		{#if shown}
			<Button variant="ghost" size="icon-xs" class="dv-sub-toggle size-5 text-muted-foreground" aria-expanded={open} aria-label={label} onpointerdown={own} ondblclick={own} onkeydown={key} onclick={() => vm.toggleOpen(id)} data-testid="subitem-toggle" {@attach shellTooltip({ text: tip })}><ParasolIcon name={open ? 'lucide:chevron-down' : 'lucide:chevron-right'} class="size-3.5" /></Button>
		{/if}
	</span>
{:else if shown && count}
	<Button variant="ghost" size="xs" class="dv-sub-count h-5 flex-none gap-0.5 px-1 font-normal text-muted-foreground" aria-expanded={open} aria-label={label} onpointerdown={own} ondblclick={own} onkeydown={key} onclick={() => vm.toggleOpen(id)} data-testid="subitem-count" {@attach shellTooltip({ text: tip })}><ParasolIcon name="lucide:corner-down-right" class="size-3" />{count.shown === count.total ? count.total.toLocaleString() : `${count.shown.toLocaleString()} of ${count.total.toLocaleString()}`}</Button>
{/if}

<style>
	/* The indent: one toggle's width for each level, and the toggle's own place (kept on a row without one, so titles line up). */
	.dv-sub {
		display: inline-flex;
		flex: none;
		align-items: center;
		justify-content: flex-end;
		inline-size: calc((var(--dv-depth) + 1) * var(--parasol-space-5));
		margin-inline-end: var(--parasol-space-1);
		vertical-align: middle;
	}
	/* A phone row's indent: one toggle's width a level, the toggle itself being at the row's end. */
	.dv-sub-indent {
		display: inline-block;
		flex: none;
		inline-size: calc(var(--dv-depth) * var(--parasol-space-5));
	}
	/* The toggle at a phone row's end: its own place, kept on a row without one so the ends line up. */
	.dv-sub.end {
		inline-size: var(--parasol-space-5);
		margin-inline: var(--parasol-space-1) 0;
	}
	:global(.dv-sub-count) {
		margin-inline-end: var(--parasol-space-1-5);
	}
</style>
