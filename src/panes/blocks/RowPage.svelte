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
	import { iconOf } from '@parasolui/ui/icon-value'
	import { Breadcrumbs, EmptyState, PrevNext, SidebarToggle, shellTooltip, type ShellTip } from '@parasolui/ui/desktop'
	import { formatOf } from '@parasolui/ui/text'
	import { hasRow, orderAt } from '@parasolui/views/core'
	import { statusTimer } from '../../lib/blocks/status-timer.svelte'
	import { FocusExitButton, WritingStatus, pageDesk, writingModes, writingSetting } from '@parasolui/ui/writing'
	import { reading } from '../../lib/reading.svelte'
	import { pageDeskUi } from '../../lib/blocks/desk.svelte'
	import { blockTree, rowKey, rowOf } from '../../lib/blocks/block-tree.svelte'
	import { toaster } from '../../toaster'
	import { dbFormulaEditor } from './DbFormulaSnippet.svelte'
	import { TRASH_WORDS } from '../../lib/menus/rows'
	import PageMenu from '../menus/PageMenu.svelte'
	import CrtMode from '../../lib/crt/CrtMode.svelte'
	import { crtMode } from '../../lib/crt/crt-settings.svelte'
	import { pageAudio, rowEditors, spellCheck, textItems } from '../../lib/blocks/page-editing'

	let {
		id,
		active = true,
		toggle = true,
		onside,
		tip,
		lead,
	}: {
		/** The tab's document: a row's key (rowKey). */
		id: string
		active?: boolean
		toggle?: boolean
		onside?: () => void
		tip?: (command: string) => ShellTip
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
	let pane = $state<HTMLElement>()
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

	/** A note just made with its list shut: its title takes the caret, tried again each frame until this note's page is the one drawn (for a second at most). */
	$effect(() => {
		if (!active || !pane || blockTree.nameAsk !== id) return
		const [el, row] = [pane, at.row]
		let frames = 0
		let frame = requestAnimationFrame(function take() {
			const title = el.querySelector<HTMLTextAreaElement>(`[data-page="${CSS.escape(row)}"] .dv-title-field`)
			title?.focus()
			if ((title && document.activeElement === title) || ++frames > 60) return void (blockTree.nameAsk = null)
			frame = requestAnimationFrame(take)
		})
		return () => cancelAnimationFrame(frame)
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
		paper: (row) => writingModes.on(key(row), 'paper') && !crtMode.on(key(row)),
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
		<Button variant="ghost" size="icon-sm" aria-label={shown ? 'Hide Notes List' : 'Show Notes List'} onclick={() => (blockTree.listOpen.current = !shown)} data-testid="notes-toggle" {@attach shellTooltip(tip?.('view.notes') ?? (shown ? 'Hide Notes List' : 'Show Notes List'))}><ParasolIcon name="lucide:list" class="size-4" /></Button>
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
	<PageMenu
		title={blockTree.title(id)}
		actions={{
			id,
			store: blockTree.text,
			duplicate: () => void blockTree.duplicateRow(id),
			trash: () => blockTree.removeRow(at.db, at.row),
			...(note
				? { bookmark: { on: blockTree.isBookmarked(id), toggle: () => blockTree.toggleBookmark(id) }, moveTo: blockTree.movesOf([id]), exportPage: () => void blockTree.exportNotes(id) }
				: { openDatabase: () => blockTree.go(at.db) }),
		}}
	/>
	{#if onside && sideTip}
		<Button variant="ghost" size="icon-sm" class="text-muted-foreground" aria-label={sideTip.text} onclick={onside} data-testid="side-open" {@attach shellTooltip(sideTip)}><ParasolIcon name="lucide:panel-right" /></Button>
	{/if}
{/snippet}

<!-- svelte-ignore a11y_no_noninteractive_element_interactions (the desk's right-click menu: the page's own menus are its blocks') -->
<section class="flex min-h-0 min-w-0 flex-1 flex-col" aria-label="{blockTree.title(id)} page" data-testid="row-page" data-pw-row={id} bind:this={pane} oncontextmenu={deskMenu}>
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
				deleteWords={TRASH_WORDS}
				{toaster}
			/>
		{/key}
	{/if}
</section>
<CrtMode id={gone ? null : id} host={pane} />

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
