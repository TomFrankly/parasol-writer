<!--
  A database row's page as a tab's own page (a row opened in a tab: ⌘-click, Open in New Tab, Open as full page): the
  kit's row page (title, properties, text), drawn by a ViewHost that shows only the open row, under
  the same bar a page has: Back and Forward, where it is, Previous and Next in the view it came
  from, and the ⋯ menu with the text settings and the writing modes.
-->
<script lang="ts">
	import type { Snippet } from 'svelte'
	import { ViewHost, type PageWriting } from '@parasolui/views'
	import { Button } from '@parasolui/ui/button'
	import { ParasolIcon } from '@parasolui/ui/icon'
	import { iconOf } from '@parasolui/ui/icon-value'
	import * as DropdownMenu from '@parasolui/ui/dropdown-menu'
	import { TableOfContentsMenu } from '@parasolui/ui/table-of-contents'
	import { Breadcrumbs, EmptyState, PrevNext, SidebarToggle, shellTooltip, type ShellTip } from '@parasolui/ui/desktop'
	import { formatOf } from '@parasolui/ui/text'
	import { hasRow } from '@parasolui/views/core'
	import { FocusExitButton, TextMenu, writingModes, writingSetting } from '@parasolui/ui/writing'
	import { blockTree, rowKey, rowOf } from '../../lib/blocks/block-tree.svelte'
	import { toaster } from '../../toaster'
	import { dbFormulaEditor } from './DbFormulaSnippet.svelte'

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
	const gone = $derived(db.loaded && !hasRow(db.source, at.row))
	const sideTip = $derived(tip?.('view.side'))
	const crumbs = $derived([
		...blockTree.path(at.db).map((n) => ({ id: n.id, label: n.title || 'Untitled', icon: iconOf(n.icon) ?? (n.kind === 'database' ? (n.folder ? 'lucide:folder' : 'lucide:database') : 'lucide:file-text') })),
		{ id, label: blockTree.title(id), icon: 'lucide:file-text' },
	])
	let host = $state<ViewHost | null>(null)
	const here = $derived(host && !gone ? host.openedRow(at.row, 'page') : null)

	/** The view opened another row (Previous, Next) or closed this one (it was deleted): the tab follows. */
	function opened(row: string | null) {
		if (row === at.row) return
		if (row) return blockTree.goRow(at.db, row)
		// Not a close: the view let go of a row it hasn't read yet (a reload), or one that's still there.
		if (!db.loaded || hasRow(db.source, at.row)) return
		if (blockTree.canGo(-1)) blockTree.travel(-1)
		else blockTree.go(at.db)
	}
	const key = (row: string) => rowKey(at.db, row)
	const writing: PageWriting = {
		paper: (row) => writingModes.on(key(row), 'paper'),
		focus: () => writingModes.focus,
		details: () => writingSetting.focus.details,
		hemingway: (row) => (writingModes.on(key(row), 'hemingway') ? writingSetting.hemingway : null),
		text: (row) => blockTree.text.text(key(row)),
	}
</script>

{#snippet bar()}
	{#if toggle}<SidebarToggle />{/if}
	{@render lead?.()}
	<Button variant="ghost" size="icon-sm" class="text-muted-foreground" aria-label="Back" disabled={!active || !blockTree.canGo(-1)} onclick={() => blockTree.travel(-1)} data-testid="page-back" {@attach shellTooltip(tip?.('page.back') ?? 'Back')}><ParasolIcon name="lucide:arrow-left" /></Button>
	<Button variant="ghost" size="icon-sm" class="text-muted-foreground" aria-label="Forward" disabled={!active || !blockTree.canGo(1)} onclick={() => blockTree.travel(1)} data-testid="page-forward" {@attach shellTooltip(tip?.('page.forward') ?? 'Forward')}><ParasolIcon name="lucide:arrow-right" /></Button>
	<Breadcrumbs items={crumbs} onnavigate={(to) => to !== id && blockTree.go(to)} testid="page-path" />
	<span class="flex-1"></span>
	{#if here}<PrevNext position={here.index >= 0 ? formatOf(here.index + 1, here.count) : undefined} onprev={here.prev} onnext={here.next} testid="row" />{/if}
	{#if writingModes.focus}<FocusExitButton shortcut="Mod+Shift+M" />{/if}
	<DropdownMenu.Root>
		<DropdownMenu.Trigger>
			{#snippet child({ props })}
				<Button {...props} variant="ghost" size="icon-sm" class="text-muted-foreground" aria-label="Page menu" data-testid="block-page-menu" {@attach shellTooltip('Page menu')}><ParasolIcon name="lucide:ellipsis" /></Button>
			{/snippet}
		</DropdownMenu.Trigger>
		<DropdownMenu.Content align="end" class="min-w-56">
			<TextMenu {id} store={blockTree.text} />
			{#if modes}{@render modes(id)}{/if}
			<DropdownMenu.Separator />
			<DropdownMenu.Item onSelect={() => blockTree.go(at.db)} data-testid="row-open-database"><ParasolIcon name="lucide:database" />Open Database</DropdownMenu.Item>
			<TableOfContentsMenu />
			<DropdownMenu.Separator />
			<DropdownMenu.Item variant="destructive" onSelect={() => blockTree.removeRow(at.db, at.row)} data-testid="row-delete"><ParasolIcon name="lucide:trash-2" />Delete</DropdownMenu.Item>
		</DropdownMenu.Content>
	</DropdownMenu.Root>
	{#if onside && sideTip}
		<Button variant="ghost" size="icon-sm" class="text-muted-foreground" aria-label={sideTip.text} onclick={onside} data-testid="side-open" {@attach shellTooltip(sideTip)}><ParasolIcon name="lucide:panel-right" /></Button>
	{/if}
{/snippet}

<section class="flex min-h-0 min-w-0 flex-1 flex-col" aria-label="{blockTree.title(id)} page" data-testid="row-page">
	{#if gone}
		<div class="pw-row-bar">{@render bar()}</div>
		<EmptyState icon="lucide:file-x" title="This page was deleted" description="Its row is no longer in the database.">
			{#snippet actions()}<Button variant="outline" onclick={() => blockTree.go(at.db)}>Open Database</Button>{/snippet}
		</EmptyState>
	{:else}
		<!-- Drawn again once the database is read, so a tab restored on a row opens its page. -->
		{#key `${at.db}:${db.loaded}`}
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
				pageParts={{ bar }}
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
