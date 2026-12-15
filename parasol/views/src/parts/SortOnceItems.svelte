<!--
  Sort once, as a submenu: the row menu's "Sort sub-items" (a parent's sub-items) and
  a group's ⋯ menu "Sort items" (the group's rows). Each common order puts the rows in that order
  once, as their own order; the view stays in its own (Manual) order. "Sort sub-items too" (not for
  a parent's own sub-items) sorts each level under them as well. Custom sort… opens a dialog of
  sort rules (SortOnceDialog). Lives in a DropdownMenu or the kit ContextMenu.
-->
<script lang="ts">
	import * as DropdownMenu from '@parasolui/ui/dropdown-menu'
	import { ParasolIcon } from '@parasolui/ui/icon'
	import type { SortOnceScope, ViewModel } from '../view-model.svelte'

	let { vm, scope, label, testid = 'sort-once' }: {
		/** The view model whose rows it sorts. */
		vm: ViewModel
		/** The rows it sorts: a parent's sub-items (`parent`) or a group's rows (`group`). */
		scope: Omit<SortOnceScope, 'subitems'>
		/** The submenu's label, such as "Sort sub-items" or "Sort items". */
		label: string
		/** The submenu's data-testid; each order's item adds its key (`sort-once-…`). Default: 'sort-once'. */
		testid?: string
	} = $props()

	/** Whether "Sort sub-items too" is offered: the view has sub-items and these aren't a parent's own. */
	const deepens = $derived(!!vm.view.subitems && scope.parent === undefined)
	let deep = $state(true)
	const full = (): SortOnceScope => ({ ...scope, subitems: deepens && deep })
</script>

<DropdownMenu.Sub>
	<DropdownMenu.SubTrigger data-testid={testid}><ParasolIcon name="lucide:arrow-down-up" />{label}</DropdownMenu.SubTrigger>
	<DropdownMenu.SubContent class="min-w-56" data-testid="{testid}-menu">
		{#each vm.sortOnceOrders as o (o.key)}
			<DropdownMenu.Item onSelect={() => vm.sortOnce(o.rules, full())} data-testid="{testid}-{o.key}"><DropdownMenu.ItemText text={o.label} /></DropdownMenu.Item>
		{/each}
		{#if deepens}
			<DropdownMenu.Separator />
			<DropdownMenu.CheckboxItem bind:checked={deep} data-testid="{testid}-deep">Sort sub-items too</DropdownMenu.CheckboxItem>
		{/if}
		<DropdownMenu.Separator />
		<DropdownMenu.Item onSelect={() => (vm.sortAsk = full())} data-testid="{testid}-custom"><ParasolIcon name="lucide:list-filter" />Custom sort…</DropdownMenu.Item>
	</DropdownMenu.SubContent>
</DropdownMenu.Sub>
