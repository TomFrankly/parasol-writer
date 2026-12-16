<!--
  An open attachment, in the note's place under the same bar: a picture in the lightbox's viewer
  (wheel or pinch to zoom, drag to pan, its bar to zoom, fit, copy and download), a PDF in the browser's own viewer (the last few kept open, hidden, so going back to one shows it where it was at once), audio and video with their controls,
  and anything else as its icon and name with Download and Open in New Tab.
-->
<script lang="ts">
	import { untrack, type Snippet } from 'svelte'
	import { PageShell } from '@parasolui/views'
	import { Button } from '@parasolui/ui/button'
	import { ParasolIcon } from '@parasolui/ui/icon'
	import { EmptyState } from '@parasolui/ui/desktop'
	import { createMediaLightbox } from '@parasolui/ui/lightbox'
	import { KIND_ICON, fileSize, kindLabel, type Attachment, type Attachments } from '../lib/workspace/attachments.svelte'

	/** `file`: the attachment this tab shows (null while a kept tab's file is read). */
	let { files, file, bar }: { files: Attachments; file: Attachment | null; bar: Snippet } = $props()

	let src = $state<string | null>(null)
	let failed = $state<string | null>(null)
	$effect(() => {
		const f = file
		src = null
		failed = null
		if (!f) return
		let live = true
		files.url(f).then(
			(u) => live && (src = u),
			(e: Error) => live && (failed = e.message),
		)
		return () => (live = false)
	})

	/**
	 * The PDFs shown lately, each in a viewer of its own that stays open while another file shows.
	 * The browser's viewer opens a PDF at page one and then jumps to where it was left; a viewer kept
	 * open just shows again. Never reordered (a moved iframe loads again); the least used goes first.
	 */
	const KEEP_PDFS = 4
	let pdfs = $state<{ id: string; name: string; src: string }[]>([])
	const used = new Map<string, number>()
	$effect(() => {
		const f = file
		const url = src
		if (!f || f.kind !== 'pdf' || !url) return
		used.set(f.id, performance.now())
		untrack(() => {
			const at = pdfs.findIndex((p) => p.id === f.id)
			if (at >= 0) {
				if (pdfs[at].src !== url || pdfs[at].name !== f.name) pdfs[at] = { id: f.id, name: f.name, src: url }
				return
			}
			let next = [...pdfs, { id: f.id, name: f.name, src: url }]
			if (next.length > KEEP_PDFS) {
				const oldest = next.reduce((a, b) => ((used.get(a.id) ?? 0) <= (used.get(b.id) ?? 0) ? a : b))
				used.delete(oldest.id)
				next = next.filter((p) => p !== oldest)
			}
			pdfs = next
		})
	})

	function download() {
		if (!src || !file) return
		const a = document.createElement('a')
		// link-ok: a blob URL the app made from the file's own bytes, never a typed or read address.
		a.href = src
		a.download = file.name
		a.click()
	}
	/** A picture in the lightbox's viewer, filling the page: zoom, pan and its bar (Copy, Download). */
	function viewer(url: string, alt: string) {
		return (box: HTMLElement) => {
			const lb = createMediaLightbox(document, box, { inline: true })
			lb.open({ src: url, alt })
			const img = new Image()
			img.onload = () => facts({ width: img.naturalWidth, height: img.naturalHeight })
			img.src = url
			return () => lb.destroy()
		}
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
				<div class="pw-att-image" {@attach viewer(src, file.name)} data-testid="attachment-image"></div>
			{:else if file.kind === 'pdf'}
				<!-- Its viewer is among the kept ones below. -->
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
			{#each pdfs as p (p.id)}
				{@const on = p.id === file.id && !failed}
				<iframe class="pw-att-frame" class:pw-att-off={!on} src={p.src} title={p.name} inert={!on} aria-hidden={!on || undefined} data-testid={on ? 'attachment-pdf' : undefined}></iframe>
			{/each}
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
	/* A kept viewer while another file shows: drawn at its size, unseen, so it stays where it was. */
	.pw-att-off {
		visibility: hidden;
		pointer-events: none;
	}
	/* The lightbox's viewer fills the page edge to edge (it keeps its own margin round the picture). */
	.pw-att[data-kind='image'] {
		padding: 0;
	}
	.pw-att-image {
		position: relative;
		width: 100%;
		height: 100%;
	}
	.pw-att {
		position: relative;
	}
	.pw-att-frame {
		position: absolute;
		inset: 0;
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
