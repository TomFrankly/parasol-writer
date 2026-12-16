<!--
  Note Info: where the open note's file is, when it was made and last changed, its words and characters, its
  reading time and its tags.
-->
<script lang="ts">
	import { DetailFields, EmptyState, type DetailField } from '@parasolui/ui/desktop'
	import { countWords } from '@parasolui/editor'
	import { readingText } from '@parasolui/ui/writing'
	import { reading } from '../../lib/reading.svelte'
	import type { PluginApp } from '../../lib/plugins/plugin.svelte'
	import { shortDate } from '../../lib/dates'
	import { PageProperties } from '@parasolui/views'

	let { app }: { app: PluginApp } = $props()

	const text = $derived(app.page?.textBetween(0, app.page.content.size, '\n', ' ') ?? '')
	const words = $derived(app.page ? countWords(app.page) : 0)
	const place = $derived(app.note ? [app.ws.rootOf(app.note.id)?.name ?? '', ...app.ws.pathTo(app.note.folder).slice(1).map((f) => f.name)].filter(Boolean).join(' › ') : '')
	// The kit's property list (label beside value; stacked when the pane is narrow).
	const facts = $derived<DetailField[]>(
		app.note && app.session
			? [
					{ key: 'file', label: 'File', icon: 'lucide:file-text', value: app.session.path.split('/').pop() ?? '' },
					{ key: 'folder', label: 'Folder', icon: 'lucide:folder', value: place },
					...(app.note.created ? [{ key: 'created' as const, label: 'Created', icon: 'lucide:calendar' as const, value: shortDate(app.note.created), copy: '' }] : []),
					{ key: 'modified', label: 'Modified', icon: 'lucide:clock', value: shortDate(app.note.modified), copy: '' },
					{ key: 'words', label: 'Words', icon: 'lucide:hash', value: words.toLocaleString('en-US'), copy: '' },
					{ key: 'characters', label: 'Characters', icon: 'lucide:type', value: text.length.toLocaleString('en-US'), copy: '' },
					{ key: 'reading', label: 'Reading time', icon: 'lucide:book-open', value: readingText(words, reading.current), copy: '' },
				]
			: [],
	)
</script>

{#if app.note && app.session}
	<div class="pw-info" data-testid="note-info">
		<PageProperties vm={app.tags.vm} id={app.note.id} fields={[app.tags.field]} testid="note-info-tags" />
		<DetailFields fields={facts} />
	</div>
{:else}
	<EmptyState icon="lucide:info" title="No note selected" />
{/if}

<style>
	.pw-info {
		display: flex;
		flex-direction: column;
		gap: var(--parasol-space-1);
		min-height: 0;
		overflow-y: auto;
		padding: var(--parasol-space-3);
	}
	/* workaround: DetailFields always starts a new section (a section gap above it); here it carries
	   on the tags' list, so it sits a row's gap below them. */
	.pw-info > :global(.parasol-fields) {
		margin-top: calc(var(--parasol-space-2) - var(--parasol-space-1));
	}
</style>
