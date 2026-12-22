<!--
  The open note's headings in a Notes workspace (the kit's PageOutline), read from the note's row.
  A heading's name scrolls its page to it; its arrow zooms the page into its section (the heading
  and what's under it), with a path bar above the page to zoom back out, as a Markdown workspace's.
-->
<script lang="ts">
	import { PageOutline } from '@parasolui/views'
	import { EmptyState } from '@parasolui/ui/desktop'
	import type { PluginApp } from '../../lib/plugins/plugin.svelte'
	import { blockTree, rowOf } from '../../lib/blocks/block-tree.svelte'
	import { activeHead, drillTo, headsNow, jumpTo } from './heads'

	let { app }: { app: PluginApp } = $props()
	const row = $derived(rowOf(blockTree.current))
	const heads = $derived(headsNow())
	const active = $derived(activeHead(heads))
</script>

{#if row}
	<div class="pw-outline">
		<PageOutline headings={heads} {active} onjump={(i) => void jumpTo(app, i)} ondrill={(i) => drillTo(app, heads, i)} empty="Headings in this note show here." data-testid="headings" />
	</div>
{:else}
	<EmptyState icon="lucide:list" title="No note selected" />
{/if}

<style>
	.pw-outline {
		flex: 1;
		min-height: 0;
		overflow-y: auto;
		scrollbar-gutter: stable;
		padding: var(--parasol-space-3) var(--parasol-space-2);
	}
</style>
