<!--
  A Notes workspace's notes list: the pane between the sidebar and the open note, as a Markdown
  workspace's is. It shows the folder picked in the sidebar (or All Notes) as one of the kit's
  views, a list to start with, under the folder's name, its count and New Note. A note opens as
  the tab's own page (⌘-click: a new tab, row-clicks.ts); the row of the note in front is marked.
-->
<script lang="ts">
	import { untrack } from 'svelte'
	import { ViewHost, type RowMenuFor } from '@parasolui/views'
	import { Button } from '@parasolui/ui/button'
	import { ParasolIcon } from '@parasolui/ui/icon'
	import { iconOf } from '@parasolui/ui/icon-value'
	import { Icon } from '@parasolui/ui/icon-picker'
	import * as DropdownMenu from '@parasolui/ui/dropdown-menu'
	import { ListHeader, shellTooltip, type ShellTip } from '@parasolui/ui/desktop'
	import { blockTree, rowKey, rowOf } from '../../lib/blocks/block-tree.svelte'
	import { AllNotes } from '../../lib/blocks/all-notes.svelte'
	import { toaster } from '../../toaster'
	import { dbFormulaEditor } from './DbFormulaSnippet.svelte'

	let { newTip }: { newTip?: ShellTip } = $props()

	const shown = $derived(blockTree.listShown())
	const node = $derived(shown ? blockTree.get(shown) : undefined)
	const everything = $derived(node?.kind === 'all-notes')
	const db = $derived(shown && node?.kind === 'database' ? blockTree.dbs.get(shown) : null)

	// All Notes: every folder's notes, read again as they change.
	const all = new AllNotes()
	const folders = $derived(everything ? blockTree.folders().map((n) => ({ id: n.id, name: n.title || 'Untitled', db: blockTree.dbs.get(n.id) })) : [])
	const notes = $derived(everything ? all.collect(folders) : null)
	$effect(() => {
		const got = notes
		if (got) untrack(() => all.fill(got))
	})

	/** The row to mark: the note in the tab in front. */
	const here = $derived.by(() => {
		const key = blockTree.current
		const r = rowOf(key)
		if (!r) return null
		return everything ? key : r.db === shown ? r.row : null
	})
	const count = $derived(everything ? all.source.rows.length : db?.loaded ? db.source.rows.length : undefined)
	const open = (row: string) => (everything ? blockTree.go(row) : shown && blockTree.goRow(shown, row))

	let host = $state<ViewHost | null>(null)
	/** New Note: this folder's view adds it (so it takes the view's filters' values), and it opens. */
	$effect(() => {
		if (!shown || blockTree.noteAsk !== shown || !db?.loaded || !host) return
		untrack(() => {
			blockTree.noteAsk = null
			const row = host!.addRow()
			if (row) blockTree.goRow(shown, row)
		})
	})
</script>

{#snippet rowMenu(m: RowMenuFor)}
	<DropdownMenu.Item onSelect={() => m.rows.forEach((r, i) => blockTree.go(everything ? r : rowKey(shown!, r), { newTab: true, background: i > 0 }))} data-testid="row-menu-new-tab"><ParasolIcon name="lucide:external-link" />Open in New Tab</DropdownMenu.Item>
{/snippet}

<section class="pw-notes-list flex h-full min-h-0 min-w-0 flex-1 flex-col" aria-label="Notes" data-testid="notes-list" data-pw-db={everything ? undefined : (shown ?? undefined)}>
	<ListHeader title={node?.title || 'Untitled'} count={count === undefined ? undefined : String(count)}>
		{#snippet leading()}
			<span class="pw-notes-list-icon"><Icon value={iconOf(node?.icon) ?? (everything ? 'lucide:files' : 'lucide:folder')} size="1rem" /></span>
		{/snippet}
		{#snippet actions()}
			<Button size="icon-sm" aria-label="New Note" onclick={() => blockTree.newNote()} data-testid="new-note" {@attach shellTooltip(newTip ?? 'New Note')}>
				<ParasolIcon name="lucide:plus" class="size-4" />
			</Button>
		{/snippet}
	</ListHeader>
	<div class="flex min-h-0 min-w-0 flex-1 flex-col">
		{#if everything}
			<ViewHost source={all.source} view={all.views.view} views={all.views} rowIn="app" toolbar="compact" readOnly bind:opened={() => here, () => {}} onopen={open} menu={rowMenu} history="none" paneId="" strayKeys={false} searchPlaceholder="Find notes" {toaster} />
		{:else if db && shown}
			{#key shown}
				<ViewHost bind:this={host} source={db.source} loading={!db.loaded} view={db.views.view} views={db.views} rowIn="app" toolbar="compact" bind:opened={() => here, () => {}} onopen={open} menu={rowMenu} history="none" paneId="" strayKeys={false} searchPlaceholder="Find notes" formulaEditor={dbFormulaEditor} {toaster} />
			{/key}
		{/if}
	</div>
</section>

<style>
	.pw-notes-list-icon {
		display: grid;
		flex: none;
		place-items: center;
		color: var(--muted-foreground);
	}
</style>
