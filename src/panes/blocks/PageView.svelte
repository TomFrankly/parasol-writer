<!-- A Block Tree node in a pane or a peek: a page, or a database's views. -->
<script lang="ts">
	import type { ComponentProps } from 'svelte'
	import { blockTree } from '../../lib/blocks/block-tree.svelte'
	import BlockPage from './BlockPage.svelte'
	import DatabasePage from './DatabasePage.svelte'

	let props: ComponentProps<typeof BlockPage> = $props()
	const id = $derived(props.id ?? blockTree.current)
</script>

{#if id && blockTree.isDatabase(id) && !blockTree.tree.isTrashed(id)}
	<DatabasePage {...props} {id} />
{:else}
	<BlockPage {...props} />
{/if}
