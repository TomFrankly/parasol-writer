<!--
  A Block Tree's sidebar: its pages as a tree (PageTreeRow, the kit's nested SidebarItem, as
  Notion's sidebar), dragged to move (the kit's sidebarTree: onto a page's middle goes inside it, onto
  its top or bottom edge goes before or after it; ↑ ↓ walk the rows), one page menu for every row (right-click or ⋯), and Add a Page at the end for
  a new top-level page. In a rail the rows are the kit's flyout tree.
-->
<script lang="ts">
	import { ParasolIcon } from '@parasolui/ui/icon'
	import * as ContextMenu from '@parasolui/ui/context-menu'
	import { SidebarItem, SidebarSection, sidebarTree } from '@parasolui/ui/desktop'
	import { iconOf } from '@parasolui/ui/icon-value'
	import { blockTree } from '../../lib/blocks/block-tree.svelte'
	import PageTreeRow from './PageTreeRow.svelte'

	let { rail = false, onpick }: { rail?: boolean; /** A page was picked (a phone closes the sidebar). */ onpick?: () => void } = $props()

	let renaming = $state<string | null>(null)
	let menuFor = $state<string | undefined>()

	// The open page's row stays in sight: opened from a link or a breadcrumb, the sidebar scrolls to it.
	$effect(() => {
		const id = blockTree.current
		if (!id || blockTree.status !== 'ready') return
		requestAnimationFrame(() => document.querySelector(`[data-page-row="${CSS.escape(id)}"]`)?.scrollIntoView({ block: 'nearest' }))
	})
	const flatIcon = (icon: unknown) => iconOf(icon as never) ?? 'lucide:file-text'
	const favorites = $derived(blockTree.favorites())
	/** The last few pages opened, under Favorites, as Notion's Recents. */
	const recents = $derived(blockTree.recents(4))
	const pick = (fn: () => void) => () => {
		fn()
		onpick?.()
	}
</script>

<ContextMenu.Root bind:value={() => menuFor, (v) => (menuFor = v as string | undefined)}>
	<div class="contents" {@attach sidebarTree({ drop: (id, to, zone) => blockTree.move(id, to, zone), open: (id) => blockTree.setOpen(id, true) })} data-testid="page-tree">
		{#if favorites.length}
			<SidebarSection label="Favorites">
				{#each favorites as page (page.id)}
					<SidebarItem icon={flatIcon(page.icon)} label={page.title || 'Untitled'} active={blockTree.current === page.id} onclick={(e) => (blockTree.go(page.id, { newTab: e.metaKey || e.ctrlKey }), onpick?.())} data-testid="favorite-row" />
				{/each}
			</SidebarSection>
		{/if}
		{#if recents.length && !rail}
			<SidebarSection label="Recents">
				{#each recents as id (id)}
					<SidebarItem icon={flatIcon(blockTree.get(id)?.icon)} label={blockTree.title(id)} onclick={(e) => (blockTree.go(id, { newTab: e.metaKey || e.ctrlKey }), onpick?.())} data-testid="recent-row" />
				{/each}
			</SidebarSection>
		{/if}
		<SidebarSection label="Pages">
			{#each blockTree.children(null) as page (page.id)}
				<PageTreeRow id={page.id} bind:renaming {onpick} />
			{/each}
			{#if !rail}
				<SidebarItem icon="lucide:plus" label="Add a Page" onclick={pick(() => blockTree.add(null))} data-testid="page-add" />
			{/if}
		</SidebarSection>
	</div>
	<ContextMenu.Content class="min-w-52" data-testid="page-menu">
		<ContextMenu.Item onSelect={pick(() => menuFor && blockTree.go(menuFor))}><ParasolIcon name="lucide:file-text" />Open</ContextMenu.Item>
		<ContextMenu.Item onSelect={pick(() => menuFor && blockTree.go(menuFor, { newTab: true }))} data-testid="page-menu-new-tab"><ParasolIcon name="lucide:app-window" />Open in New Tab</ContextMenu.Item>
		<ContextMenu.Item onSelect={pick(() => menuFor && blockTree.add(menuFor))} data-testid="page-menu-add"><ParasolIcon name="lucide:plus" />Add a Page Inside</ContextMenu.Item>
		<ContextMenu.Item onSelect={() => menuFor && (renaming = menuFor)} data-testid="page-menu-rename"><ParasolIcon name="lucide:pencil" />Rename</ContextMenu.Item>
		<ContextMenu.Item onSelect={() => menuFor && blockTree.service.duplicate(menuFor)} data-testid="page-menu-duplicate"><ParasolIcon name="lucide:copy" />Duplicate</ContextMenu.Item>
		<ContextMenu.Item onSelect={() => menuFor && blockTree.setFavorite(menuFor, !blockTree.isFavorite(menuFor))} data-testid="page-menu-favorite"><ParasolIcon name="lucide:star" />{menuFor && blockTree.isFavorite(menuFor) ? 'Remove from Favorites' : 'Add to Favorites'}</ContextMenu.Item>
		<ContextMenu.Item onSelect={() => menuFor && blockTree.askMove(menuFor)} data-testid="page-menu-move"><ParasolIcon name="lucide:corner-up-right" />Move to…</ContextMenu.Item>
		<ContextMenu.Item onSelect={() => menuFor && void blockTree.exportMarkdown(menuFor)} data-testid="page-menu-export"><ParasolIcon name="lucide:download" />Export as Markdown</ContextMenu.Item>
		<ContextMenu.Separator />
		<ContextMenu.Item onSelect={() => menuFor && blockTree.trash(menuFor)} data-testid="page-menu-trash"><ParasolIcon name="lucide:trash-2" />Move to Trash</ContextMenu.Item>
	</ContextMenu.Content>
</ContextMenu.Root>
