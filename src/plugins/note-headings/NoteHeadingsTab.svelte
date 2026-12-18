<!--
  The open note's headings in a Notes workspace (the kit's PageOutline), read from the note's row.
  A heading's name scrolls its page to it. (No zooming into a section here: a row's page is the
  kit's, which has no section view.)
-->
<script lang="ts">
	import { PageOutline } from '@parasolui/views'
	import { EmptyState } from '@parasolui/ui/desktop'
	import { pageSchemaWith } from '@parasolui/editor'
	import type { PluginApp } from '../../lib/plugins/plugin.svelte'
	import { blockTree, rowOf } from '../../lib/blocks/block-tree.svelte'
	import { headingsOf } from '../headings/headings'

	let { app: _app }: { app: PluginApp } = $props()
	const schema = pageSchemaWith({ footnotes: true })
	const row = $derived(rowOf(blockTree.current))
	const heads = $derived.by(() => {
		if (!row) return []
		const db = blockTree.dbs.get(row.db)
		void db.source.cell(row.row, db.source.fields[0]?.id ?? '') // read again after an edit
		for (const f of db.source.fields) if (f.auto) void db.source.cell(row.row, f.id)
		try {
			const doc = db.loaded ? db.source.body(row.row) : null
			return doc ? headingsOf(schema.nodeFromJSON(doc)) : []
		} catch {
			return []
		}
	})
	/** The heading's own element in the page in front: the page's blocks are the editor's children, in order. */
	function jump(i: number) {
		const page = document.querySelector(`[data-pw-row="${CSS.escape(blockTree.current ?? '')}"] .ProseMirror`)
		const found = page?.querySelectorAll(':scope > h1, :scope > h2, :scope > h3, :scope > h4, :scope > h5, :scope > h6')[i]
		found?.scrollIntoView({ block: 'start', behavior: 'smooth' })
	}
</script>

{#if row}
	<div class="pw-outline">
		<PageOutline headings={heads} active={-1} onjump={jump} empty="Headings in this note show here." data-testid="headings" />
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
