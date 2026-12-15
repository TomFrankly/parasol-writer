<!--
  An open attachment, in the note's place under the same bar: a picture fit to the pane (a click
  shows it at full size), a PDF in the browser's own viewer, audio and video with their controls,
  and anything else as its icon and name with Download and Open in New Tab.
-->
<script lang="ts">
	import type { Snippet } from 'svelte'
	import { PageShell } from '@parasolui/views'
	import { Button } from '@parasolui/ui/button'
	import { ParasolIcon } from '@parasolui/ui/icon'
	import { EmptyState, shellTooltip } from '@parasolui/ui/desktop'
	import { KIND_ICON, fileSize, kindLabel, type Attachment, type Attachments } from '../lib/workspace/attachments.svelte'

	/** `file`: the attachment this tab shows (null while a kept tab's file is read). */
	let { files, file, bar }: { files: Attachments; file: Attachment | null; bar: Snippet } = $props()

	let src = $state<string | null>(null)
	let failed = $state<string | null>(null)
	let zoomed = $state(false)
	$effect(() => {
		const f = file
		src = null
		failed = null
		zoomed = false
		if (!f) return
		let live = true
		files.url(f).then(
			(u) => live && (src = u),
			(e: Error) => live && (failed = e.message),
		)
		return () => (live = false)
	})

	function download() {
		if (!src || !file) return
		const a = document.createElement('a')
		// link-ok: a blob URL the app made from the file's own bytes, never a typed or read address.
		a.href = src
		a.download = file.name
		a.click()
	}
	const facts = (extra: { width?: number; height?: number; duration?: number }) => file && (files.facts[file.id] = { ...files.facts[file.id], ...extra })
</script>

<div class="flex min-h-0 min-w-0 flex-1 flex-col">
	<PageShell focusOnMount={false} toc={false} label={file ? file.name : 'Attachment'} {bar} empty={view} data-testid="attachment-page" />
</div>

{#snippet view()}
	{#if file}
		<div class="pw-att" data-kind={file.kind} data-testid="attachment-view">
			{#if failed}
				<EmptyState icon="lucide:file-x" title="Couldn’t open {file.name}" description={failed} />
			{:else if !src}
				<!-- Reading the file. -->
			{:else if file.kind === 'image'}
				<!-- button-ok: the picture itself is the zoom control (as Preview's), so it can't take a kit Button's height and padding. -->
				<button type="button" class="pw-att-image" class:zoomed aria-label={zoomed ? 'Fit to Window' : 'Actual Size'} aria-pressed={zoomed} onclick={() => (zoomed = !zoomed)} {@attach shellTooltip(zoomed ? 'Fit to Window' : 'Actual Size')}>
					<!-- img-ok: the file itself, at its own size or fit to the pane (Preview's view), not a framed picture. -->
					<img {src} alt={file.name} onload={(e) => { const img = e.currentTarget as HTMLImageElement; facts({ width: img.naturalWidth, height: img.naturalHeight }) }} data-testid="attachment-image" />
				</button>
			{:else if file.kind === 'pdf'}
				<iframe class="pw-att-frame" {src} title={file.name} data-testid="attachment-pdf"></iframe>
			{:else if file.kind === 'video'}
				<!-- svelte-ignore a11y_media_has_caption -->
				<video class="pw-att-video" {src} controls onloadedmetadata={(e) => facts({ width: e.currentTarget.videoWidth, height: e.currentTarget.videoHeight, duration: e.currentTarget.duration })} data-testid="attachment-video"></video>
			{:else if file.kind === 'audio'}
				<div class="pw-att-file">
					<span class="pw-att-big"><ParasolIcon name={KIND_ICON.audio} class="size-12" /></span>
					<span class="pw-att-name">{file.name}</span>
					<audio {src} controls onloadedmetadata={(e) => facts({ duration: e.currentTarget.duration })} data-testid="attachment-audio"></audio>
				</div>
			{:else}
				<div class="pw-att-file" data-testid="attachment-other">
					<span class="pw-att-big"><ParasolIcon name={KIND_ICON[file.kind]} class="size-12" /></span>
					<span class="pw-att-name">{file.name}</span>
					<span class="pw-att-meta">{kindLabel(file)} · {fileSize(file.size)}</span>
					<div class="pw-att-actions">
						<Button onclick={download} data-testid="attachment-download"><ParasolIcon name="lucide:download" class="size-4" />Download</Button>
						<Button variant="outline" href={src} target="_blank" rel="noopener"><ParasolIcon name="lucide:external-link" class="size-4" />Open in New Tab</Button>
					</div>
				</div>
			{/if}
		</div>
	{/if}
{/snippet}

<style>
	.pw-att {
		display: flex;
		align-items: center;
		justify-content: center;
		box-sizing: border-box;
		height: 100%;
		min-height: 0;
		padding: var(--parasol-space-4);
	}
	.pw-att[data-kind='pdf'] {
		padding: 0;
	}
	.pw-att-image {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 100%;
		height: 100%;
		padding: 0;
		border: 0;
		background: none;
		cursor: zoom-in;
	}
	.pw-att-image img {
		max-width: 100%;
		max-height: 100%;
		object-fit: contain;
	}
	/* Actual Size: the picture at its own pixels, the pane scrolling round it. */
	.pw-att-image.zoomed {
		display: block;
		width: auto;
		height: auto;
		cursor: zoom-out;
	}
	.pw-att-image.zoomed img {
		max-width: none;
		max-height: none;
	}
	.pw-att:has(.zoomed) {
		display: block;
		height: auto;
	}
	.pw-att-frame {
		width: 100%;
		height: 100%;
		border: 0;
	}
	.pw-att-video {
		max-width: 100%;
		max-height: 100%;
	}
	.pw-att-file {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: var(--parasol-space-3);
		text-align: center;
	}
	.pw-att-big {
		color: var(--muted-foreground);
	}
	.pw-att-name {
		font-size: var(--parasol-type-title);
		line-height: var(--parasol-leading-title);
		font-weight: var(--parasol-font-weight-semibold);
		color: var(--foreground-strong);
		overflow-wrap: anywhere;
	}
	.pw-att-meta {
		font-size: var(--parasol-type-caption);
		color: var(--muted-foreground);
	}
	.pw-att-actions {
		display: flex;
		flex-wrap: wrap;
		justify-content: center;
		gap: var(--parasol-space-2);
	}
</style>
