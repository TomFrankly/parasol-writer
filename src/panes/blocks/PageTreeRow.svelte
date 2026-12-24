<!--
  One page in a Block Tree's sidebar, with the pages inside it nested under it (the kit's nested
  SidebarItem, as the kit's page rows). Pointed at, it shows + (Add a Page Inside) and ⋯ (the page
  menu: PageTree.svelte); opened with no pages inside, it says so. The row shows the page's own
  icon, else the page glyph.
-->
<script lang="ts">
	import { ParasolIcon } from '@parasolui/ui/icon'
	import * as ContextMenu from '@parasolui/ui/context-menu'
	import { InlineEdit } from '@parasolui/ui/inline-edit'
	import { SidebarItem } from '@parasolui/ui/desktop'
	import { blockTree } from '../../lib/blocks/block-tree.svelte'
	import { tileStyle } from '../../lib/workspace/icons.svelte'
	import Self from './PageTreeRow.svelte'

	let {
		id,
		renaming = $bindable(),
		onpick,
		place = 'pages',
		top = true,
	}: {
		id: string
		renaming: string | null
		onpick?: () => void
		/** Which list the row is in. A row under Favorites or Recents opens and shuts on its own (not with its row under Pages), isn't dragged, and is renamed under Pages. */
		place?: 'pages' | 'favorites' | 'recents'
		/** The list's own row, not a page inside one. */
		top?: boolean
	} = $props()
	const listed = $derived(place === 'pages')
	/** Open under Favorites or Recents: kept for this visit. */
	let openHere = $state(false)

	const node = $derived(blockTree.get(id))
	const parent = $derived(blockTree.hasChildren(id))
	/** In a Notes workspace a folder opens only while it has folders inside, and a database never: its rows are in the list pane. */
	const leaf = $derived(blockTree.notes && node?.kind === 'database' && !(node.folder && parent))
	const label = $derived(node?.title || 'Untitled')
	const icon = $derived(node && blockTree.iconOf(node))

	function rename(title: string) {
		renaming = null
		blockTree.rename(id, title)
	}
</script>

{#snippet inside()}
	{#each blockTree.children(id) as kid (kid.id)}
		<Self id={kid.id} bind:renaming {onpick} {place} top={false} />
	{/each}
{/snippet}

{#if node && icon}
	{#if renaming === id && listed}
		<li>
			<InlineEdit editing value={node.title} label="Name of {label}" placeholder="Untitled" fieldClass="m-0 h-7 w-full px-2 py-0" oncommit={rename} oncancel={() => (renaming = null)} data-testid="page-rename" />
		</li>
	{:else}
		<ContextMenu.Trigger value={id}>
			{#snippet child({ props })}
				<SidebarItem
					{...props}
					{icon}
					class="pw-row"
					style={tileStyle(icon)}
					{label}
					active={(blockTree.current === id || blockTree.listShown() === id) && (listed || top)}
					onclick={(e) => (blockTree.go(id, { newTab: e.metaKey || e.ctrlKey }), onpick?.())}
					onkeydown={(e: KeyboardEvent) => ((props.onkeydown as ((e: KeyboardEvent) => void) | undefined)?.(e), e.key === 'F2' && listed && (e.preventDefault(), (renaming = id)))}
					onauxclick={(e: MouseEvent) => e.button === 1 && (e.preventDefault(), blockTree.go(id, { newTab: true, background: true }))}
					bind:expanded={() => (listed ? blockTree.isOpen(id) : openHere), (on) => (listed ? blockTree.setOpen(id, on) : (openHere = on))}
					children={parent && !leaf ? inside : undefined}
					empty={leaf ? undefined : node.folder ? 'No folders inside' : 'No pages inside'}
					add={node.kind === 'database' ? undefined : { label: 'Add a Page Inside', onclick: () => ((openHere = true), blockTree.add(id), onpick?.()), testid: 'page-add-inside' }}
					data-page-row={listed ? id : undefined}
					data-tree-node={listed ? id : undefined}
					data-note-drop={listed && node.folder ? id : undefined}
					data-testid={listed ? 'page-row' : top ? (place === 'favorites' ? 'favorite-row' : 'recent-row') : 'page-row-inside'}
				>
					{#snippet menu()}<ContextMenu.Grip label="Page menu" icon="lucide:ellipsis" value={id} />{/snippet}
				</SidebarItem>
			{/snippet}
		</ContextMenu.Trigger>
	{/if}
{/if}

