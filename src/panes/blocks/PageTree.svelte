<!--
  A Block Tree's sidebar: its pages as a tree (PageTreeRow, the kit's nested SidebarItem, as
  Notion's sidebar), one page menu for every row (right-click or ⋯), and Add a Page at the end for
  a new top-level page. In a rail the rows are the kit's flyout tree.
-->
<script lang="ts">
	import { ParasolIcon } from '@parasolui/ui/icon'
	import * as ContextMenu from '@parasolui/ui/context-menu'
	import { SidebarItem, SidebarSection } from '@parasolui/ui/desktop'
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
	const pick = (fn: () => void) => () => {
		fn()
		onpick?.()
	}
</script>

<ContextMenu.Root bind:value={() => menuFor, (v) => (menuFor = v as string | undefined)}>
	<SidebarSection label="Pages">
		{#each blockTree.children(null) as page (page.id)}
			<PageTreeRow id={page.id} bind:renaming {onpick} />
		{/each}
		{#if !rail}
			<SidebarItem icon="lucide:plus" label="Add a Page" onclick={pick(() => blockTree.add(null))} data-testid="page-add" />
		{/if}
	</SidebarSection>
	<ContextMenu.Content class="min-w-52" data-testid="page-menu">
		<ContextMenu.Item onSelect={pick(() => menuFor && blockTree.go(menuFor))}><ParasolIcon name="lucide:file-text" />Open</ContextMenu.Item>
		<ContextMenu.Item onSelect={pick(() => menuFor && blockTree.add(menuFor))} data-testid="page-menu-add"><ParasolIcon name="lucide:plus" />Add a Page Inside</ContextMenu.Item>
		<ContextMenu.Item onSelect={() => menuFor && (renaming = menuFor)} data-testid="page-menu-rename"><ParasolIcon name="lucide:pencil" />Rename</ContextMenu.Item>
		<ContextMenu.Item onSelect={() => menuFor && blockTree.service.duplicate(menuFor)} data-testid="page-menu-duplicate"><ParasolIcon name="lucide:copy" />Duplicate</ContextMenu.Item>
		<ContextMenu.Separator />
		<ContextMenu.Item onSelect={() => menuFor && blockTree.trash(menuFor)} data-testid="page-menu-trash"><ParasolIcon name="lucide:trash-2" />Move to Trash</ContextMenu.Item>
	</ContextMenu.Content>
</ContextMenu.Root>
