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
	import type { IconValue } from '@parasolui/ui/icon-value'
	import * as DropdownMenu from '@parasolui/ui/dropdown-menu'
	import { ListHeader, shellTooltip, type ShellTip } from '@parasolui/ui/desktop'
	import type { ViewModel } from '@parasolui/views'
	import { filterCount } from '@parasolui/views/core'
	import { BOOKMARKS, TAG, blockTree, rowKey, rowOf } from '../../lib/blocks/block-tree.svelte'
	import { AllNotes } from '../../lib/blocks/all-notes.svelte'
	import { toaster } from '../../toaster'
	import { dbFormulaEditor } from './DbFormulaSnippet.svelte'
	import { dragNotesOut } from '../../lib/blocks/note-drag'
	import { firstLook, phoneView, viewLook } from '../../lib/blocks/view-look'
	import PhoneBack from '../phone/PhoneBack.svelte'
	import { Icon } from '@parasolui/ui/icon-picker'
	import HeaderIcon from '../HeaderIcon.svelte'
	import SortButton from '../SortButton.svelte'
	import ViewOptions from '../ViewOptions.svelte'
	import ViewOptionsButton from '../ViewOptionsButton.svelte'

	let {
		newTip,
		phone = false,
		back,
		onpick,
	}: {
		/** A phone's list of notes: its Back, by the name of the screen it goes to. */
		back?: { to: string; go: () => void }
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
	const head = $derived.by((): { title: string; icon: IconValue; set?: (icon: IconValue | null) => void } => {
		if (marked) return { title: 'Bookmarks', icon: { type: 'icon', name: 'lucide:bookmark' } }
		if (tag !== null) return { title: blockTree.tags().find((t) => t.id === tag)?.label ?? tag, icon: blockTree.tagIcon(tag), set: (icon) => blockTree.setTagIcon(tag, icon) }
		return { title: node?.title || 'Untitled', icon: node ? blockTree.iconOf(node) : { type: 'icon', name: 'lucide:folder' }, set: node && !everything ? (icon) => blockTree.setIcon(node.id, icon) : undefined }
	})
	const db = $derived(shown && node?.kind === 'database' ? blockTree.dbs.get(shown) : null)
	/** A database such as Tasks (not a folder of notes): its rows aren't notes, and its views are its own. */
	const custom = $derived(node?.kind === 'database' && !node.folder)

	// All Notes: every folder's notes, read again as they change.
	const all = new AllNotes()
	const folders = $derived(everything ? blockTree.folders().map((n) => ({ id: n.id, name: blockTree.folderPath(n.id), icon: blockTree.iconOf(n), db: blockTree.dbs.get(n.id) })) : [])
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
	/** A phone's list of notes has one bar: the view's own, led by the list's name and ended by New Note. A database such as Tasks keeps its header, as its bar holds its views' tabs. */
	const oneBar = $derived(phone && !custom)
	/** The list as it's drawn: a phone's rows are its own. */
	const folderView = $derived(db && (oneBar ? phoneView(db.views.view) : db.views.view))
	const allView = $derived(oneBar ? phoneView(all.views.view) : all.views.view)
	// A list made before View Options, and never set up, takes the look a new one starts with.
	$effect(() => {
		const view = custom ? null : everything ? all.views.view : db?.loaded ? db.views.view : null
		if (view && view.kind === 'list' && !view.list) untrack(() => firstLook(view))
	})
	let optionsOpen = $state(false)
	const look = $derived(vm && viewLook(vm, () => (optionsOpen = false)))
	/** The one date a phone's row shows: Created when the list is sorted by it, else Last edited. */
	const rowDate = $derived(vm?.view.sorts[0]?.field === 'created' ? 'created' : 'edited')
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
	/** A note under the pointer or a finger is likely the next one opened: its text is read now. */
	function readAhead(e: PointerEvent) {
		const row = (e.target as Element).closest<HTMLElement>('[data-row-id]')?.dataset.rowId
		const at = row ? rowOf(keyOf(row)) : null
		if (at) blockTree.dbs.get(at.db).source.readAhead([at.row])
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

{#snippet newNote()}
	<Button size="icon-sm" aria-label={custom ? 'New Row' : 'New Note'} onclick={() => blockTree.newNote(custom)} data-testid="new-note" {@attach shellTooltip(custom ? 'New Row' : (newTip ?? 'New Note'))}>
		<ParasolIcon name="lucide:plus" class="size-4" />
	</Button>
{/snippet}

{#snippet sort()}
	{#if vm}<SortButton {vm} />{/if}
{/snippet}

{#snippet options()}
	{#if vm && look}
		<ViewOptionsButton bind:open={optionsOpen} count={filterCount(vm.view, vm.source.fields)}><ViewOptions control={look} /></ViewOptionsButton>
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
					<DropdownMenu.Item onSelect={() => m.rows.forEach((r) => void blockTree.moveNote(keyOf(r), f.id))} data-testid="row-menu-move-to"><Icon value={blockTree.iconOf(f)} size="1rem" />{blockTree.folderPath(f.id)}</DropdownMenu.Item>
				{/each}
			</DropdownMenu.SubContent>
		</DropdownMenu.Sub>
	{/if}
{/snippet}

<!-- svelte-ignore a11y_no_noninteractive_element_interactions, a11y_click_events_have_key_events (a press on a note here may drag it to the sidebar, and a phone's tap on the open note shows it: the rows' own presses and keys are the view's) -->
<section class="pw-notes-list flex h-full min-h-0 min-w-0 flex-1 flex-col" aria-label={custom ? head.title : 'Notes'} data-testid="notes-list" data-pw-db={everything ? undefined : (shown ?? undefined)} data-phone={phone || undefined} data-one-bar={oneBar || undefined} data-row-date={phone ? rowDate : undefined} onpointerover={readAhead} onpointerdowncapture={(e) => (readAhead(e), dragOut(e))} onclick={tapOpen}>
	{#if oneBar}
		<!-- A phone's list of notes: Back, then its name, which is a menu of Sort and View Options. Search and New are on the bar under the list. -->
		<header class="pw-notes-list-top">{#if back}<PhoneBack to={back.to} onclick={back.go} testid="list-back" />{/if}</header>
		<DropdownMenu.Root>
			<DropdownMenu.Trigger>
				{#snippet child({ props })}
					<!-- button-ok: the list's title is the trigger, at a heading's size -->
					<button {...props} type="button" class="pw-notes-list-big parasol-focus-inset" data-testid="list-title">
						<h1>{head.title}</h1>
						{#if count !== undefined}<span class="pw-notes-list-count">{count}</span>{/if}
						<ParasolIcon name="lucide:chevron-down" class="size-4 text-muted-foreground" />
					</button>
				{/snippet}
			</DropdownMenu.Trigger>
			<DropdownMenu.Content align="start" class="min-w-52" data-testid="list-title-menu">
				<DropdownMenu.Item disabled={!vm} onSelect={() => vm && ((vm.panel = null), (vm.settings = 'sort'))} data-testid="list-sort"><ParasolIcon name="lucide:arrow-down-up" />Sort</DropdownMenu.Item>
				<DropdownMenu.Item disabled={!vm} onSelect={() => vm && ((vm.panel = null), (vm.settings = 'root'))} data-testid="list-view-options"><ParasolIcon name="lucide:sliders-horizontal" />View Options</DropdownMenu.Item>
			</DropdownMenu.Content>
		</DropdownMenu.Root>
	{:else}
	<ListHeader title={head.title} count={count === undefined ? undefined : String(count)} sidebarToggle={phone}>
		{#snippet leading()}
			<HeaderIcon icon={head.icon} label={tag !== null ? 'Tag icon' : custom ? 'Database icon' : 'Folder icon'} onchange={head.set} />
		{/snippet}
		{#snippet actions()}
			<!-- A list wants a narrow pane, a table or a board a wide one: each list keeps its own. A phone's is the screen. -->
			{#if !phone}<Button variant="ghost" size="icon-sm" class="text-muted-foreground" aria-label={blockTree.listWide ? 'Shrink Pane' : 'Expand Pane'} aria-pressed={blockTree.listWide} onclick={() => (blockTree.listWide = !blockTree.listWide)} data-testid="list-wide" {@attach shellTooltip(blockTree.listWide ? 'Shrink Pane' : 'Expand Pane')}>
				<ParasolIcon name={blockTree.listWide ? 'lucide:chevrons-right-left' : 'lucide:chevrons-left-right'} class="size-4" />
			</Button>{/if}
			{@render newNote()}
		{/snippet}
	</ListHeader>
	{/if}
	<div class="flex min-h-0 min-w-0 flex-1 flex-col">
		{#if everything}
			<ViewHost bind:this={allHost} source={all.source} view={allView} views={all.views} edgeFade={oneBar} rowIn="app" toolbar="compact" lead={sort} settingsButton={options} end={oneBar ? newNote : undefined} readOnly bind:opened={() => here, () => {}} onopen={open} menu={rowMenu} history="none" paneId="" strayKeys={false} searchPlaceholder="Find notes" {toaster} />
		{:else if db && shown}
			{#key shown}
				<ViewHost bind:this={host} source={db.source} loading={!db.loaded} view={folderView!} views={db.views} edgeFade={oneBar} rowIn="app" toolbar="compact" tabs={custom} settingsButton={custom ? undefined : options} lead={sort} end={oneBar ? newNote : undefined} bind:opened={() => here, () => {}} onopen={open} menu={rowMenu} history="none" paneId="" strayKeys={false} searchPlaceholder={custom ? 'Search' : 'Find notes'} formulaEditor={dbFormulaEditor} {toaster} />
			{/key}
		{/if}
	</div>
</section>

<style>
	/* A phone's list with a header of its own (a database such as Tasks): Back to home is in the header, so the view's toolbar doesn't show a second one. */
	.pw-notes-list[data-phone]:not([data-one-bar]) :global(.dv-toolbar .parasol-sidebar-show) {
		display: none;
	}
	/* A phone's list of notes: Back on a row of its own, then the list's name, large, as a menu. The view's own bar isn't shown: Sort and View Options are in that menu, Search and New on the bar under the list. */
	.pw-notes-list-top {
		display: flex;
		align-items: center;
		min-height: var(--parasol-space-10);
		padding: var(--parasol-space-1) var(--parasol-space-2) 0;
	}
	.pw-notes-list-big {
		display: flex;
		align-items: center;
		align-self: flex-start;
		gap: var(--parasol-space-2);
		max-width: 100%;
		padding: var(--parasol-space-1) var(--parasol-space-5) var(--parasol-space-2);
		text-align: left;
	}
	.pw-notes-list-big h1 {
		min-width: 0;
		margin: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		color: var(--foreground-strong);
		font-size: var(--parasol-type-page-h1);
		font-weight: var(--parasol-font-weight-bold);
	}
	.pw-notes-list[data-one-bar] :global(.dv-toolbar) {
		display: none;
	}
	/* The rows run on under the bar (PhoneBar), and the last one can be scrolled clear of it. */
	.pw-notes-list[data-one-bar] :global(:is(.dv-list, .dv-gallery, .dv-cards)) {
		padding-bottom: var(--pw-under-bar);
		scroll-padding-bottom: var(--pw-under-bar);
	}
	.pw-notes-list-count {
		flex: none;
		color: var(--subtle-foreground);
		font-size: var(--parasol-type-caption);
		font-variant-numeric: tabular-nums;
	}
	.pw-notes-list[data-one-bar] :global(.dv-toolbar > .dv-lead) {
		display: flex;
		align-items: center;
		gap: var(--parasol-space-1);
	}
	/* A phone's row is two lines, each cut with an ellipsis: the note's name, then one date (the one
	   the list is sorted by) and whatever else the view shows after it. */
	.pw-notes-list[data-one-bar] :global(.dv-list .dv-title-text) {
		display: block;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.pw-notes-list[data-one-bar] :global(.dv-list .dv-fields) {
		flex-wrap: nowrap;
		overflow: hidden;
	}
	.pw-notes-list[data-one-bar] :global(.dv-list .dv-field) {
		flex: none;
	}
	.pw-notes-list[data-one-bar] :global(.dv-list .dv-field:is([data-field='created'], [data-field='edited'])) {
		order: -1;
	}
	.pw-notes-list[data-one-bar] :global(.dv-list .dv-field:last-child) {
		flex: 0 1 auto;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	/* A phone: New Note is in the bar, so the list doesn't end with a second one (an empty list keeps its Add row). */
	.pw-notes-list[data-one-bar] :global(.dv-list .dv-new-row:has(> [role='gridcell'] > [data-testid='list-new']:not(.dv-mock))) {
		display: none;
	}
	.pw-notes-list[data-row-date='edited'] :global(.dv-list .dv-field[data-field='created']),
	.pw-notes-list[data-row-date='created'] :global(.dv-list .dv-field[data-field='edited']) {
		display: none;
	}
</style>
