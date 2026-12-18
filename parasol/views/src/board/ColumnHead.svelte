<!--
  A board column's header: its name (the option's pill) and count, Collapse and New. Its name is a
  menu (a click or a right-click on the header): Rename, Color and Delete when the column is a
  choice's option the view can change (ViewModel.canEditGroups), and Hide (ViewModel.hideGroup).
  Pressing the header and dragging moves the column (`ongrab`, Board.svelte); on a touch screen the
  header is held a moment first, and held still it opens the name's menu.
-->
<script lang="ts">
	import * as DropdownMenu from '@parasolui/ui/dropdown-menu'
	import { ParasolIcon } from '@parasolui/ui/icon'
	import { Button } from '@parasolui/ui/button'
	import { Tag } from '@parasolui/ui/tag'
	import { InlineEdit } from '@parasolui/ui/inline-edit'
	import { HuePicker } from '@parasolui/ui/hue-picker'
	import { shellTooltip } from '@parasolui/ui/desktop'
	import { isContextMenuKey } from '@parasolui/ui/context-menu'
	import type { Hue } from '@parasolui/tokens/hues'
	import { choiceHue } from '../hue'
	import { NO_GROUP } from '../core/types'
	import { rowCount, type RowGroup } from '../core/query'
	import type { ViewModel } from '../view-model.svelte'

	let { vm, g, ongrab }: {
		vm: ViewModel
		/** The column's group. */
		g: RowGroup
		/** A press on the header that may turn into a drag to move the column. `menu` opens the name's menu (a long press on a touch screen), and returns how to close it. */
		ongrab?: (e: PointerEvent, menu: () => () => void) => void
	} = $props()

	let open = $state(false)
	let renaming = $state(false)
	/** Rename, Color and Delete: the column is an option of a choice the view can change. */
	const editable = $derived(vm.canEditGroups && g.key !== NO_GROUP)
	const hideable = $derived(vm.canHideGroups && !!vm.result.groups)
	const hasMenu = $derived(editable || hideable)
	const hue = $derived((g.hue ? choiceHue(g.hue) : 'gray') as Hue)

	function grab(e: PointerEvent) {
		if (e.button !== 0 || !ongrab) return
		// Collapse, New and the name field are their own.
		const t = e.target as HTMLElement
		if (t.closest('input') || (t.closest('button') && !t.closest('[data-column-grab]'))) return
		e.preventDefault()
		ongrab(e, () => {
			if (hasMenu) open = true
			return () => (open = false)
		})
	}
	function menu(e: MouseEvent) {
		if (!hasMenu || (e.target as HTMLElement).closest('input')) return
		e.preventDefault()
		open = true
	}
</script>

<!-- svelte-ignore a11y_interactive_supports_focus (the board holds the focus for its keys; the name is the menu's button; a press anywhere on the header may start a drag) -->
<div class="dv-head" class:grabs={!!ongrab} role="gridcell" onpointerdown={grab} oncontextmenu={menu} data-testid="board-column-head">
	{#if renaming}
		<InlineEdit editing value={g.label} label="Name of {g.label}" placeholder="Group name" fieldClass="my-0 h-7 min-w-0 flex-1 px-1.5 py-0 text-label" oncommit={(text) => (text && vm.renameGroup(g.key, text), (renaming = false))} oncancel={() => (renaming = false)} data-testid="board-column-rename" />
	{:else if hasMenu}
		<DropdownMenu.Root bind:open>
			<DropdownMenu.Trigger>
				{#snippet child({ props })}
					<Button
						{...props}
						variant="ghost"
						size="sm"
						class="dv-name h-7 min-w-0 shrink justify-start px-1.5 font-medium"
						data-column-grab
						data-testid="board-column-menu"
						onclick={() => (open = !open)}
						onkeydown={(e) => {
							if (!isContextMenuKey(e)) return
							e.preventDefault()
							open = true
						}}
					>
						{#if g.hue}<Tag hue={choiceHue(g.hue)} label={g.label} size="sm" />{:else}<span class="dv-label" {@attach shellTooltip({ text: g.label, truncated: true })}>{g.label}</span>{/if}
					</Button>
				{/snippet}
			</DropdownMenu.Trigger>
			<DropdownMenu.Content align="start">
				{#if editable}
					<DropdownMenu.Item onSelect={() => (renaming = true)} data-testid="board-column-rename-item"><ParasolIcon name="lucide:pencil" />Rename</DropdownMenu.Item>
					<DropdownMenu.Sub>
						<DropdownMenu.SubTrigger data-testid="board-column-color"><ParasolIcon name="lucide:palette" />Color</DropdownMenu.SubTrigger>
						<DropdownMenu.SubContent class="p-2">
							<HuePicker label="Color of {g.label}" value={hue} onchange={(h) => (vm.colorGroup(g.key, h), (open = false))} />
						</DropdownMenu.SubContent>
					</DropdownMenu.Sub>
				{/if}
				{#if hideable}
					<DropdownMenu.Item onSelect={() => vm.hideGroup(g.key)} data-testid="board-column-hide"><ParasolIcon name="lucide:eye-off" />Hide</DropdownMenu.Item>
				{/if}
				{#if editable}
					<DropdownMenu.Separator />
					<DropdownMenu.Item variant="destructive" onSelect={() => vm.deleteGroup(g.key)} data-testid="board-column-delete"><ParasolIcon name="lucide:trash-2" />Delete</DropdownMenu.Item>
				{/if}
			</DropdownMenu.Content>
		</DropdownMenu.Root>
	{:else}
		<span class="dv-plain">{#if g.hue}<Tag hue={choiceHue(g.hue)} label={g.label} size="sm" />{:else}<span class="dv-label font-medium" {@attach shellTooltip({ text: g.label, truncated: true })}>{g.label}</span>{/if}</span>
	{/if}
	<span class="dv-count">{rowCount(g).toLocaleString()}</span>{#if g.measure}<span class="dv-count">{g.measure}</span>{/if}
	<span class="flex-1"></span>
	{#if vm.result.groups}
		<Button variant="ghost" size="icon-sm" class="size-6" aria-label="Collapse {g.label}" onclick={() => vm.toggleGroup(g.key)} {@attach shellTooltip({ text: 'Collapse' })}><ParasolIcon name="lucide:chevrons-right-left" class="size-3.5" /></Button>
	{/if}
	{#if vm.source.addRow}
		<Button variant="ghost" size="icon-sm" class="size-6" aria-label="New in {g.label}" onclick={() => (g.key ? vm.addRowIn(g.key) : vm.addRow())} data-testid="board-add" {@attach shellTooltip({ text: 'New' })}><ParasolIcon name="lucide:plus" class="size-3.5" /></Button>
	{/if}
</div>

<style>
	.dv-head {
		display: flex;
		align-items: center;
		gap: var(--parasol-space-2);
		min-height: var(--parasol-space-10);
		/* The cards' own inset (Board.svelte), so the name's pill starts at their left edge and New ends at their right. */
		padding: 0 var(--dv-column-inset, var(--parasol-space-2));
		white-space: nowrap;
	}
	/* The name is a button: its padding and border hang outside, so the pill in it (not its hover fill) is what lines up with the cards. */
	.dv-head :global(.dv-name) {
		margin-inline-start: calc(-1 * (var(--parasol-space-1-5) + 1px));
	}
	.dv-head.grabs {
		cursor: grab;
	}
	.dv-head.grabs:active {
		cursor: grabbing;
	}
	.dv-plain {
		display: flex;
		min-width: 0;
	}
	/* A Tag keeps its width elsewhere (flex: none); here the name is what gives way. */
	.dv-head :global(.parasol-tag) {
		flex-shrink: 1;
	}
	.dv-label {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.dv-count {
		color: var(--muted-foreground);
		font-variant-numeric: tabular-nums;
		font-size: var(--parasol-type-label);
	}
</style>
