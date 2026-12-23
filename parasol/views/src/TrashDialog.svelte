<!--
  Trash (⋯ → Trash, for a source with a trash: DataSource.trashed): the rows deleted from the view
  and not brought back, newest first, with when each went. Restore puts a row back where it was (an
  undo step); Delete forever asks first, then the source lets it go for good.
-->
<script lang="ts">
	import * as Dialog from '@parasolui/ui/dialog'
	import { ParasolIcon } from '@parasolui/ui/icon'
	import { Button } from '@parasolui/ui/button'
	import type { TrashedRow } from './core/model'
	import type { ViewModel } from './view-model.svelte'
	import { quiet } from './parts/button-looks'

	let {
		vm,
		container = null,
	}: {
		/** The view's model: its source's trash, and whether Trash is open (`vm.trashOpen`). */
		vm: ViewModel
		/** Draws the dialog inside this element instead of over the window (ViewHost's `container`). */
		container?: HTMLElement | null
	} = $props()

	const rows = $derived(vm.trashOpen ? (vm.source.trashed?.() ?? []) : [])
	let doomed = $state<TrashedRow | null>(null)
	let asking = $state(false)

	const when = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' })
	function ago(t: number) {
		const s = Math.round((t - Date.now()) / 1000)
		if (s > -60) return 'Just now'
		const m = Math.round(s / 60)
		if (m > -60) return when.format(m, 'minute')
		const h = Math.round(m / 60)
		return h > -24 ? when.format(h, 'hour') : when.format(Math.round(h / 24), 'day')
	}
	function title(r: TrashedRow) {
		const v = vm.primary ? r.values[vm.primary.id] : null
		return typeof v === 'string' && v.trim() ? v : 'Untitled'
	}
	function restore(r: TrashedRow) {
		vm.source.restoreRows?.([r.id])
		vm.tell(`Restored ${title(r)}`)
	}
	function purge() {
		if (doomed) vm.source.purgeRows?.([doomed.id])
		doomed = null
	}
</script>

<Dialog.Root open={vm.trashOpen} onOpenChange={(o) => !o && (vm.trashOpen = false)}>
	<Dialog.Content look="surface" size="md" growCard={false} {container} data-testid="trash-dialog">
		<Dialog.Header>
			<Dialog.Title>Trash</Dialog.Title>
			<Dialog.Description>{vm.words.Rows} deleted from this view. Restore puts one back where it was.</Dialog.Description>
		</Dialog.Header>
		<Dialog.Body>
			{#if rows.length}
				<ul class="dv-trash" data-testid="trash-list">
					{#each rows as r (r.id)}
						<li class="dv-trash-row" data-testid="trash-row">
							<span class="min-w-0 flex-1 truncate">{title(r)}</span>
							<span class="text-caption text-muted-foreground tabular-nums">{ago(r.deleted)}</span>
							<Button variant="ghost" size="sm" class={quiet} onclick={() => restore(r)} data-testid="trash-restore"><ParasolIcon name="lucide:undo-2" class="size-4" />Restore</Button>
							<Button variant="ghost" size="sm" class={[quiet, 'hover:text-destructive']} onclick={() => ((doomed = r), (asking = true))} data-testid="trash-purge"><ParasolIcon name="lucide:trash-2" class="size-4" />Delete forever</Button>
						</li>
					{/each}
				</ul>
			{:else}
				<p class="text-body text-muted-foreground" data-testid="trash-empty">Nothing in the trash.</p>
			{/if}
		</Dialog.Body>
	</Dialog.Content>
</Dialog.Root>
{#if doomed}
	<Dialog.Danger bind:open={asking} {container} title="Delete {title(doomed)} forever?" description="It can’t be restored or undone." actionLabel="Delete forever" onconfirm={purge} data-testid="trash-purge-confirm" />
{/if}

<style>
	.dv-trash {
		display: flex;
		flex-direction: column;
		max-height: 60vh;
		overflow-y: auto;
	}
	.dv-trash-row {
		display: flex;
		align-items: center;
		gap: var(--parasol-space-2);
		min-height: var(--parasol-space-8);
		font-size: var(--parasol-type-body);
	}
</style>
