<!--
  An attachment in the notes list: a thumbnail (a picture's own, a video's first frame) or its
  kind's icon, then its name, kind and size, with its date where a note's goes.
-->
<script lang="ts">
	import { ListRow } from '@parasolui/ui/desktop'
	import { Media } from '@parasolui/ui/media'
	import { ParasolIcon } from '@parasolui/ui/icon'
	import { KIND_ICON, fileSize, kindLabel, type Attachment, type Attachments } from '../lib/workspace/attachments.svelte'
	import type { ListLook } from '../lib/workspace/list-look.svelte'
	import { shortDate } from '../lib/dates'

	let { files, file, look }: { files: Attachments; file: Attachment; look: ListLook } = $props()

	// Pictures and videos show themselves; the bytes are read once the row is drawn.
	let src = $state<string | null>(null)
	$effect(() => {
		const f = file
		src = null
		if (f.kind !== 'image' && f.kind !== 'video') return
		let live = true
		void files.url(f).then(
			(u) => live && (src = u),
			() => {},
		)
		return () => (live = false)
	})
</script>

<div class="pw-file-row flex h-full w-full min-w-0 flex-1" data-file-id={file.id} data-kind={file.kind} data-testid="attachment">
	<ListRow title={file.name} meta={file.modified ? shortDate(file.modified) : ''} metaAbove={look.dateAbove} titleLines={look.wrapTitles ? 2 : 1}>
		{#snippet leading()}
			{#if file.kind === 'image'}
				<Media {src} alt="" size="var(--parasol-space-12)" fit="cover" bleed radius="sm" fallback="lucide:image" />
			{:else if file.kind === 'video' && src}
				<span class="pw-file-thumb"><video src="{src}#t=0.1" muted preload="metadata" playsinline tabindex={-1} aria-hidden="true"></video></span>
			{:else}
				<span class="pw-file-thumb pw-file-icon" data-testid="attachment-icon"><ParasolIcon name={KIND_ICON[file.kind]} class="size-5" /></span>
			{/if}
		{/snippet}
		{#snippet sub()}
			<span class="pw-file-sub">{kindLabel(file)} · {fileSize(file.size)}</span>
		{/snippet}
	</ListRow>
</div>

<style>
	/* A row reads top down, as a note's card does. */
	.pw-file-row {
		align-items: flex-start;
		padding-block-start: var(--parasol-space-2);
	}
	.pw-file-row :global(.parasol-list-item) {
		align-items: flex-start;
	}
	.pw-file-thumb {
		display: flex;
		flex: none;
		align-items: center;
		justify-content: center;
		width: var(--parasol-space-12);
		aspect-ratio: 1;
		overflow: hidden;
		border-radius: var(--parasol-radius-4);
		background: var(--muted);
	}
	.pw-file-thumb video {
		width: 100%;
		height: 100%;
		object-fit: cover;
		pointer-events: none;
	}
	.pw-file-icon {
		color: var(--muted-foreground);
	}
	.pw-file-sub {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		font-size: var(--parasol-type-caption);
		color: var(--muted-foreground);
	}
</style>
