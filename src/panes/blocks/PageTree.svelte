<!--
  A Block Tree's sidebar: its pages as a tree (PageTreeRow, the kit's nested SidebarItem, as
  Notion's sidebar), dragged to move (the kit's sidebarTree: onto a page's middle goes inside it, onto
  its top or bottom edge goes before or after it; ↑ ↓ walk the rows), one page menu for every row (right-click or ⋯). Its sections (Favorites, Recents, Pages) fold, and
  the + on Pages adds a page or a database at the top level. In a rail the rows are the kit's flyout tree.
-->
<script lang="ts">
	import { ParasolIcon } from '@parasolui/ui/icon'
	import { NOTES_DATABASES } from '../../lib/blocks/features'
	import * as ContextMenu from '@parasolui/ui/context-menu'
	import * as DropdownMenu from '@parasolui/ui/dropdown-menu'
	import { Button } from '@parasolui/ui/button'
	import { persisted } from '@parasolui/ui/persisted'
	import { SidebarItem, SidebarSection, shellTooltip, sidebarTree } from '@parasolui/ui/desktop'
	import { BOOKMARKS, TAG, blockTree } from '../../lib/blocks/block-tree.svelte'
	import { tileStyle } from '../../lib/workspace/icons.svelte'
	import '../sidebar-rows.css'
	import RowIconPicker from '../RowIconPicker.svelte'
	import PageTreeRow from './PageTreeRow.svelte'

	let { rail = false, onpick, onimport }: { rail?: boolean; /** Import Notes… from a folder's menu. */ onimport?: (folder: string) => void; /** A page was picked (a phone closes the sidebar). */ onpick?: () => void } = $props()

	let renaming = $state<string | null>(null)
	let menuFor = $state<string | undefined>()
	const tags = $derived(blockTree.notes ? blockTree.tags() : [])
	let tagMenuFor = $state<string | undefined>()
	const tagFor = $derived(tags.find((t) => t.id === tagMenuFor))

	let box = $state<HTMLElement | null>(null)
	let iconPicker = $state<RowIconPicker | null>(null)
	/** Change Icon from a row's menu: the picker beside its row (under Pages or Folders, else wherever the page is listed). */
	function changeIcon(id: string) {
		const node = blockTree.get(id)
		const row = () => box?.querySelector<HTMLElement>(`[data-page-row="${CSS.escape(id)}"]`) ?? null
		if (node) iconPicker?.pick({ label: node.folder ? 'Folder icon' : node.kind === 'database' ? 'Database icon' : 'Page icon', row, value: () => blockTree.iconOf(blockTree.get(id) ?? node), set: (icon) => blockTree.setIcon(id, icon), done: () => row()?.focus() })
	}
	function changeTagIcon(id: string) {
		const row = () => box?.querySelector<HTMLElement>(`[data-tag-row="${CSS.escape(id)}"]`) ?? null
		iconPicker?.pick({ label: 'Tag icon', row, value: () => blockTree.tagIcon(id), set: (icon) => blockTree.setTagIcon(id, icon), done: () => row()?.focus() })
	}
	$effect(() => {
		if (menuFor !== undefined || tagMenuFor !== undefined) iconPicker?.preload()
	})
	const ALL = { type: 'icon', name: 'lucide:files' } as const
	const MARKED = { type: 'icon', name: 'lucide:bookmark' } as const

	// The open page's row stays in sight: opened from a link or a breadcrumb, the sidebar scrolls to it.
	$effect(() => {
		const id = blockTree.current
		if (!id || blockTree.status !== 'ready') return
		requestAnimationFrame(() => document.querySelector(`[data-page-row="${CSS.escape(id)}"]`)?.scrollIntoView({ block: 'nearest' }))
	})
	const favorites = $derived(blockTree.favorites())
	/** The last few pages opened, under Favorites, as Notion's Recents. */
	const recents = $derived(blockTree.recents(4))
	/** The sidebar's sections that are closed, kept on this device. */
	const shut = persisted<string[]>('parasol-writer:block-sections-closed', [])
	const fold = (id: string, open: boolean) => (shut.current = open ? shut.current.filter((s) => s !== id) : [...shut.current.filter((s) => s !== id), id])
	/** New Folder: made, shown in the list pane, and named in place once the click that made it is over. */
	function newFolder(parent: string | null = null) {
		fold('folders', true)
		const id = blockTree.newFolder(undefined, parent)
		blockTree.go(id)
		// From the + it's named once the click is over; from a row's menu, as Rename does it.
		if (parent) renaming = id
		else setTimeout(() => (renaming = id), 50)
	}
	const pick = (fn: () => void) => () => {
		fn()
		onpick?.()
	}
</script>

<ContextMenu.Root bind:value={() => menuFor, (v) => (menuFor = v as string | undefined)}>
	<div class="pw-nav contents" bind:this={box} {@attach sidebarTree({ drop: (id, to, zone) => blockTree.move(id, to, zone), open: (id) => blockTree.setOpen(id, true) })} data-testid="page-tree">
		{#if favorites.length}
			<SidebarSection label="Favorites" collapsible bind:open={() => !shut.current.includes('favorites'), (o) => fold('favorites', o)}>
				{#each favorites as page (page.id)}
					<PageTreeRow id={page.id} bind:renaming {onpick} place="favorites" />
				{/each}
			</SidebarSection>
		{/if}
		{#if recents.length && !rail}
			<SidebarSection label="Recents" collapsible bind:open={() => !shut.current.includes('recents'), (o) => fold('recents', o)}>
				{#each recents as id (id)}
					<PageTreeRow {id} bind:renaming {onpick} place="recents" />
				{/each}
			</SidebarSection>
		{/if}
		{#if blockTree.notes}
			{@const all = blockTree.allNotes()}
			<!-- One section, so the two rows sit as close as a section's rows do. -->
			<SidebarSection>
				{#if all}<SidebarItem icon={ALL} class="pw-row" style={tileStyle(ALL)} label="All Notes" active={blockTree.listShown() === all} onclick={pick(() => blockTree.go(all))} data-testid="notes-all" />{/if}
				<SidebarItem icon={MARKED} class="pw-row" style={tileStyle(MARKED)} label="Bookmarks" active={blockTree.listShown() === BOOKMARKS} onclick={pick(() => blockTree.go(BOOKMARKS))} data-note-drop={BOOKMARKS} data-testid="notes-bookmarks" />
			</SidebarSection>
			<SidebarSection label="Folders" collapsible bind:open={() => !shut.current.includes('folders'), (o) => fold('folders', o)}>
				{#snippet actions()}
					<Button variant="ghost" size="icon-xs" aria-label="New Folder" onclick={pick(() => newFolder())} data-testid="folder-add" {@attach shellTooltip('New Folder')}><ParasolIcon name="lucide:plus" /></Button>
				{/snippet}
				{#each blockTree.children(null).filter((n) => n.kind === 'database' && n.folder) as page (page.id)}
					<PageTreeRow id={page.id} bind:renaming {onpick} />
				{/each}
			</SidebarSection>
			{#if NOTES_DATABASES}
			<SidebarSection label="Databases" collapsible bind:open={() => !shut.current.includes('databases'), (o) => fold('databases', o)}>
				{#snippet actions()}
					<DropdownMenu.Root>
						<DropdownMenu.Trigger>
							{#snippet child({ props })}
								<Button {...props} variant="ghost" size="icon-xs" aria-label="New Database" data-testid="page-add" {@attach shellTooltip('New Database')}><ParasolIcon name="lucide:plus" /></Button>
							{/snippet}
						</DropdownMenu.Trigger>
						<DropdownMenu.Content align="start" class="min-w-44">
							<DropdownMenu.Item onSelect={pick(() => (fold('databases', true), blockTree.go(blockTree.newDatabase(null, { title: 'Untitled Database', kind: 'list' }))))} data-testid="database-add"><ParasolIcon name="lucide:database" />Empty Database</DropdownMenu.Item>
							<DropdownMenu.Item onSelect={pick(() => (fold('databases', true), void blockTree.newTasks()))} data-testid="database-add-tasks"><ParasolIcon name="lucide:circle-check" />Tasks</DropdownMenu.Item>
						</DropdownMenu.Content>
					</DropdownMenu.Root>
				{/snippet}
				{#each blockTree.children(null).filter((n) => n.kind === 'database' && !n.folder) as page (page.id)}
					<PageTreeRow id={page.id} bind:renaming {onpick} />
				{/each}
			</SidebarSection>
			{/if}
			{#if tags.length}
				<ContextMenu.Root bind:value={() => tagMenuFor, (v) => (tagMenuFor = v as string | undefined)}>
					<SidebarSection label="Tags" collapsible bind:open={() => !shut.current.includes('tags'), (o) => fold('tags', o)}>
						{#each tags as t (t.id)}
							<ContextMenu.Trigger value={t.id}>
								{#snippet child({ props })}
									<SidebarItem {...props} icon={blockTree.tagIcon(t.id)} class="pw-row" style={tileStyle(blockTree.tagIcon(t.id))} label={t.label} count={t.count} active={blockTree.listShown() === TAG + t.id} onclick={pick(() => blockTree.go(TAG + t.id))} data-tag-row={t.id} data-testid="notes-tag" />
								{/snippet}
							</ContextMenu.Trigger>
						{/each}
					</SidebarSection>
					<ContextMenu.Content class="min-w-48">
						{#if tagFor}
							<ContextMenu.Item onSelect={pick(() => blockTree.go(TAG + tagFor.id))}><ParasolIcon name="lucide:hash" />Show Notes</ContextMenu.Item>
							<ContextMenu.Item onSelect={() => changeTagIcon(tagFor.id)} data-testid="tag-menu-icon"><ParasolIcon name="lucide:smile" />Change Icon</ContextMenu.Item>
						{/if}
					</ContextMenu.Content>
				</ContextMenu.Root>
			{/if}
		{:else}
		<SidebarSection label="Pages" collapsible bind:open={() => !shut.current.includes('pages'), (o) => fold('pages', o)}>
			{#snippet actions()}
				<DropdownMenu.Root>
					<DropdownMenu.Trigger>
						{#snippet child({ props })}
							<Button {...props} variant="ghost" size="icon-xs" aria-label="Add" data-testid="page-add" {@attach shellTooltip('Add a page or database')}><ParasolIcon name="lucide:plus" /></Button>
						{/snippet}
					</DropdownMenu.Trigger>
					<DropdownMenu.Content align="start" class="min-w-44">
						<DropdownMenu.Item onSelect={pick(() => (fold('pages', true), blockTree.add(null)))} data-testid="page-add-page"><ParasolIcon name="lucide:file-text" />Page</DropdownMenu.Item>
						<DropdownMenu.Item onSelect={pick(() => (fold('pages', true), blockTree.go(blockTree.newDatabase(null, { title: 'Untitled Database' }))))} data-testid="database-add"><ParasolIcon name="lucide:database" />Database</DropdownMenu.Item>
					</DropdownMenu.Content>
				</DropdownMenu.Root>
			{/snippet}
			{#each blockTree.children(null) as page (page.id)}
				<PageTreeRow id={page.id} bind:renaming {onpick} />
			{/each}
		</SidebarSection>
		{/if}
	</div>
	<ContextMenu.Content class="min-w-52" data-testid="page-menu">
		<ContextMenu.Item onSelect={pick(() => menuFor && blockTree.go(menuFor))}><ParasolIcon name="lucide:file-text" />Open</ContextMenu.Item>
		{#if menuFor && blockTree.notes && blockTree.isDatabase(menuFor)}
			{@const folder = !!blockTree.get(menuFor)?.folder}
			{#if folder}
				<ContextMenu.Item onSelect={() => menuFor && newFolder(menuFor)} data-testid="page-menu-folder-inside"><ParasolIcon name="lucide:folder-plus" />New Folder Inside</ContextMenu.Item>
				{#if onimport}<ContextMenu.Item onSelect={() => menuFor && onimport(menuFor)} data-testid="page-menu-import-notes"><ParasolIcon name="lucide:file-up" />Import Notes…</ContextMenu.Item>{/if}
				<ContextMenu.Item onSelect={() => menuFor && void blockTree.exportNotes(menuFor)} data-testid="page-menu-export-notes"><ParasolIcon name="lucide:download" />Export as Markdown</ContextMenu.Item>
			{/if}
			{#if NOTES_DATABASES && !blockTree.get(menuFor)?.parent && !blockTree.hasChildren(menuFor)}
			<ContextMenu.Item onSelect={() => menuFor && blockTree.tree.update(menuFor, { folder: folder ? undefined : true })} data-testid="page-menu-folder"><ParasolIcon name={folder ? 'lucide:database' : 'lucide:folder'} />{folder ? 'Move to Databases' : 'Move to Folders'}</ContextMenu.Item>
			{/if}
		{/if}
		{#if !(menuFor && blockTree.notes && blockTree.isDatabase(menuFor))}
			<ContextMenu.Item onSelect={pick(() => menuFor && blockTree.go(menuFor, { newTab: true }))} data-testid="page-menu-new-tab"><ParasolIcon name="lucide:app-window" />Open in New Tab</ContextMenu.Item>
		{/if}
		<ContextMenu.Item onSelect={() => menuFor && (renaming = menuFor)} data-testid="page-menu-rename"><ParasolIcon name="lucide:pencil" />Rename<ContextMenu.Shortcut keys="F2" /></ContextMenu.Item>
		<ContextMenu.Item onSelect={() => menuFor && changeIcon(menuFor)} data-testid="page-menu-icon"><ParasolIcon name="lucide:smile" />Change Icon</ContextMenu.Item>
		<ContextMenu.Item onSelect={() => menuFor && blockTree.duplicate(menuFor)} data-testid="page-menu-duplicate"><ParasolIcon name="lucide:copy" />Duplicate</ContextMenu.Item>
		{#if !blockTree.notes}
			<ContextMenu.Item onSelect={() => menuFor && blockTree.setFavorite(menuFor, !blockTree.isFavorite(menuFor))} data-testid="page-menu-favorite"><ParasolIcon name="lucide:star" />{menuFor && blockTree.isFavorite(menuFor) ? 'Remove from Favorites' : 'Add to Favorites'}</ContextMenu.Item>
		{/if}
		{#if !blockTree.notes}
			<ContextMenu.Item onSelect={() => menuFor && blockTree.askMove(menuFor)} data-testid="page-menu-move"><ParasolIcon name="lucide:corner-up-right" />Move to…</ContextMenu.Item>
		{/if}
		{#if !blockTree.notes}
			<ContextMenu.Item onSelect={() => menuFor && void blockTree.exportMarkdown(menuFor)} data-testid="page-menu-export"><ParasolIcon name="lucide:download" />Export as Markdown</ContextMenu.Item>
		{/if}
		<ContextMenu.Separator />
		<ContextMenu.Item onSelect={() => menuFor && blockTree.trash(menuFor)} data-testid="page-menu-trash"><ParasolIcon name="lucide:trash-2" />Move to Trash</ContextMenu.Item>
	</ContextMenu.Content>
</ContextMenu.Root>
<RowIconPicker bind:this={iconPicker} />
