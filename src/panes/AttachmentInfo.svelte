<!--
  The open attachment's facts in the side pane, as Finder's Get Info: name, kind, size, a picture's
  dimensions or a recording's duration, when it last changed, its folder, and the notes that link to it
  (Backlinks, drawn as a relation's chips).
-->
<script lang="ts">
	import { DetailFields, type DetailField } from '@parasolui/ui/desktop'
	import { RefChip } from '@parasolui/ui/value'
	import { duration, fileSize, kindLabel, type Attachments } from '../lib/workspace/attachments.svelte'
	import type { Note, Workspace } from '../lib/workspace/workspace.svelte'

	let { files, ws }: { files: Attachments; ws: Workspace } = $props()

	const file = $derived(files.current)
	const facts = $derived(file ? (files.facts[file.id] ?? null) : null)
	const when = (at: number) => new Date(at).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' })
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
					// The notes that link here, as a relation's chips (a click opens one).
					{ key: 'backlinks', label: 'Backlinks', icon: 'lucide:arrow-up-right', live: !!links?.length, copy: '', value: links === null ? 'Looking…' : links.length ? '' : 'None', empty: links?.length === 0 },
				]
			: [],
	)

	function openNote(n: Note) {
		ws.pickFolder(n.folder)
		ws.note = n.id
	}
</script>

{#if file}
	<div class="pw-att-info" data-testid="attachment-info">
		<DetailFields {fields}>
			{#snippet value(f)}
				{#if f.key === 'backlinks' && links?.length}
					<span class="pw-att-links" data-testid="attachment-backlinks">
						{#each links as n (n.id)}
							<RefChip label={n.title || 'Untitled'} icon="lucide:file-text" onopen={() => openNote(n)} data-testid="attachment-backlink" />
						{/each}
					</span>
				{:else}{f.value}{/if}
			{/snippet}
		</DetailFields>
	</div>
{/if}

<style>
	.pw-att-info {
		display: flex;
		flex-direction: column;
		gap: var(--parasol-space-3);
		min-height: 0;
		/* As the note's Info tab pads its list. */
		padding: var(--parasol-space-3);
	}
	.pw-att-links {
		display: flex;
		flex-wrap: wrap;
		gap: var(--parasol-space-1);
		min-width: 0;
	}
</style>
