<!--
  The open attachment's facts in the side pane, as Finder's Get Info: name, kind, size, a picture's
  dimensions or a recording's duration, when it last changed, its folder, and the notes that link to it.
-->
<script lang="ts">
	import { DetailFields, type DetailField } from '@parasolui/ui/desktop'
	import { Button } from '@parasolui/ui/button'
	import { ParasolIcon } from '@parasolui/ui/icon'
	import { duration, fileSize, kindLabel, type Attachments } from '../lib/workspace/attachments.svelte'
	import type { Note, Workspace } from '../lib/workspace/workspace.svelte'

	let { files, ws }: { files: Attachments; ws: Workspace } = $props()

	const file = $derived(files.current)
	const facts = $derived(file && files.facts?.id === file.id ? files.facts : null)
	const when = (at: number) => new Date(at).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' })
	const fields = $derived<DetailField[]>(
		file
			? [
					{ key: 'name', label: 'Name', icon: 'lucide:file', value: file.name },
					{ key: 'kind', label: 'Kind', icon: 'lucide:shapes', value: kindLabel(file), copy: '' },
					{ key: 'size', label: 'Size', icon: 'lucide:hard-drive', value: file.size < 1000 ? fileSize(file.size) : `${fileSize(file.size)} (${file.size.toLocaleString('en-US')} bytes)`, copy: '' },
					...(facts?.width && facts.height ? [{ key: 'dimensions', label: 'Dimensions', icon: 'lucide:ruler', value: `${facts.width} × ${facts.height}`, copy: '' } as DetailField] : []),
					...(facts?.duration && Number.isFinite(facts.duration) ? [{ key: 'duration', label: 'Duration', icon: 'lucide:timer', value: duration(facts.duration), copy: '' } as DetailField] : []),
					...(file.modified ? [{ key: 'modified', label: 'Modified', icon: 'lucide:clock', value: when(file.modified), copy: '' } as DetailField] : []),
					{ key: 'folder', label: 'Folder', icon: 'lucide:folder', value: files.placeOf(file) },
				]
			: [],
	)

	// The notes that link to it, read when it opens.
	let links = $state<Note[] | null>(null)
	$effect(() => {
		const f = file
		links = null
		if (!f) return
		let live = true
		void files.linkedFrom(f).then((n) => live && (links = n))
		return () => (live = false)
	})
	function openNote(n: Note) {
		ws.pickFolder(n.folder)
		ws.note = n.id
	}
</script>

{#if file}
	<div class="pw-att-info" data-testid="attachment-info">
		<DetailFields {fields} />
		<section class="pw-att-links" aria-label="Backlinks">
			<h3 class="pw-att-links-head">Backlinks</h3>
			{#if links === null}
				<span class="pw-att-links-none">Looking…</span>
			{:else if links.length === 0}
				<span class="pw-att-links-none">No notes link to this file.</span>
			{:else}
				{#each links as n (n.id)}
					<Button variant="ghost" size="sm" class="pw-att-link" onclick={() => openNote(n)} data-testid="attachment-backlink">
						<ParasolIcon name="lucide:file-text" class="size-4" />{n.title || 'Untitled'}
					</Button>
				{/each}
			{/if}
		</section>
	</div>
{/if}

<style>
	.pw-att-info {
		display: flex;
		flex-direction: column;
		gap: var(--parasol-space-3);
		min-height: 0;
		overflow-y: auto;
		padding: var(--parasol-inset);
	}
	/* workaround: DetailFields always starts a new section (a section gap above it); here it's the pane's first part. */
	.pw-att-info > :global(.parasol-fields) {
		margin-top: 0;
	}
	.pw-att-links {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: var(--parasol-space-1);
	}
	.pw-att-links-head {
		font-size: var(--parasol-type-caption);
		line-height: var(--parasol-leading-caption);
		font-weight: var(--parasol-font-weight-semibold);
		color: var(--muted-foreground);
	}
	.pw-att-links-none {
		font-size: var(--parasol-type-caption);
		color: var(--muted-foreground);
	}
	.pw-att-links :global(.pw-att-link) {
		justify-content: flex-start;
		max-width: 100%;
	}
</style>
