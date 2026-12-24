<!--
  A database row's page as a tab's own page (a row opened in a tab: ⌘-click, Open in New Tab, Open as full page): the
  kit's row page (title, properties, text), drawn by a ViewHost that shows only the open row, under
  the same bar a page has: Back and Forward, where it is, Previous and Next in the view it came
  from, and the ⋯ menu with the text settings and the writing modes.
-->
<script lang="ts">
	import { onDestroy, type Snippet } from 'svelte'
	import { ViewHost, type PageEditorOptions, type PageWriting } from '@parasolui/views'
	import { Button } from '@parasolui/ui/button'
	import { ParasolIcon } from '@parasolui/ui/icon'
	import { Icon } from '@parasolui/ui/icon-picker'
	import { iconOf } from '@parasolui/ui/icon-value'
	import * as DropdownMenu from '@parasolui/ui/dropdown-menu'
	import { TableOfContentsMenu } from '@parasolui/ui/table-of-contents'
	import { Breadcrumbs, EmptyState, PrevNext, SidebarToggle, shellTooltip, type ShellTip } from '@parasolui/ui/desktop'
	import { formatOf } from '@parasolui/ui/text'
	import { hasRow, orderAt } from '@parasolui/views/core'
	import TimerMenu from '../TimerMenu.svelte'
	import { statusTimer } from '../../lib/blocks/status-timer.svelte'
	import { FocusExitButton, TextMenu, WritingStatus, pageDesk, writingModes, writingSetting } from '@parasolui/ui/writing'
	import { reading } from '../../lib/reading.svelte'
	import { pageDeskUi } from '../../lib/blocks/desk.svelte'
	import { blockTree, rowKey, rowOf } from '../../lib/blocks/block-tree.svelte'
	import { toaster } from '../../toaster'
	import { dbFormulaEditor } from './DbFormulaSnippet.svelte'
	import type { MenuRow } from '../../lib/phone/native-cards'
	import { bookmarkRow, contentsRow, modeRows, pageMenu, textRows, timerRows } from '../../lib/phone/page-card.svelte'
	import { pageAudio, rowEditors, spellCheck, textItems } from '../../lib/blocks/page-editing'

	let {
		id,
		active = true,
		toggle = true,
		onside,
		tip,
		modes,
		lead,
	}: {
		/** The tab's document: a row's key (rowKey). */
		id: string
		active?: boolean
		toggle?: boolean
		onside?: () => void
		tip?: (command: string) => ShellTip
		modes?: Snippet<[string]>
		lead?: Snippet
	} = $props()

	const at = $derived(rowOf(id)!)
	const db = $derived(blockTree.dbs.get(at.db))
	/** The view its Previous and Next step through: the database's current view. */
	const view = $derived(db.views.view)
	/** A note of a Notes workspace (a folder's row): its properties are in the Info pane, not under its title. */
	const note = $derived(blockTree.isNote(id))
	const gone = $derived(db.loaded && !hasRow(db.source, at.row))
	const sideTip = $derived(tip?.('view.side'))
	const crumbs = $derived([
		...blockTree.path(at.db).map((n) => ({ id: n.id, label: n.title || 'Untitled', icon: iconOf(n.icon) ?? (n.kind === 'database' ? (n.folder ? 'lucide:folder' : 'lucide:database') : 'lucide:file-text') })),
		{ id, label: blockTree.title(id), icon: 'lucide:file-text' },
	])
	let host = $state<ViewHost | null>(null)
	const here = $derived(host && !gone ? host.openedRow(at.row, 'page') : null)
	/** Once this page's text is in and it has been open a moment, the texts of the ones before and after it are read too. */
	$effect(() => {
		const [source, row, vm] = [db.source, at.row, host?.model()]
		if (!active || !vm || gone || !source.bodyLoaded(row)) return
		const later = setTimeout(() => {
			const i = vm.order.indexOf(row)
			if (i >= 0) source.readAhead([i - 1, i + 1].map((n) => orderAt(vm.order, n)).filter((r) => r !== undefined))
		}, 150)
		return () => clearTimeout(later)
	})

	/** The view opened another row (Previous, Next) or closed this one (it was deleted): the tab follows. */
	function opened(row: string | null) {
		if (row === at.row) return
		if (row) return blockTree.goRow(at.db, row)
		// Not a close: the view let go of a row it hasn't read yet (a reload), or one that's still there.
		if (!db.loaded || hasRow(db.source, at.row)) return
		if (blockTree.canGo(-1)) blockTree.travel(-1)
		// (In a Notes workspace the database is the list pane's to show: what it shows now stays.)
		else if (!blockTree.notes) blockTree.go(at.db)
	}
	const key = (row: string) => rowKey(at.db, row)
	/** The editor's options, as a Block Tree page's: Find (⌘F), table tools, the picture bar, footnotes, toggle headings, and spell check. */
	const editing: PageEditorOptions = { find: true, tableTools: true, pictureBar: true, footnotes: true, toggleHeadings: true, menuItems: textItems, extensions: [spellCheck(), ...pageAudio] }
	/** Each row's own options (the same, with where its editor's handle goes), made once so the editor isn't handed new ones as the page redraws. */
	const editors = new Map<string, PageEditorOptions>()
	const editorOf = (row: string) => {
		const k = key(row)
		if (!editors.has(k)) editors.set(k, { ...editing, onready: (e) => rowEditors.set(k, e) })
		return editors.get(k)!
	}
	onDestroy(() => {
		for (const k of editors.keys()) rowEditors.delete(k)
	})
	const writing: PageWriting = {
		editor: editorOf,
		// Zoom into a heading (the Headings tab, ⌥⌘↓): the section shown, kept per row on this device.
		section: { path: (row) => blockTree.section(key(row)), set: (row, path) => blockTree.setSection(key(row), path) },
		paper: (row) => writingModes.on(key(row), 'paper'),
		focus: () => writingModes.focus,
		details: () => writingSetting.focus.details,
		hemingway: (row) => (writingModes.on(key(row), 'hemingway') ? writingSetting.hemingway : null),
		text: (row) => blockTree.text.text(key(row)),
		// A note's status bar, as a Markdown workspace's (View › Status Bar): words, selected, reading time.
		get status() {
			return blockTree.notes && writingSetting.view.statusBar ? status : undefined
		},
		desk: (row) => pageDesk.desk(key(row)),
		deskRepositioning: { on: (row) => pageDeskUi.edit === key(row), set: (row, on) => (pageDeskUi.edit = on ? key(row) : null) },
	}
	/** The ⋯ menu; on a phone, a card with the same rows. */
	const menu = pageMenu(
		() => blockTree.title(id),
		(): MenuRow[] => {
			const to = note ? blockTree.folders().filter((f) => f.id !== at.db) : []
			return [
				...(note ? [bookmarkRow(blockTree.isBookmarked(id), () => blockTree.toggleBookmark(id))] : []),
				...textRows(id, blockTree.text),
				...modeRows.of(id),
				...timerRows(),
				...(to.length ? [{ id: 'move', label: 'Move to', icon: 'folder-input', group: 'page', items: to.map((f) => ({ id: `move:${f.id}`, label: blockTree.folderPath(f.id), icon: 'folder', run: (): void => void blockTree.moveNote(id, f.id) })) }] : []),
				note
					? { id: 'export', label: 'Export as Markdown', icon: 'download', group: 'page', run: () => void blockTree.exportNotes(id) }
					: { id: 'database', label: 'Open Database', icon: 'database', group: 'page', run: () => void blockTree.go(at.db) },
				contentsRow('page'),
				{ id: 'trash', label: 'Move to Trash', icon: 'trash-2', group: 'trash', destructive: true, run: () => void blockTree.removeRow(at.db, at.row) },
			]
		},
	)
	/** A right-click on Paper Mode's desk, outside the sheet, opens the desk's menu (the app's). */
	function deskMenu(e: MouseEvent) {
		const t = e.target as HTMLElement | null
		if (!writingModes.on(id, 'paper') || !t?.closest('[data-parasol-paper], .dv-desk') || t.closest('[data-parasol-paper-sheet]')) return
		e.preventDefault()
		pageDeskUi.menu = { id, x: e.clientX, y: e.clientY }
	}
</script>

{#snippet status(s: { id: string; words: number; selected: number })}
	{#if !statusTimer.phone}<WritingStatus words={s.words} selected={s.selected} bind:wpm={reading.current} timer={statusTimer.current} />{/if}
{/snippet}

{#snippet bar()}
	{#if toggle}<SidebarToggle />{/if}
	{@render lead?.()}
	{#if lead}
		<!-- A phone: Back to the list (the lead) stands where the list's toggle would. -->
	{:else if blockTree.notes}
		<!-- As a Markdown workspace's note: the notes list's toggle, where a Block Tree has Back and Forward (their keys still work). -->
		{@const shown = blockTree.listOpen.current}
		<Button variant="ghost" size="icon-sm" aria-label={shown ? 'Hide Notes List' : 'Show Notes List'} onclick={() => (blockTree.listOpen.current = !shown)} data-testid="notes-toggle" {@attach shellTooltip(tip?.('view.notes') ?? (shown ? 'Hide Notes List' : 'Show Notes List'))}><ParasolIcon name="lucide:panel-left" class="size-4" /></Button>
	{:else}
	<Button variant="ghost" size="icon-sm" class="text-muted-foreground" aria-label="Back" disabled={!active || !blockTree.canGo(-1)} onclick={() => blockTree.travel(-1)} data-testid="page-back" {@attach shellTooltip(tip?.('page.back') ?? 'Back')}><ParasolIcon name="lucide:arrow-left" /></Button>
	<Button variant="ghost" size="icon-sm" class="text-muted-foreground" aria-label="Forward" disabled={!active || !blockTree.canGo(1)} onclick={() => blockTree.travel(1)} data-testid="page-forward" {@attach shellTooltip(tip?.('page.forward') ?? 'Forward')}><ParasolIcon name="lucide:arrow-right" /></Button>
	{/if}
	<!-- A phone's lead has the title too (App's phoneLead), which shows the path. -->
	{#if !lead}<Breadcrumbs items={crumbs} onnavigate={(to) => to !== id && blockTree.go(to)} testid="page-path" />{/if}
	<span class="flex-1"></span>
	{#if lead}
		<!-- A phone: Bookmark is in the ⋯ menu, and there is no Focus Mode. -->
	{:else if blockTree.notes}
		<!-- A Notes workspace's bar, as a Markdown workspace's: Bookmark and Focus Mode, no Previous and Next. -->
		{#if note}
			{@const marked = blockTree.isBookmarked(id)}
			<Button variant="ghost" size="icon-sm" class="pw-bookmark" aria-label={marked ? 'Remove Bookmark' : 'Bookmark'} aria-pressed={marked} onclick={() => blockTree.toggleBookmark(id)} data-testid="bookmark" {@attach shellTooltip(marked ? 'Remove Bookmark' : 'Bookmark')}>
				{#if marked}
					<ParasolIcon name="lucide:bookmark-check" class="pw-bookmark-on size-4" />
					<ParasolIcon name="lucide:bookmark-x" class="pw-bookmark-off size-4" />
				{:else}
					<ParasolIcon name="lucide:bookmark" class="size-4" />
				{/if}
			</Button>
		{/if}
		<!-- Focus Mode's button and its way out share a place, so the bar doesn't shift. -->
		{#if writingModes.focus}
			<FocusExitButton shortcut="Mod+Shift+M" />
		{:else}
			<Button variant="ghost" size="icon-sm" aria-label="Focus Mode" onclick={() => blockTree.askFocus()} data-testid="focus-button" {@attach shellTooltip(tip?.('mode.focus') ?? 'Focus Mode')}><ParasolIcon name="lucide:focus" class="size-4" /></Button>
		{/if}
	{:else}
		{#if here}<PrevNext position={here.index >= 0 ? formatOf(here.index + 1, here.count) : undefined} onprev={here.prev} onnext={here.next} testid="row" />{/if}
		{#if writingModes.focus}<FocusExitButton shortcut="Mod+Shift+M" />{/if}
	{/if}
	<DropdownMenu.Root bind:open={menu.open}>
		<DropdownMenu.Trigger>
			{#snippet child({ props })}
				<Button {...props} variant="ghost" size="icon-sm" class="text-muted-foreground" aria-label="Page menu" data-testid="block-page-menu" {@attach shellTooltip('Page menu')}><ParasolIcon name="lucide:ellipsis" /></Button>
			{/snippet}
		</DropdownMenu.Trigger>
		<DropdownMenu.Content align="end" class="min-w-56">
			{#if lead && note}
				{@const marked = blockTree.isBookmarked(id)}
				<DropdownMenu.Item onSelect={() => blockTree.toggleBookmark(id)} data-testid="row-bookmark"><ParasolIcon name={marked ? 'lucide:bookmark-x' : 'lucide:bookmark'} />{marked ? 'Remove Bookmark' : 'Bookmark'}</DropdownMenu.Item>
				<DropdownMenu.Separator />
			{/if}
			<TextMenu {id} store={blockTree.text} />
			{#if modes}{@render modes(id)}{/if}
			<DropdownMenu.Separator />
			<TimerMenu />
			{#if note}
				{@const to = blockTree.folders().filter((f) => f.id !== at.db)}
				{#if to.length}
					<DropdownMenu.Sub>
						<DropdownMenu.SubTrigger data-testid="row-move"><ParasolIcon name="lucide:folder-input" />Move to</DropdownMenu.SubTrigger>
						<DropdownMenu.SubContent class="max-h-80 min-w-48 overflow-y-auto">
							{#each to as f (f.id)}
								<DropdownMenu.Item onSelect={() => void blockTree.moveNote(id, f.id)} data-testid="row-move-to"><Icon value={blockTree.iconOf(f)} size="1rem" />{blockTree.folderPath(f.id)}</DropdownMenu.Item>
							{/each}
						</DropdownMenu.SubContent>
					</DropdownMenu.Sub>
				{/if}
				<DropdownMenu.Item onSelect={() => void blockTree.exportNotes(id)} data-testid="row-export"><ParasolIcon name="lucide:download" />Export as Markdown</DropdownMenu.Item>
			{:else}
				<DropdownMenu.Item onSelect={() => blockTree.go(at.db)} data-testid="row-open-database"><ParasolIcon name="lucide:database" />Open Database</DropdownMenu.Item>
			{/if}
			<TableOfContentsMenu />
			<DropdownMenu.Separator />
			<DropdownMenu.Item onSelect={() => blockTree.removeRow(at.db, at.row)} data-testid="row-delete"><ParasolIcon name="lucide:trash-2" />Move to Trash</DropdownMenu.Item>
		</DropdownMenu.Content>
	</DropdownMenu.Root>
	{#if onside && sideTip}
		<Button variant="ghost" size="icon-sm" class="text-muted-foreground" aria-label={sideTip.text} onclick={onside} data-testid="side-open" {@attach shellTooltip(sideTip)}><ParasolIcon name="lucide:panel-right" /></Button>
	{/if}
{/snippet}

<!-- svelte-ignore a11y_no_noninteractive_element_interactions (the desk's right-click menu: the page's own menus are its blocks') -->
<section class="flex min-h-0 min-w-0 flex-1 flex-col" aria-label="{blockTree.title(id)} page" data-testid="row-page" data-pw-row={id} oncontextmenu={deskMenu}>
	{#if gone}
		<div class="pw-row-bar">{@render bar()}</div>
		<EmptyState icon="lucide:file-x" title="This page was deleted" description="Its row is in the Trash, or gone from the database.">
			{#snippet actions()}<Button variant="outline" onclick={() => blockTree.go(at.db)}>Open Database</Button>{/snippet}
		</EmptyState>
	{:else}
		<!-- Drawn again once the database is read, so a tab restored on a row opens its page, and when an earlier version is put back. -->
		{#key `${at.db}:${db.loaded}:${blockTree.restored[id] ?? 0}`}
			<ViewHost
				bind:this={host}
				source={db.source}
				loading={!db.loaded}
				{view}
				bind:opened={() => at.row, opened}
				opensAs={() => 'page'}
				stackBelow={100000}
				history="none"
				paneId=""
				strayKeys={false}
				viewSettings={false}
				{writing}
				pageParts={{ bar, propertiesHere: () => !blockTree.notes }}
				formulaEditor={dbFormulaEditor}
				{toaster}
			/>
		{/key}
	{/if}
</section>

<style>
	/* The bar of a page that's gone, as the page's own. */
	.pw-row-bar {
		display: flex;
		flex: none;
		align-items: center;
		gap: var(--parasol-space-1);
		min-height: calc(var(--parasol-control-h-md) + var(--parasol-inset));
		padding-inline: var(--parasol-space-2);
		box-shadow: inset 0 -1px 0 var(--border-subtle);
	}
</style>
