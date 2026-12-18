<!--
  A Block Tree's Trash: the pages moved to it, newest first, each with the pages that were inside
  it. Restore puts one back where it was (to the top level when that page is gone); Delete Forever
  and Empty Trash ask first, since those can't be undone. Same look as the notes' Trash (TrashDialog).
-->
<script lang="ts">
	import * as Dialog from '@parasolui/ui/dialog'
	import { ParasolIcon } from '@parasolui/ui/icon'
	import { Button } from '@parasolui/ui/button'
	import { Icon } from '@parasolui/ui/icon-picker'
	import { blockTree, type PageNode } from '../../lib/blocks/block-tree.svelte'

	let { open = $bindable(false) }: { open?: boolean } = $props()

	const items = $derived([...blockTree.trashed()].sort((a, b) => (b.trashed ?? 0) - (a.trashed ?? 0)))
	const placeOf = (n: PageNode) => (n.parent ? blockTree.path(n.parent).map((p) => p.title || 'Untitled').join(' › ') : 'Top level')

	const when = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' })
	function ago(t: number | undefined) {
		if (t === undefined) return ''
		const s = Math.round((t - Date.now()) / 1000)
		if (s > -60) return 'Just now'
		const m = Math.round(s / 60)
		if (m > -60) return when.format(m, 'minute')
		const h = Math.round(m / 60)
		return h > -24 ? when.format(h, 'hour') : when.format(Math.round(h / 24), 'day')
	}

	let doomed = $state<PageNode[] | null>(null)
	let asking = $state(false)
	function ask(list: PageNode[]) {
		doomed = list
		asking = true
	}
	function purge() {
		for (const n of doomed ?? []) blockTree.purge(n.id)
		doomed = null
	}
	const doomedTitle = $derived(doomed?.length === 1 ? `Delete “${doomed[0].title || 'Untitled'}” forever?` : `Delete ${doomed?.length ?? 0} pages forever?`)
</script>

<Dialog.Root bind:open>
	<Dialog.Content look="surface" size="md" growCard={false} data-testid="trash-dialog">
		<Dialog.Header>
			<Dialog.Title>Trash</Dialog.Title>
			<Dialog.Description>Pages you moved to the Trash, with the pages inside them.</Dialog.Description>
		</Dialog.Header>
		<Dialog.Body>
			{#if items.length}
				<ul class="pw-trash" data-testid="trash-list">
					{#each items as n (n.id)}
						<li class="pw-trash-row" data-testid="trash-row">
							<Icon value={n.icon ?? 'lucide:file-text'} size="1rem" class="shrink-0 text-muted-foreground" />
							<span class="flex min-w-0 flex-1 flex-col">
								<span class="truncate">{n.title || 'Untitled'}</span>
								<span class="text-caption truncate text-muted-foreground">{placeOf(n)}</span>
							</span>
							<span class="text-caption text-muted-foreground tabular-nums">{ago(n.trashed)}</span>
							<Button variant="ghost" size="sm" onclick={() => blockTree.restore(n.id)} data-testid="trash-restore"><ParasolIcon name="lucide:undo-2" class="size-4" />Restore</Button>
							<Button variant="ghost" size="sm" class="hover:text-destructive" onclick={() => ask([n])} data-testid="trash-purge"><ParasolIcon name="lucide:trash-2" class="size-4" />Delete Forever</Button>
						</li>
					{/each}
				</ul>
			{:else}
				<p class="text-body text-muted-foreground" data-testid="trash-empty">The Trash is empty.</p>
			{/if}
		</Dialog.Body>
		{#if items.length}
			<Dialog.Footer>
				<Button variant="outline" class="hover:text-destructive" onclick={() => ask([...items])} data-testid="trash-empty-all">Empty Trash</Button>
			</Dialog.Footer>
		{/if}
	</Dialog.Content>
</Dialog.Root>
{#if doomed}
	<Dialog.Danger bind:open={asking} title={doomedTitle} description="This can’t be undone. The pages inside go too." actionLabel="Delete Forever" onconfirm={purge} data-testid="trash-purge-confirm" />
{/if}

<style>
	.pw-trash {
		display: flex;
		flex-direction: column;
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.pw-trash-row {
		display: flex;
		align-items: center;
		gap: var(--parasol-space-2);
		min-height: var(--parasol-row-h);
		padding-block: var(--parasol-space-1-5);
		border-bottom: 1px solid var(--border-subtle);
	}
	.pw-trash-row:last-child {
		border-bottom: 0;
	}
</style>
