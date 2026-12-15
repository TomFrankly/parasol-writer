<!--
  The view's right-click menu: the kit ContextMenu, opened from `vm.menu`, which the
  layouts set on a right-click, ⇧F10, the ContextMenu key or the table grip (each knows its own row,
  value and point).
-->
<script lang="ts">
	import * as ContextMenu from '@parasolui/ui/context-menu'
	import type { ViewModel } from '../view-model.svelte'
	import RowActions from './RowActions.svelte'
	let { vm }: { vm: ViewModel } = $props()
	// Mounted with vm.menu already set (its code came after the right-click), the menu opens a frame
	// later: opened as it mounts, the kit menu stays open but draws nothing.
	let mounted = $state(false)
	$effect(() => {
		mounted = true
	})
	const at = $derived(mounted && vm.menu ? { at: { x: vm.menu.x, y: vm.menu.y }, value: vm.menu, keyboard: vm.menu.keyboard } : null)
</script>

<!-- Bound, so the menu also closes when vm.menu is cleared from outside (a long press that moves on to drag). -->
<ContextMenu.Root bind:open={() => mounted && !!vm.menu, (o) => !o && (vm.menu = null)}>
	<ContextMenu.Open {at} />
	<ContextMenu.Content class="min-w-56" data-testid="context-menu">
		{#if vm.menu}<RowActions {vm} row={vm.menu.row} field={vm.menu.field} />{/if}
	</ContextMenu.Content>
</ContextMenu.Root>
