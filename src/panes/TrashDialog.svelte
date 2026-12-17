<!--
  Trash: what was moved to the Trash from the open folders, newest first. Each item is in its
  folder's hidden .parasol/trash, kept for 30 days. Restore puts it back where it was (⌘Z takes it
  back again); Delete Forever and Empty Trash ask first, since those can't be undone.
-->
<script lang="ts">
	import * as Dialog from '@parasolui/ui/dialog'
	import { ParasolIcon } from '@parasolui/ui/icon'
	import { Button } from '@parasolui/ui/button'
	import type { Trashed, Workspace } from '../lib/workspace/workspace.svelte'

	let {
		open = $bindable(false),
		ws,
		onrestore,
		onerror,
	}: {
		open?: boolean
		ws: Workspace
		/** Put back: the caller records the step (for Undo) and shows the note or folder. */
		onrestore: (t: Trashed) => Promise<void>
		onerror: (message: string) => void
	} = $props()

	let items = $state<Trashed[] | null>(null)
	async function load() {
		try {
			items = await ws.trashed()
		} catch (e) {
			onerror((e as Error).message)
			items = []
		}
	}
	$effect(() => {
		if (open) void load()
		else items = null
	})

	const when = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' })
	function ago(t: number) {
		if (!Number.isFinite(t)) return ''
		const s = Math.round((t - Date.now()) / 1000)
		if (s > -60) return 'Just now'
		const m = Math.round(s / 60)
		if (m > -60) return when.format(m, 'minute')
		const h = Math.round(m / 60)
		return h > -24 ? when.format(h, 'hour') : when.format(Math.round(h / 24), 'day')
	}
	const placeOf = (t: Trashed) => {
		const root = ws.roots.find((r) => r.id === t.root)?.name ?? ''
		const dir = t.path.split('/').slice(0, -1)
		return [root, ...dir].join(' › ')
	}

	async function restore(t: Trashed) {
		try {
			await onrestore(t)
		} catch (e) {
			onerror((e as Error).message)
		}
		await load()
	}

	let doomed = $state<Trashed[] | null>(null)
	let asking = $state(false)
	function ask(list: Trashed[]) {
		doomed = list
		asking = true
	}
	async function purge() {
		const list = doomed ?? []
		doomed = null
		for (const t of list) await ws.purge(t).catch((e) => onerror((e as Error).message))
		await load()
	}
	const doomedTitle = $derived(doomed?.length === 1 ? `Delete “${doomed[0].name}” forever?` : `Delete ${doomed?.length ?? 0} items forever?`)
</script>

<Dialog.Root bind:open>
	<Dialog.Content look="surface" size="md" growCard={false} data-testid="trash-dialog">
		<Dialog.Header>
			<Dialog.Title>Trash</Dialog.Title>
			<Dialog.Description>Notes and folders you moved to the Trash, kept for 30 days.</Dialog.Description>
		</Dialog.Header>
		<Dialog.Body>
			{#if items === null}
				<p class="text-body text-muted-foreground" aria-busy="true">Loading…</p>
			{:else if items.length}
				<ul class="pw-trash" data-testid="trash-list">
					{#each items as t (t.root + t.stamp)}
						<li class="pw-trash-row" data-testid="trash-row">
							<ParasolIcon name={t.what === 'note' ? 'lucide:file-text' : t.what === 'file' ? 'lucide:file' : 'lucide:folder'} class="size-4 shrink-0 text-muted-foreground" />
							<span class="flex min-w-0 flex-1 flex-col">
								<span class="truncate">{t.name || 'Untitled'}</span>
								<span class="text-caption truncate text-muted-foreground">{placeOf(t)}</span>
							</span>
							<span class="text-caption text-muted-foreground tabular-nums">{ago(t.at)}</span>
							<Button variant="ghost" size="sm" onclick={() => void restore(t)} data-testid="trash-restore"><ParasolIcon name="lucide:undo-2" class="size-4" />Restore</Button>
							<Button variant="ghost" size="sm" class="hover:text-destructive" onclick={() => ask([t])} data-testid="trash-purge"><ParasolIcon name="lucide:trash-2" class="size-4" />Delete Forever</Button>
						</li>
					{/each}
				</ul>
			{:else}
				<p class="text-body text-muted-foreground" data-testid="trash-empty">The Trash is empty.</p>
			{/if}
		</Dialog.Body>
		{#if items?.length}
			<Dialog.Footer>
				<Button variant="outline" class="hover:text-destructive" onclick={() => items && ask([...items])} data-testid="trash-empty-all">Empty Trash</Button>
			</Dialog.Footer>
		{/if}
	</Dialog.Content>
</Dialog.Root>
{#if doomed}
	<Dialog.Danger
		bind:open={asking}
		title={doomedTitle}
		description="This can’t be undone."
		consequences={doomed.length > 1 ? [{ icon: 'lucide:file-text', count: doomed.filter((t) => t.what === 'note').length, label: 'notes' }, { icon: 'lucide:folder', count: doomed.filter((t) => t.what === 'folder').length, label: 'folders' }, { icon: 'lucide:file', count: doomed.filter((t) => t.what === 'file').length, label: 'files' }] : []}
		actionLabel="Delete Forever"
		onconfirm={() => void purge()}
		data-testid="trash-purge-confirm"
	/>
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
