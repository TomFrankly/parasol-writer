<!--
  Note Info: where the open note's file is, when it last changed, its words and characters, its
  reading time and its tags.
-->
<script lang="ts">
	import { EmptyState } from '@parasolui/ui/desktop'
	import { countWords } from '@parasolui/editor'
	import { readingText } from '@parasolui/ui/writing'
	import { reading } from '../../lib/reading.svelte'
	import type { PluginApp } from '../../lib/plugins/plugin.svelte'
	import { shortDate } from '../../lib/dates'
	import { tagsOf } from '../../lib/workspace/tags'

	let { app }: { app: PluginApp } = $props()

	const text = $derived(app.page?.textBetween(0, app.page.content.size, '\n', ' ') ?? '')
	const words = $derived(app.page ? countWords(app.page) : 0)
	const place = $derived(app.note ? [app.ws.rootOf(app.note.id)?.name ?? '', ...app.ws.pathTo(app.note.folder).slice(1).map((f) => f.name)].filter(Boolean).join(' › ') : '')
	const tags = $derived(app.session ? tagsOf(app.session.text) : [])
</script>

{#if app.note && app.session}
	<dl class="pw-info" data-testid="note-info">
		<dt>File</dt>
		<dd class="pw-info-file">{app.session.path.split('/').pop()}</dd>
		<dt>Folder</dt>
		<dd>{place}</dd>
		<dt>Modified</dt>
		<dd>{shortDate(app.note.modified)}</dd>
		<dt>Words</dt>
		<dd data-testid="note-info-words">{words.toLocaleString('en-US')}</dd>
		<dt>Characters</dt>
		<dd>{text.length.toLocaleString('en-US')}</dd>
		<dt>Reading time</dt>
		<dd>{readingText(words, reading.current)}</dd>
		<dt>Tags</dt>
		<dd>{tags.length ? tags.map((t) => `#${t}`).join(' ') : 'None'}</dd>
	</dl>
{:else}
	<EmptyState icon="lucide:info" title="No note selected" />
{/if}

<style>
	.pw-info {
		display: grid;
		grid-template-columns: auto 1fr;
		gap: var(--parasol-space-2) var(--parasol-space-3);
		margin: 0;
		padding: var(--parasol-inset);
		font-size: var(--parasol-type-caption);
	}
	.pw-info dt {
		color: var(--muted-foreground);
	}
	.pw-info dd {
		margin: 0;
		min-width: 0;
		overflow-wrap: anywhere;
		color: var(--foreground);
	}
</style>
