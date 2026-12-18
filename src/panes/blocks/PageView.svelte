<!-- A Block Tree node in a pane or a peek: a page, a database's views, or a database row's page. -->
<script lang="ts">
	import type { ComponentProps } from 'svelte'
	import { blockTree, rowOf } from '../../lib/blocks/block-tree.svelte'
	import RowPage from './RowPage.svelte'
	import BlockPage from './BlockPage.svelte'
	import DatabasePage from './DatabasePage.svelte'

	let props: ComponentProps<typeof BlockPage> = $props()
	const id = $derived(props.id ?? blockTree.current)
</script>

{#if id && rowOf(id)}
	<RowPage {id} active={props.active} toggle={props.toggle} onside={props.onside} tip={props.tip} modes={props.modes} lead={props.lead} />
{:else if id && blockTree.isDatabase(id) && !blockTree.tree.isTrashed(id)}
	<DatabasePage {...props} {id} />
{:else}
	<BlockPage {...props} />
{/if}
