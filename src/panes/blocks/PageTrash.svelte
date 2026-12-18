<!--
  A Block Tree's or a Notes workspace's Trash: the pages moved to it, each with the pages that were
  inside it, and the notes and database rows moved to it (the vault keeps those: page-store's
  `trashRecords`), newest first. Restore puts one back where it was (a page to the top level when
  its parent is gone; a row into its database); Delete Forever and Empty Trash ask first, since
  those can't be undone. Same look as the notes' Trash (TrashDialog).
-->
<script lang="ts">
	import * as Dialog from '@parasolui/ui/dialog'
	import { ParasolIcon } from '@parasolui/ui/icon'
	import { Button } from '@parasolui/ui/button'
	import { Icon } from '@parasolui/ui/icon-picker'
	import type { NodeIcon } from '@parasolui/tree'
	import { blockTree, rowKey, type PageNode } from '../../lib/blocks/block-tree.svelte'
	import type { TrashedRecord } from '../../lib/blocks/page-store'

	let { open = $bindable(false) }: { open?: boolean } = $props()

	type Item = { key: string; title: string; icon: NodeIcon; place: string; at: number | undefined; restore: () => void; purge: () => void }
	const placeOf = (n: PageNode) => (n.parent ? blockTree.path(n.parent).map((p) => p.title || 'Untitled').join(' › ') : 'Top level')
	const within = (id: string) => blockTree.path(id).map((p) => p.title || 'Untitled').join(' › ')

	// The trashed rows are the vault's to list: read when the Trash opens, and again as one goes in or out.
	let rows = $state.raw<TrashedRecord[]>([])
	$effect(() => {
		void blockTree.dbs.trashRev
		if (!open) return
		let live = true
		void blockTree.trashedRows().then((r) => live && (rows = r))
		return () => (live = false)
	})
	const items = $derived<Item[]>(
		[
			...blockTree.trashed().map((n) => ({ key: n.id, title: n.title || 'Untitled', icon: n.icon ?? (n.kind === 'database' ? (n.folder ? 'lucide:folder' : 'lucide:database') : 'lucide:file-text'), place: placeOf(n), at: n.trashed, restore: (): void => blockTree.restore(n.id), purge: (): void => blockTree.purge(n.id) })),
			...rows.map((r) => ({ key: rowKey(r.db, r.id), title: r.title || 'Untitled', icon: 'lucide:file-text', place: within(r.db), at: r.trashed, restore: (): void => void blockTree.restoreRow(r.db, r.id), purge: (): void => void blockTree.purgeRow(r.db, r.id) })),
		].sort((a, b) => (b.at ?? 0) - (a.at ?? 0)),
	)
	const what = $derived(blockTree.notes ? 'Notes, folders and rows' : 'Pages and rows')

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

	let doomed = $state<Item[] | null>(null)
	let asking = $state(false)
	function ask(list: Item[]) {
		doomed = list
		asking = true
	}
	function purge() {
		for (const n of doomed ?? []) n.purge()
		doomed = null
	}
	const doomedTitle = $derived(doomed?.length === 1 ? `Delete “${doomed[0].title}” forever?` : `Delete ${doomed?.length ?? 0} items forever?`)
</script>

<Dialog.Root bind:open>
	<Dialog.Content look="surface" size="md" growCard={false} data-testid="trash-dialog">
		<Dialog.Header>
			<Dialog.Title>Trash</Dialog.Title>
			<Dialog.Description>{what} you moved to the Trash, with what was inside them.</Dialog.Description>
		</Dialog.Header>
		<Dialog.Body>
			{#if items.length}
				<ul class="pw-trash" data-testid="trash-list">
					{#each items as n (n.key)}
						<li class="pw-trash-row" data-testid="trash-row">
							<Icon value={n.icon} size="1rem" class="shrink-0 text-muted-foreground" />
							<span class="flex min-w-0 flex-1 flex-col">
								<span class="truncate">{n.title}</span>
								<span class="text-caption truncate text-muted-foreground">{n.place}</span>
							</span>
							<span class="text-caption text-muted-foreground tabular-nums">{ago(n.at)}</span>
							<Button variant="ghost" size="sm" onclick={n.restore} data-testid="trash-restore"><ParasolIcon name="lucide:undo-2" class="size-4" />Restore</Button>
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
	<Dialog.Danger bind:open={asking} title={doomedTitle} description="This can’t be undone. What’s inside goes too." actionLabel="Delete Forever" onconfirm={purge} data-testid="trash-purge-confirm" />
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
