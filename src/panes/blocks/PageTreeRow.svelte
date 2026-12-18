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
	import { iconOf } from '@parasolui/ui/icon-value'
	import { blockTree } from '../../lib/blocks/block-tree.svelte'
	import Self from './PageTreeRow.svelte'

	let { id, renaming = $bindable(), onpick }: { id: string; renaming: string | null; onpick?: () => void } = $props()

	const node = $derived(blockTree.get(id))
	const parent = $derived(blockTree.hasChildren(id))
	const label = $derived(node?.title || 'Untitled')

	function rename(title: string) {
		renaming = null
		blockTree.rename(id, title)
	}
</script>

{#snippet inside()}
	{#each blockTree.children(id) as kid (kid.id)}
		<Self id={kid.id} bind:renaming {onpick} />
	{/each}
{/snippet}

{#if node}
	{#if renaming === id}
		<li>
			<InlineEdit editing value={node.title} label="Name of {label}" placeholder="Untitled" fieldClass="m-0 h-7 w-full px-2 py-0" oncommit={rename} oncancel={() => (renaming = null)} data-testid="page-rename" />
		</li>
	{:else}
		<ContextMenu.Trigger value={id}>
			{#snippet child({ props })}
				<SidebarItem
					{...props}
					icon={iconOf(node.icon) ?? 'lucide:file-text'}
					{label}
					active={blockTree.current === id}
					onclick={(e) => (blockTree.go(id, { newTab: e.metaKey || e.ctrlKey }), onpick?.())}
					onauxclick={(e: MouseEvent) => e.button === 1 && (e.preventDefault(), blockTree.go(id, { newTab: true, background: true }))}
					bind:expanded={() => blockTree.isOpen(id), (on) => blockTree.setOpen(id, on)}
					children={parent ? inside : undefined}
					empty="No pages inside"
					add={{ label: 'Add a Page Inside', onclick: () => (blockTree.add(id), onpick?.()), testid: 'page-add-inside' }}
					data-page-row={id}
					data-tree-node={id}
					data-testid="page-row"
				>
					{#snippet menu()}<ContextMenu.Grip label="Page menu" icon="lucide:ellipsis" value={id} />{/snippet}
				</SidebarItem>
			{/snippet}
		</ContextMenu.Trigger>
	{/if}
{/if}

