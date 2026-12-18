<!--
  Page Info, for a Block Tree: where the page in front is, when it was made and last edited, its
  words, characters and reading time, and how many pages are inside it. The page in front is the
  open page, or a peeked page while it has focus.
-->
<script lang="ts">
	import { DetailFields, EmptyState, type DetailField } from '@parasolui/ui/desktop'
	import { countWords, pageSchemaWith } from '@parasolui/editor'
	import { readingText } from '@parasolui/ui/writing'
	import { reading } from '../../lib/reading.svelte'
	import { shortDate } from '../../lib/dates'
	import type { PluginApp } from '../../lib/plugins/plugin.svelte'
	import { PageProperties, ViewModel } from '@parasolui/views'
	import { blockTree, rowOf } from '../../lib/blocks/block-tree.svelte'

	// The app's state for plugins is the notes'; a Block Tree's pages come from its own tree.
	let { app: _app }: { app: PluginApp } = $props()
	const schema = pageSchemaWith({ footnotes: true })
	const node = $derived(blockTree.active ? (blockTree.get(blockTree.active) ?? null) : null)
	/** A database row's page in front (opened in a tab): its database and its text's counts. */
	const row = $derived(blockTree.active ? null : rowOf(blockTree.current))
	/** A Notes workspace: the row's properties are here, not under its title (its page says so: RowPage). */
	const rowDb = $derived(row && blockTree.notes ? blockTree.dbs.get(row.db) : null)
	const vm = $derived(rowDb?.loaded ? new ViewModel(rowDb.source, rowDb.views.view) : null)
	const listed = $derived(vm ? vm.source.fields.filter((f) => !f.primary && !f.pageIcon && !f.pageCover) : [])
	const rowCounts = $derived.by(() => {
		if (!row) return null
		const db = blockTree.dbs.get(row.db)
		void db.source.cell(row.row, db.source.fields[0]?.id ?? '') // read again after an edit
		try {
			const doc = db.loaded ? db.source.body(row.row) : null
			const page = doc ? schema.nodeFromJSON(doc) : null
			return { words: page ? countWords(page) : 0, characters: page ? page.textBetween(0, page.content.size, '\n', ' ').length : 0 }
		} catch {
			return { words: 0, characters: 0 }
		}
	})
	const rowFacts = $derived.by<DetailField[]>(() => {
		if (!row || !rowCounts) return []
		const n = (v: number) => v.toLocaleString('en-US')
		return [
			blockTree.isNote(blockTree.current) ? { key: 'in', label: 'Folder', icon: 'lucide:folder', value: blockTree.path(row.db).map((p) => p.title || 'Untitled').join(' › ') } : { key: 'in', label: 'Database', icon: 'lucide:database', value: blockTree.path(row.db).map((p) => p.title || 'Untitled').join(' › ') },
			{ key: 'words', label: 'Words', icon: 'lucide:hash', value: n(rowCounts.words), copy: '' },
			{ key: 'characters', label: 'Characters', icon: 'lucide:type', value: n(rowCounts.characters), copy: '' },
			{ key: 'reading', label: 'Reading time', icon: 'lucide:book-open', value: readingText(rowCounts.words, reading.current), copy: '' },
		]
	})
	/** The page's text and word count, read again after each edit. */
	let counts = $state<{ words: number; characters: number } | null>(null)
	$effect(() => {
		const id = node?.id
		void blockTree.edits[id ?? '']?.n
		void blockTree.rev
		if (!id) return void (counts = null)
		let stale = false
		void blockTree.doc(id).then((doc) => {
			if (stale) return
			try {
				const page = doc ? schema.nodeFromJSON(doc) : null
				counts = { words: page ? countWords(page) : 0, characters: page ? page.textBetween(0, page.content.size, '\n', ' ').length : 0 }
			} catch {
				counts = { words: 0, characters: 0 }
			}
		})
		return () => (stale = true)
	})
	const inside = (id: string): number => blockTree.children(id).reduce((n, c) => n + 1 + inside(c.id), 0)
	const facts = $derived.by<DetailField[]>(() => {
		if (!node) return []
		const where = blockTree.path(node.id).slice(0, -1).map((n) => n.title || 'Untitled').join(' › ')
		const { created, modified } = blockTree.times(node.id)
		const pages = inside(node.id)
		const n = (v: number) => v.toLocaleString('en-US')
		return [
			{ key: 'in', label: 'Inside', icon: 'lucide:folder', value: where || 'Top level' },
			...(created ? [{ key: 'created', label: 'Created', icon: 'lucide:calendar' as const, value: shortDate(created), copy: '' }] : []),
			...(modified ? [{ key: 'modified', label: 'Last edited', icon: 'lucide:clock' as const, value: shortDate(modified), copy: '' }] : []),
			{ key: 'words', label: 'Words', icon: 'lucide:hash', value: n(counts?.words ?? 0), copy: '' },
			{ key: 'characters', label: 'Characters', icon: 'lucide:type', value: n(counts?.characters ?? 0), copy: '' },
			{ key: 'reading', label: 'Reading time', icon: 'lucide:book-open', value: readingText(counts?.words ?? 0, reading.current), copy: '' },
			{ key: 'pages', label: 'Pages inside', icon: 'lucide:files', value: n(pages), copy: '' },
		]
	})
</script>

{#if node || row}
	<div class="pw-page-info" data-testid="page-info">
		{#if row && vm && listed.length}<PageProperties {vm} id={row.row} fields={listed} testid="note-info-props" />{/if}
		<DetailFields fields={node ? facts : rowFacts} />
	</div>
{:else}
	<EmptyState icon="lucide:info" title="No page open" />
{/if}

<style>
	.pw-page-info {
		display: flex;
		flex-direction: column;
		gap: var(--parasol-space-1);
		min-height: 0;
		overflow-y: auto;
		padding: var(--parasol-space-3);
	}
</style>
