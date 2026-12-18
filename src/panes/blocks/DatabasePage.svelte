<!--
  A database as a page of its own: its views fill the pane edge to edge under a bar, with no page
  margins round them, as the notes list and the kit's data views do (not Notion's padded page).
  Its name is typed in the bar's row under it. A row opens as a page beside the view (the kit's row
  page), or in place of it when the pane is narrow, as in a peek.
-->
<script lang="ts">
	import type { Snippet } from 'svelte'
	import { ViewHost, type OpenAs, type RowMenuFor } from '@parasolui/views'
	import { Button } from '@parasolui/ui/button'
	import { ParasolIcon } from '@parasolui/ui/icon'
	import { iconOf } from '@parasolui/ui/icon-value'
	import { InlineEdit } from '@parasolui/ui/inline-edit'
	import * as DropdownMenu from '@parasolui/ui/dropdown-menu'
	import { Breadcrumbs, SidebarToggle, shellTooltip, type ShellTip } from '@parasolui/ui/desktop'
	import { blockTree } from '../../lib/blocks/block-tree.svelte'
	import { toaster } from '../../toaster'
	import { dbFormulaEditor } from './DbFormulaSnippet.svelte'

	let {
		id,
		as = 'page',
		active = true,
		toggle = true,
		onside,
		tip,
		lead,
	}: {
		id: string
		as?: 'page' | 'side' | 'center'
		active?: boolean
		toggle?: boolean
		onside?: () => void
		tip?: (command: string) => ShellTip
		onadd?: () => void
		modes?: Snippet<[string]>
		lead?: Snippet
	} = $props()

	const peeked = $derived(as !== 'page')
	const node = $derived(blockTree.get(id))
	const db = $derived(blockTree.dbs.get(id))
	const crumbs = $derived(blockTree.path(id).map((n) => ({ id: n.id, label: n.title || 'Untitled', icon: iconOf(n.icon) ?? (n.kind === 'database' ? 'lucide:database' : 'lucide:file-text') })))
	const sideTip = $derived(tip?.('view.side'))
	const otherPeek = $derived(as === 'side' ? 'center' : 'side')
	let renaming = $state(false)

	/** The open row. A database block asks for one (blockTree.openRow): it opens here. */
	let opened = $state<string | null>(null)
	$effect(() => {
		const ask = blockTree.rowAsk
		if (!ask || ask.db !== id || !peeked || !db.loaded) return
		opened = ask.row
		blockTree.rowAsk = null
	})
	/** A row opened as a full page (Open as full page, or a view set to open pages that way) is the tab's own page, so Back comes back here. */
	function rowOpened(row: string, how: OpenAs) {
		if (how !== 'page') return
		opened = null
		if (peeked) blockTree.closePeek()
		blockTree.goRow(id, row)
	}
</script>

{#snippet rowMenu(m: RowMenuFor)}
	<DropdownMenu.Item onSelect={() => m.rows.forEach((r, i) => blockTree.goRow(id, r, { newTab: true, background: i > 0 }))} data-testid="row-menu-new-tab"><ParasolIcon name="lucide:external-link" />Open in New Tab</DropdownMenu.Item>
{/snippet}

<section class="pw-db flex min-h-0 min-w-0 flex-1 flex-col" aria-label="{node?.title || 'Untitled'} database" data-testid={peeked ? `${as}-peek-database` : 'database-page'} data-pw-db={id}>
	<div class="pw-db-bar">
		{#if !peeked}
			{#if toggle}<SidebarToggle />{/if}
			{@render lead?.()}
			<Button variant="ghost" size="icon-sm" class="text-muted-foreground" aria-label="Back" disabled={!active || !blockTree.canGo(-1)} onclick={() => blockTree.travel(-1)} data-testid="page-back" {@attach shellTooltip(tip?.('page.back') ?? 'Back')}><ParasolIcon name="lucide:arrow-left" /></Button>
			<Button variant="ghost" size="icon-sm" class="text-muted-foreground" aria-label="Forward" disabled={!active || !blockTree.canGo(1)} onclick={() => blockTree.travel(1)} data-testid="page-forward" {@attach shellTooltip(tip?.('page.forward') ?? 'Forward')}><ParasolIcon name="lucide:arrow-right" /></Button>
		{:else}
			{#if as === 'side'}<Button variant="ghost" size="icon-sm" aria-label="Close" onclick={() => blockTree.closePeek()} data-testid="peek-close" {@attach shellTooltip('Close (Esc)')}><ParasolIcon name="lucide:panel-right-close" /></Button>{/if}
			<Button variant="ghost" size="icon-sm" aria-label="Open as full page" onclick={() => blockTree.go(id)} data-testid="peek-full" {@attach shellTooltip('Open as full page')}><ParasolIcon name="lucide:maximize-2" /></Button>
			<Button variant="ghost" size="icon-sm" aria-label="Open in {otherPeek} peek" onclick={() => blockTree.openPeek(id, otherPeek)} data-testid="peek-switch" {@attach shellTooltip(`Open in ${otherPeek} peek`)}><ParasolIcon name={otherPeek === 'side' ? 'lucide:panel-right' : 'lucide:app-window'} /></Button>
		{/if}
		{#if renaming}
			<InlineEdit editing value={node?.title ?? ''} label="Database name" placeholder="Untitled" fieldClass="m-0 h-7 w-64 px-2 py-0" oncommit={(t) => ((renaming = false), blockTree.rename(id, t))} oncancel={() => (renaming = false)} data-testid="database-rename" />
		{:else}
			<Breadcrumbs items={crumbs} onnavigate={(to) => (to === id ? (renaming = true) : peeked ? blockTree.openPeek(to, as === 'center' ? 'center' : 'side') : blockTree.go(to))} testid={peeked ? 'peek-path' : 'page-path'} />
		{/if}
		<span class="flex-1"></span>
		{#if node}
			{@const fav = blockTree.isFavorite(id)}
			<Button variant="ghost" size="icon-sm" class={fav ? 'pw-bp-fav' : 'text-muted-foreground'} aria-label={fav ? 'Remove from Favorites' : 'Add to Favorites'} aria-pressed={fav} onclick={() => blockTree.setFavorite(id, !fav)} data-testid="page-favorite" {@attach shellTooltip(fav ? 'Remove from Favorites' : 'Add to Favorites')}><ParasolIcon name="lucide:star" /></Button>
			<DropdownMenu.Root>
				<DropdownMenu.Trigger>
					{#snippet child({ props })}
						<Button {...props} variant="ghost" size="icon-sm" class="text-muted-foreground" aria-label="Database menu" data-testid="database-menu" {@attach shellTooltip('Database menu')}><ParasolIcon name="lucide:ellipsis" /></Button>
					{/snippet}
				</DropdownMenu.Trigger>
				<DropdownMenu.Content align="end" class="min-w-56">
					{#if peeked}<DropdownMenu.Item onSelect={() => blockTree.go(id, { newTab: true })}><ParasolIcon name="lucide:app-window" />Open in New Tab</DropdownMenu.Item>{/if}
					<DropdownMenu.Item onSelect={() => (renaming = true)} data-testid="database-menu-rename"><ParasolIcon name="lucide:pencil" />Rename</DropdownMenu.Item>
					<DropdownMenu.Item onSelect={() => blockTree.duplicate(id)} data-testid="database-menu-duplicate"><ParasolIcon name="lucide:copy" />Duplicate</DropdownMenu.Item>
					<DropdownMenu.Item onSelect={() => blockTree.askMove(id)}><ParasolIcon name="lucide:corner-up-right" />Move to…</DropdownMenu.Item>
					{@const pinned = blockTree.isPinned(id, db.views.current)}
					<DropdownMenu.Item onSelect={() => (pinned ? blockTree.unpin() : blockTree.pinView(id, db.views.current))} data-testid="database-menu-pin"><ParasolIcon name={pinned ? 'lucide:pin-off' : 'lucide:pin'} />{pinned ? 'Unpin from Pane' : 'Pin View to Pane'}</DropdownMenu.Item>
					<DropdownMenu.Separator />
					<DropdownMenu.Item onSelect={() => blockTree.trash(id)} data-testid="database-menu-trash"><ParasolIcon name="lucide:trash-2" />Move to Trash</DropdownMenu.Item>
				</DropdownMenu.Content>
			</DropdownMenu.Root>
		{/if}
		{#if onside && sideTip && !peeked}
			<Button variant="ghost" size="icon-sm" class="text-muted-foreground" aria-label={sideTip.text} onclick={onside} data-testid="side-open" {@attach shellTooltip(sideTip)}><ParasolIcon name="lucide:panel-right" /></Button>
		{/if}
	</div>
	<div class="flex min-h-0 min-w-0 flex-1 flex-col" data-testid="database-view">
		{#key id}
			<ViewHost source={db.source} loading={!db.loaded} view={db.views.view} views={db.views} bind:opened onopen={rowOpened} menu={rowMenu} stackBelow={peeked ? 100000 : 720} history="none" paneId="pw-db-row" strayKeys={false} formulaEditor={dbFormulaEditor} {toaster} />
		{/key}
	</div>
</section>

<style>
	/* The pane's bar, as the page's own (PageShell's) and the side pane's. */
	.pw-db-bar {
		display: flex;
		flex: none;
		align-items: center;
		gap: var(--parasol-space-1);
		min-height: calc(var(--parasol-control-h-md) + var(--parasol-inset));
		padding-inline: var(--parasol-space-2);
		box-shadow: inset 0 -1px 0 var(--border-subtle);
	}
</style>
