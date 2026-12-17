<!--
  A file shown in place, the way a mail app or a notes app shows an attachment: a picture (a
  double-click opens it large), a PDF in the browser's own viewer, audio and video with their
  controls, a text file as its text, and anything else as its name and size with Download.

    <AttachmentViewer file={blob} name="Invoice.html" />

  How it shows is decided by what its bytes are (`showFile`, @parasolui/uploads/show), never by
  its name or the type it came with: an HTML page shows as its source, an SVG is cleaned first,
  and a program or an office file is a download only. Open in New Tab is there only for what the
  browser draws without running (`opensInTab`), and opens a blob typed for that, so a page in an
  attachment never runs with the app's access. Download saves the file's own bytes, typed so the
  browser saves them rather than opening them.
-->
<script lang="ts">
	import type { HTMLAttributes } from 'svelte/elements'
	import { showFile, opensInTab, textPreview, TEXT_PREVIEW_BYTES, type ShowAs } from '@parasolui/uploads/show'
	import { formatBytes, extensionOf } from '@parasolui/uploads/kinds'
	import ParasolIcon from '../../icon.svelte'
	import { Button } from '../button/index'
	import { lightbox } from '../../lightbox/attach'
	import { scrollStop } from '../../desktop/scrollStop'
	import { cn } from '../../utils.js'

	let {
		file,
		name,
		previewBytes = TEXT_PREVIEW_BYTES,
		class: className,
		...rest
	}: {
		/** The file's bytes, as they came (a Blob or File). Null shows nothing. */
		file: Blob | null | undefined
		/** The file's name: shown, and the name Download saves it under. Never decides how it shows. */
		name: string
		/** The most of a text file shown before "Download it to see the rest". Default 256 KB. */
		previewBytes?: number
		/** Classes for the viewer's box. */
		class?: string
	} & Omit<HTMLAttributes<HTMLDivElement>, 'class' | 'children'> = $props()

	/** How it shows, from its bytes, and the object URL of the blob typed for that. */
	let as = $state<ShowAs | null>(null)
	let src = $state<string | null>(null)
	let text = $state<{ text: string; more: boolean } | null>(null)
	let failed = $state(false)

	$effect(() => {
		const raw = file
		const max = previewBytes
		const label = name
		as = null
		src = null
		text = null
		failed = false
		if (!raw) return
		let live = true
		let made: string | null = null
		showFile(raw, label).then(
			async (shown) => {
				const preview = shown.as === 'text' ? await textPreview(shown.blob, max) : null
				if (!live) return
				// link-ok: an object URL of showFile's blob, typed so the browser draws it and runs nothing.
				made = URL.createObjectURL(shown.blob)
				text = preview
				as = shown.as
				src = made
			},
			() => live && (failed = true),
		)
		return () => {
			live = false
			if (made) URL.revokeObjectURL(made)
		}
	})

	/** "HTML file · 2 KB": what it is by its name, and its size. */
	const facts = $derived(file ? `${extensionOf(name) ? `${extensionOf(name).toUpperCase()} file` : 'File'} · ${formatBytes(file.size)}` : '')

	/** Saves the file's own bytes under its name, typed so the browser saves rather than opens them. */
	function download() {
		if (!file) return
		const url = URL.createObjectURL(new Blob([file], { type: 'application/octet-stream' }))
		const a = document.createElement('a')
		// link-ok: an object URL this function just made from the file's bytes, typed as a download.
		a.href = url
		a.download = name || 'file'
		a.click()
		setTimeout(() => URL.revokeObjectURL(url), 1000)
	}

	/**
	 * Opens the file in a tab of its own: only what the browser draws without running gets here
	 * (`opensInTab`), its blob typed for that by showFile. A click handler, not a link: Button keeps
	 * only web addresses in `href`.
	 */
	function openInTab() {
		// link-ok: an object URL of showFile's blob, typed so it runs nothing even in a tab of its own.
		if (src && as && opensInTab(as)) window.open(src, '_blank', 'noopener')
	}
</script>

<div class={cn('parasol-attachment', className)} data-show={as ?? undefined} {...rest}>
	{#if failed}
		<div class="parasol-attachment-file">
			<ParasolIcon name="lucide:file-x" class="size-12 text-muted-foreground" />
			<span class="parasol-attachment-name">Couldn’t open {name}</span>
		</div>
	{:else if !src || !as}
		<!-- Reading the file. -->
	{:else if as === 'image' || as === 'svg'}
		<div class="parasol-attachment-picture" {@attach lightbox()}>
			<img {src} alt={name} />
		</div>
		{@render actions()}
	{:else if as === 'pdf'}
		<iframe class="parasol-attachment-frame" {src} title={name}></iframe>
		{@render actions()}
	{:else if as === 'video'}
		<!-- svelte-ignore a11y_media_has_caption -->
		<video class="parasol-attachment-video" {src} controls aria-label={name}></video>
		{@render actions()}
	{:else if as === 'audio'}
		<div class="parasol-attachment-file">
			<ParasolIcon name="lucide:audio-lines" class="size-12 text-muted-foreground" />
			<span class="parasol-attachment-name">{name}</span>
			<audio {src} controls aria-label={name}></audio>
		</div>
		{@render actions()}
	{:else if as === 'text' && text}
		<pre class="parasol-attachment-text parasol-focus-inset" {@attach scrollStop()}>{text.text}</pre>
		{#if text.more}<p class="parasol-attachment-meta">Showing the start of the file. Download it to see the rest.</p>{/if}
		{@render actions()}
	{:else}
		<div class="parasol-attachment-file">
			<ParasolIcon name="lucide:file" class="size-12 text-muted-foreground" />
			<span class="parasol-attachment-name">{name}</span>
			<span class="parasol-attachment-meta">{facts}</span>
		</div>
		{@render actions()}
	{/if}
</div>

{#snippet actions()}
	<div class="parasol-attachment-actions">
		<Button size="sm" onclick={download}><ParasolIcon name="lucide:download" class="size-4" />Download</Button>
		{#if as && opensInTab(as)}
			<Button size="sm" variant="outline" onclick={openInTab}><ParasolIcon name="lucide:external-link" class="size-4" />Open in New Tab</Button>
		{/if}
	</div>
{/snippet}

<style>
	.parasol-attachment {
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: var(--parasol-space-3);
		box-sizing: border-box;
		min-width: 0;
		min-height: 0;
		height: 100%;
	}
	.parasol-attachment[data-show='text'],
	.parasol-attachment[data-show='pdf'] {
		align-items: stretch;
	}
	.parasol-attachment-picture {
		display: flex;
		align-items: center;
		justify-content: center;
		flex: 1 1 auto;
		min-height: 0;
		width: 100%;
	}
	.parasol-attachment-picture img {
		max-width: 100%;
		max-height: 100%;
		object-fit: contain;
	}
	.parasol-attachment-frame {
		flex: 1 1 auto;
		min-height: 0;
		width: 100%;
		border: 0;
		border-radius: var(--parasol-radius-md);
	}
	.parasol-attachment-video {
		max-width: 100%;
		max-height: 100%;
		min-height: 0;
	}
	.parasol-attachment-text {
		flex: 1 1 auto;
		min-height: 0;
		margin: 0;
		overflow: auto;
		white-space: pre-wrap;
		overflow-wrap: anywhere;
		font-family: var(--parasol-font-mono);
		font-size: var(--parasol-type-caption);
		line-height: var(--parasol-leading-caption);
		color: var(--foreground);
	}
	.parasol-attachment-file {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: var(--parasol-space-2);
		text-align: center;
	}
	.parasol-attachment-name {
		font-size: var(--parasol-type-title);
		line-height: var(--parasol-leading-title);
		font-weight: var(--parasol-font-weight-semibold);
		color: var(--foreground-strong);
		overflow-wrap: anywhere;
	}
	.parasol-attachment-meta {
		margin: 0;
		font-size: var(--parasol-type-caption);
		line-height: var(--parasol-leading-caption);
		color: var(--muted-foreground);
	}
	.parasol-attachment-actions {
		display: flex;
		flex-wrap: wrap;
		justify-content: center;
		gap: var(--parasol-space-2);
	}
</style>
