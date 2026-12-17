<!--
  An open attachment, in the note's place under the same bar: the kit's AttachmentViewer
  (@parasolui/ui/attachment-viewer). A picture fills the page in the lightbox's viewer, a PDF shows in the browser's
  own viewer (the last few kept open, hidden, so going back to one shows it where it was at once),
  audio and video with their controls, a text file as its text, and anything else as its kind and
  size with Download. How each shows is decided by what its bytes are, never by its name: a page or
  script in the folder is never run. The shown file is cached per attachment (Attachments.shown), so
  going back to a tab is instant.
-->
<script lang="ts">
	import type { Snippet } from 'svelte'
	import { PageShell } from '@parasolui/views'
	import { AttachmentViewer, type ShownFile } from '@parasolui/ui/attachment-viewer'
	import { KIND_ICON, kindLabel, type Attachment, type Attachments } from '../lib/workspace/attachments.svelte'

	/** `file`: the attachment this tab shows (null while a kept tab's file is read). */
	let { files, file, bar }: { files: Attachments; file: Attachment | null; bar: Snippet } = $props()

	/** How many PDFs stay open after another file shows. */
	const KEEP_PDFS = 4

	let shown = $state<ShownFile | null>(null)
	let failed = $state<string | null>(null)
	$effect(() => {
		const f = file
		shown = null
		failed = null
		if (!f) return
		let live = true
		files.shown(f).then(
			(s) => live && (shown = s),
			(e: Error) => live && (failed = e.message),
		)
		return () => (live = false)
	})
	const facts = (f: Attachment, extra: { width?: number; height?: number; duration?: number }) => (files.facts[f.id] = { ...files.facts[f.id], ...extra })
</script>

<div class="flex min-h-0 min-w-0 flex-1 flex-col">
	<PageShell focusOnMount={false} toc={false} label={file ? file.name : 'Attachment'} {bar} empty={view} data-testid="attachment-page" />
</div>

{#snippet view()}
	{#if file}
		{@const f = file}
		<AttachmentViewer
			class="pw-att"
			{shown}
			name={f.name}
			picture="viewer"
			actions="fallback"
			keep={KEEP_PDFS}
			key={f.id}
			label={kindLabel(f)}
			icon={KIND_ICON[f.kind]}
			error={failed}
			onfacts={(x) => facts(f, x)}
			data-kind={f.kind}
			data-testid="attachment-view"
		/>
	{/if}
{/snippet}

<style>
	/* The viewer fills the page under the bar: a picture and a PDF edge to edge, the rest with a margin. */
	:global(.pw-att) {
		height: 100%;
		min-height: 0;
		padding: var(--parasol-space-4);
	}
	:global(.pw-att:is([data-show='image'], [data-show='svg'], [data-show='pdf'])) {
		padding: 0;
	}
</style>
