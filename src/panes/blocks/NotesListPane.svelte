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
	import { PanelButton } from '@parasolui/ui/panel-button'
	import { SortPanel, type ViewModel } from '@parasolui/views'
	import { BOOKMARKS, TAG, blockTree, rowKey, rowOf } from '../../lib/blocks/block-tree.svelte'
	import { AllNotes } from '../../lib/blocks/all-notes.svelte'
	import { toaster } from '../../toaster'
	import { dbFormulaEditor } from './DbFormulaSnippet.svelte'
	import { dragNotesOut } from '../../lib/blocks/note-drag'

	let {
		newTip,
		phone = false,
		onpick,
	}: {
		newTip?: ShellTip
		/** A phone (the shell's stack): the header leads with Back to home, and the pane is the whole screen. */
		phone?: boolean
		/** A note was opened from here (a tap, New Note): on a phone that shows its screen. */
		onpick?: () => void
	} = $props()

	const shown = $derived(blockTree.listShown())
	const node = $derived(shown ? blockTree.get(shown) : undefined)
	/** A tag's notes, or the bookmarked ones: All Notes, less the rest. */
	const tag = $derived(shown?.startsWith(TAG) ? shown.slice(TAG.length) : null)
	const marked = $derived(shown === BOOKMARKS)
	const everything = $derived(node?.kind === 'all-notes' || tag !== null || marked)
	const head = $derived(
		marked ? { title: 'Bookmarks', icon: 'lucide:bookmark' } : tag !== null ? { title: blockTree.tags().find((t) => t.id === tag)?.label ?? tag, icon: 'lucide:tag' } : { title: node?.title || 'Untitled', icon: iconOf(node?.icon) ?? (everything ? 'lucide:files' : node?.folder ? 'lucide:folder' : 'lucide:database') },
	)
	const db = $derived(shown && node?.kind === 'database' ? blockTree.dbs.get(shown) : null)
	/** A database such as Tasks (not a folder of notes): its rows aren't notes, and its views are its own. */
	const custom = $derived(node?.kind === 'database' && !node.folder)

	// All Notes: every folder's notes, read again as they change.
	const all = new AllNotes()
	const folders = $derived(everything ? blockTree.folders().map((n) => ({ id: n.id, name: blockTree.folderPath(n.id), db: blockTree.dbs.get(n.id) })) : [])
	const keep = $derived.by(() => {
		if (marked) {
			const keys = new Set(blockTree.bookmarks())
			return (key: string) => keys.has(key)
		}
		return tag !== null ? (_: string, tags: string[]) => tags.includes(tag) : undefined
	})
	const notes = $derived(everything ? all.collect(folders, keep) : null)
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
	const open = (row: string) => {
		if (everything) blockTree.go(row)
		else if (shown) blockTree.goRow(shown, row)
		onpick?.()
	}

	let host = $state<ViewHost | null>(null)
	let allHost = $state<ViewHost | null>(null)
	/** The view in the pane, for its Sort button. */
	const vm = $derived<ViewModel | null>((everything ? allHost : host)?.model() ?? null)
	const keyOf = (row: string) => (everything ? row : rowKey(shown!, row))
	/** The folders a note can move to: every one but its own. */
	const targets = (row: string) => blockTree.folders().filter((f) => f.id !== rowOf(keyOf(row))?.db)
	/** A note pressed in the list (a list's row, a card): dragged onto a sidebar folder it moves there, onto Bookmarks it's bookmarked. The selected notes go together. */
	function dragOut(e: PointerEvent) {
		const t = e.target as Element
		const row = custom || !vm ? null : t.closest<HTMLElement>('[data-row-id]')
		if (!row || t.closest('button, a, input, textarea, [contenteditable]')) return
		const keys = vm!.rowsFor(row.dataset.rowId!).map(keyOf)
		dragNotesOut(e, {
			row,
			count: keys.length,
			ghost: !vm!.canDragRows,
			accepts: (to) => to === BOOKMARKS || keys.some((k) => rowOf(k)?.db !== to),
			drop: (to) => {
				if (to !== BOOKMARKS) return keys.forEach((k) => void blockTree.moveNote(k, to))
				const fresh = keys.filter((k) => !blockTree.isBookmarked(k))
				fresh.forEach((k) => blockTree.toggleBookmark(k))
				if (fresh.length) toaster.success(fresh.length === 1 ? `Bookmarked “${blockTree.title(fresh[0]!)}”` : `Bookmarked ${fresh.length} notes`)
			},
		})
	}
	/** A phone: a tap on the note that's already open shows its screen again (the view only says when another row opens). */
	function tapOpen(e: MouseEvent) {
		const t = e.target as Element
		const row = phone ? t.closest<HTMLElement>('[data-row-id]') : null
		if (row && row.dataset.rowId === here && !t.closest('button, a, input, [data-set-field]')) onpick?.()
	}
	// A phone shows the new note's screen, where its name is typed: the row behind it isn't left being renamed (the view starts that once it has drawn the row).
	let added: string | null = null
	$effect(() => {
		if (!vm?.renaming || vm.renaming !== added) return
		added = null
		vm.renaming = null
	})
	/** New Note: this folder's view adds it (so it takes the view's filters' values), and it opens. */
	$effect(() => {
		if (!shown || blockTree.noteAsk !== shown || !db?.loaded || !host) return
		untrack(() => {
			blockTree.noteAsk = null
			const row = host!.addRow()
			if (row) blockTree.goRow(shown, row)
			if (row) onpick?.()
			if (row && phone) added = row
		})
	})
</script>

{#snippet sort()}
	{#if vm}
		<!-- As a Markdown workspace's notes list: Sort beside the list's search, with how many sorts are on. -->
		<PanelButton icon="lucide:arrow-down-up" label="Sort" labels="hide" count={vm.view.sorts.length} countText={(n) => (n === 1 ? '1 sort' : `${n} sorts`)} align="start" class="w-80" data-testid="sort-notes">
			<SortPanel {vm} />
		</PanelButton>
	{/if}
{/snippet}

{#snippet rowMenu(m: RowMenuFor)}
	{#if !phone}<DropdownMenu.Item onSelect={() => m.rows.forEach((r, i) => blockTree.go(keyOf(r), { newTab: true, background: i > 0 }))} data-testid="row-menu-new-tab"><ParasolIcon name="lucide:external-link" />Open in New Tab</DropdownMenu.Item>{/if}
	{#if m.rows.length === 1}
		{@const key = keyOf(m.rows[0]!)}
		{@const on = blockTree.isBookmarked(key)}
		{#if !custom}<DropdownMenu.Item onSelect={() => blockTree.toggleBookmark(key)} data-testid="row-menu-bookmark"><ParasolIcon name={on ? 'lucide:bookmark-minus' : 'lucide:bookmark'} />{on ? 'Remove Bookmark' : 'Bookmark'}</DropdownMenu.Item>{/if}
	{/if}
	{@const to = custom ? [] : targets(m.rows[0]!)}
	{#if to.length}
		<DropdownMenu.Sub>
			<DropdownMenu.SubTrigger data-testid="row-menu-move"><ParasolIcon name="lucide:folder-input" />Move to</DropdownMenu.SubTrigger>
			<DropdownMenu.SubContent class="max-h-80 min-w-48 overflow-y-auto">
				{#each to as f (f.id)}
					<DropdownMenu.Item onSelect={() => m.rows.forEach((r) => void blockTree.moveNote(keyOf(r), f.id))} data-testid="row-menu-move-to"><ParasolIcon name="lucide:folder" />{blockTree.folderPath(f.id)}</DropdownMenu.Item>
				{/each}
			</DropdownMenu.SubContent>
		</DropdownMenu.Sub>
	{/if}
{/snippet}

<!-- svelte-ignore a11y_no_noninteractive_element_interactions, a11y_click_events_have_key_events (a press on a note here may drag it to the sidebar, and a phone's tap on the open note shows it: the rows' own presses and keys are the view's) -->
<section class="pw-notes-list flex h-full min-h-0 min-w-0 flex-1 flex-col" aria-label={custom ? head.title : 'Notes'} data-testid="notes-list" data-pw-db={everything ? undefined : (shown ?? undefined)} data-phone={phone || undefined} onpointerdowncapture={dragOut} onclick={tapOpen}>
	<ListHeader title={head.title} count={count === undefined ? undefined : String(count)} sidebarToggle={phone}>
		{#snippet leading()}
			<span class="pw-notes-list-icon"><Icon value={head.icon} size="1rem" /></span>
		{/snippet}
		{#snippet actions()}
			<!-- A list wants a narrow pane, a table or a board a wide one: each list keeps its own. A phone's is the screen. -->
			{#if !phone}<Button variant="ghost" size="icon-sm" class="text-muted-foreground" aria-label={blockTree.listWide ? 'Shrink Pane' : 'Expand Pane'} aria-pressed={blockTree.listWide} onclick={() => (blockTree.listWide = !blockTree.listWide)} data-testid="list-wide" {@attach shellTooltip(blockTree.listWide ? 'Shrink Pane' : 'Expand Pane')}>
				<ParasolIcon name={blockTree.listWide ? 'lucide:chevrons-right-left' : 'lucide:chevrons-left-right'} class="size-4" />
			</Button>{/if}
			<Button size="icon-sm" aria-label={custom ? 'New Row' : 'New Note'} onclick={() => blockTree.newNote(custom)} data-testid="new-note" {@attach shellTooltip(custom ? 'New Row' : (newTip ?? 'New Note'))}>
				<ParasolIcon name="lucide:plus" class="size-4" />
			</Button>
		{/snippet}
	</ListHeader>
	<div class="flex min-h-0 min-w-0 flex-1 flex-col">
		{#if everything}
			<ViewHost bind:this={allHost} source={all.source} view={all.views.view} views={all.views} rowIn="app" toolbar="compact" lead={sort} readOnly bind:opened={() => here, () => {}} onopen={open} menu={rowMenu} history="none" paneId="" strayKeys={false} searchPlaceholder="Find notes" {toaster} />
		{:else if db && shown}
			{#key shown}
				<ViewHost bind:this={host} source={db.source} loading={!db.loaded} view={db.views.view} views={db.views} rowIn="app" toolbar="compact" tabs={custom} lead={sort} bind:opened={() => here, () => {}} onopen={open} menu={rowMenu} history="none" paneId="" strayKeys={false} searchPlaceholder={custom ? 'Search' : 'Find notes'} formulaEditor={dbFormulaEditor} {toaster} />
			{/key}
		{/if}
	</div>
</section>

<style>
	/* A phone: Back to home is in the header, so the view's toolbar doesn't show a second one. */
	.pw-notes-list[data-phone] :global(.dv-toolbar .parasol-sidebar-show) {
		display: none;
	}
	.pw-notes-list-icon {
		display: grid;
		flex: none;
		place-items: center;
		color: var(--muted-foreground);
	}
</style>
