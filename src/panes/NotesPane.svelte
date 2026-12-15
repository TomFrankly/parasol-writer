<!--
  The second pane: the notes in the picked folder (or with the picked tag), newest first, each with
  its opening words and tags. A row drags onto a folder in the sidebar to move the note there.
-->
<script lang="ts">
	import { EmptyState, ListHeader, ListPane, ListRow, shellTooltip, type ShellTip } from '@parasolui/ui/desktop'
	import { Button } from '@parasolui/ui/button'
	import { ParasolIcon } from '@parasolui/ui/icon'
	import * as ContextMenu from '@parasolui/ui/context-menu'
	import * as DropdownMenu from '@parasolui/ui/dropdown-menu'
	import type { Note, Workspace } from '../lib/workspace/workspace.svelte'
	import { shortDate } from '../lib/dates'
	import { NOTE_DRAG } from './drag'

	let {
		ws,
		newTip,
		onnew,
		onopen,
		ondelete,
		onmove,
		list = $bindable(null),
	}: {
		ws: Workspace
		newTip: ShellTip
		onnew: () => void
		/** A row opened (↵ or a click); `fromKeys` from ↵. */
		onopen: (id: string, fromKeys: boolean) => void
		ondelete: (id: string) => void
		onmove: (id: string, folderId: string) => void
		list?: ListPane<Note> | null
	} = $props()

	const folder = $derived(ws.folders.find((f) => f.id === ws.folder) ?? null)
	const tag = $derived(ws.tags.find((t) => t.id === ws.tag) ?? null)
	const notes = $derived(ws.shown())
	const locked = $derived(!!folder && !ws.roots.find((r) => r.id === folder.root)?.fs)
	let menuFor = $state<unknown>()
	const target = $derived(ws.notes.find((n) => n.id === menuFor))
	/** Folders a note can move to: the others in its own opened folder (moving between roots isn't supported). */
	const movesFor = (n: Note) => ws.folders.filter((f) => f.root === n.root && f.id !== n.folder)
	const placeOf = (id: string) => ws.pathTo(id).map((f) => f.name).join(' › ')

	function dragStart(e: DragEvent, n: Note) {
		if (!e.dataTransfer) return
		e.dataTransfer.setData(NOTE_DRAG, n.id)
		e.dataTransfer.setData('text/plain', n.title)
		e.dataTransfer.effectAllowed = 'move'
	}
	let entering = false
	function enterKey(e: KeyboardEvent) {
		if (e.key !== 'Enter') return
		entering = true
		setTimeout(() => (entering = false))
	}
	function keys(e: KeyboardEvent) {
		if ((e.target as HTMLElement).closest('input, textarea, [contenteditable="true"]') || e.metaKey || e.ctrlKey || e.altKey) return
		if ((e.key === 'Backspace' || e.key === 'Delete') && ws.note) {
			e.preventDefault()
			ondelete(ws.note)
		}
	}
</script>

<section class="flex h-full min-h-0 min-w-0 flex-1 flex-col" aria-label="Notes">
	<ListHeader title={tag ? `#${tag.label}` : (folder?.name ?? 'Notes')} count={tag || folder ? String(notes.length) : undefined}>
		{#snippet actions()}
			<Button variant="ghost" size="icon-sm" aria-label="New Note" disabled={!folder || !!tag || locked} onclick={onnew} data-testid="new-note" {@attach shellTooltip(newTip)}>
				<ParasolIcon name="lucide:file-plus" class="size-4" />
			</Button>
		{/snippet}
	</ListHeader>
	<ContextMenu.Root bind:value={menuFor}>
		<!-- svelte-ignore a11y_no_static_element_interactions -->
		<div class="flex min-h-0 flex-1 flex-col" onkeydowncapture={enterKey} onkeydown={keys}>
			<ListPane bind:this={list} items={notes} key={(n) => n.id} bind:selected={() => ws.note, (id) => (ws.note = id)} label="Notes" rowHeight="5rem" loading={!ws.ready} autoSelect onopen={(n) => onopen(n.id, entering)}>
				{#snippet row(n)}
					<ContextMenu.Trigger value={n.id}>
						{#snippet child({ props })}
							<div {...props} class="flex h-full w-full min-w-0 flex-1 items-center" draggable="true" ondragstart={(e) => dragStart(e, n)} data-testid="note">
								<ListRow title={n.title || 'Untitled'} meta={n.modified ? shortDate(n.modified) : ''}>
									{#snippet sub()}
										<span class="pw-sub">
											<span class="pw-snippet">{n.snippet || 'No additional text'}</span>
											{#if tag ? true : n.tags.length}
												<span class="pw-tags">{tag ? placeOf(n.folder) : n.tags.map((t) => `#${t}`).join('  ')}</span>
											{/if}
										</span>
									{/snippet}
								</ListRow>
							</div>
						{/snippet}
					</ContextMenu.Trigger>
				{/snippet}
				{#snippet empty()}
					{#if locked}
						<EmptyState icon="lucide:lock" title="Waiting for access" description="Click the folder in the sidebar to let Parasol Writer edit it." />
					{:else}
						<EmptyState icon="lucide:file-text" title="No notes" description={tag ? undefined : 'Make one with New Note.'} />
					{/if}
				{/snippet}
			</ListPane>
		</div>
		<ContextMenu.Content class="min-w-48" data-testid="note-menu">
			{#if target}
				{@const moves = movesFor(target)}
				<DropdownMenu.Sub>
					<DropdownMenu.SubTrigger disabled={!moves.length}><ParasolIcon name="lucide:folder-input" />Move to</DropdownMenu.SubTrigger>
					<DropdownMenu.SubContent class="min-w-48">
						{#each moves as f (f.id)}
							<DropdownMenu.Item onSelect={() => onmove(target.id, f.id)}><ParasolIcon name="lucide:folder" /><DropdownMenu.ItemText text={placeOf(f.id)} /></DropdownMenu.Item>
						{/each}
					</DropdownMenu.SubContent>
				</DropdownMenu.Sub>
				<DropdownMenu.Separator />
				<DropdownMenu.Item onSelect={() => ondelete(target.id)} data-testid="note-menu-delete"><ParasolIcon name="lucide:trash-2" />Move to Trash</DropdownMenu.Item>
			{/if}
		</ContextMenu.Content>
	</ContextMenu.Root>
</section>

<style>
	.pw-sub {
		display: flex;
		flex-direction: column;
		gap: var(--parasol-space-1);
		min-width: 0;
		flex: 1;
	}
	.pw-snippet,
	.pw-tags {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		font-size: var(--parasol-type-caption);
		color: var(--subtle-foreground);
	}
	.pw-snippet {
		display: -webkit-box;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		-webkit-box-orient: vertical;
		white-space: normal;
	}
	.pw-tags {
		color: var(--muted-foreground);
	}
</style>
