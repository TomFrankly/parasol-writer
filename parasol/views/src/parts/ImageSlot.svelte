<!--
  A picture property that can be changed in place: drop a picture on it, paste one while it has focus,
  or pick a file. A picture keeps the slot's whole width: its actions (Open large, Replace, Remove)
  are the kit's ActionBar in its corner on hover, folded into one ⋯ menu on a small picture. A click
  selects the slot (a paste lands there); a double-click on the picture, or ↵ / Space on the focused
  slot, opens it large (rule 96). The source stores the file
  (`Source.putImage`), so this part never knows where pictures live.
-->
<script lang="ts">
	import { ParasolIcon } from '@parasolui/ui/icon'
	import { Button } from '@parasolui/ui/button'
	import { lightbox, openLightbox } from '@parasolui/ui/lightbox'
	import { shellTooltip } from '@parasolui/ui/desktop'
	import { ActionBar, type BarAction } from '@parasolui/ui/action-bar'
	import { announce } from '@parasolui/ui/a11y'
	import { acceptOf, dragHasFiles, pasteHasFiles, rejectionMessage, takeFile, type FileSource, type MetadataLevel, type UploadRule } from '@parasolui/uploads'

	let { value, label, metadata, onput, testid }: { value: string | null; label: string; metadata?: MetadataLevel; onput: (file: Blob | null) => void | Promise<void>; testid?: string } = $props()

	let input = $state<HTMLInputElement>()
	let over = $state(false)
	let busy = $state(false)

	/** Pictures only, checked and cleaned by @parasolui/uploads; a turned-away file is announced. */
	const PICTURE: UploadRule = { kinds: ['image', 'svg'], maxFiles: 1 }
	async function take(source: FileSource) {
		const { file, rejected } = await takeFile(source, { ...PICTURE, metadata })
		const message = rejectionMessage(rejected)
		if (message) announce(message, { assertive: true })
		if (file) await put(file)
	}

	async function put(file: Blob | null) {
		busy = true
		try {
			await onput(file)
		} finally {
			busy = false
		}
	}
	function drop(e: DragEvent) {
		over = false
		if (!dragHasFiles(e)) return
		e.preventDefault()
		void take(e)
	}
	function paste(e: ClipboardEvent) {
		if (!pasteHasFiles(e)) return
		e.preventDefault()
		void take(e)
	}
	/** ↵ or Space on the focused slot opens its picture, as a double-click on it does. */
	function key(e: KeyboardEvent) {
		if (e.target !== e.currentTarget || (e.key !== 'Enter' && e.key !== ' ') || e.metaKey || e.ctrlKey || e.altKey) return
		const img = (e.currentTarget as HTMLElement).querySelector<HTMLImageElement>('img.dv-slot-pic')
		if (img) (e.preventDefault(), openLightbox(img))
	}
	let pic = $state<HTMLImageElement>()
	const actions: BarAction[] = [
		{ id: 'open', label: 'Open large', icon: 'lucide:expand', keys: ['Enter'], run: () => pic && openLightbox(pic) },
		{ id: 'pick', label: 'Replace the picture', icon: 'lucide:upload', enabled: () => !busy, run: () => input?.click() },
		{ id: 'remove', label: 'Remove the picture', icon: 'lucide:trash-2', enabled: () => !busy, run: () => put(null) },
	]
	function picked(e: Event) {
		void take(e)
	}
</script>

<!-- The slot takes focus so a paste lands on it; its buttons do the rest from the keyboard. -->
<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions (↵ or Space on the slot opens its picture large) -->
<div
	class="dv-slot parasol-focus"
	class:over
	class:busy
	role="group"
	aria-label="{label}: drop, paste or upload an image"
	tabindex="0"
	ondragover={(e) => {
		if (dragHasFiles(e)) (e.preventDefault(), (over = true))
	}}
	ondragleave={() => (over = false)}
	ondrop={drop}
	onpaste={paste}
	onkeydown={key}
	data-testid={testid}
>
	{#if value}
		<span class="dv-slot-frame">
			<img bind:this={pic} class="dv-slot-pic" src={value} alt="" draggable="false" {@attach lightbox()} />
			<ActionBar label={label} {actions} data-testid={testid ? `${testid}-bar` : 'action-bar'} />
		</span>
	{:else}
		<span class="dv-slot-hint">Drop, paste or upload an image</span>
		<Button variant="ghost" size="icon-xs" class="ml-auto text-muted-foreground" aria-label="Upload image for {label}" disabled={busy} onclick={() => input?.click()} data-testid={testid && `${testid}-pick`} {@attach shellTooltip({ text: 'Upload image' })}><ParasolIcon name="lucide:upload" /></Button>
	{/if}
	<input bind:this={input} type="file" accept={acceptOf(PICTURE.kinds)} hidden onchange={picked} />
</div>

<style>
	.dv-slot {
		flex: 1;
		min-width: 0;
		display: flex;
		align-items: center;
		gap: var(--parasol-space-2);
		padding: var(--parasol-space-1) var(--parasol-space-2);
		border: 1px solid transparent;
		border-radius: var(--parasol-radius-4);
	}
	.dv-slot.over {
		border-color: var(--border);
	}
	@media (hover: hover) {
		.dv-slot:hover {
			border-color: var(--border);
		}
	}
	.dv-slot.over {
		background: var(--accent);
	}
	.dv-slot.busy {
		opacity: 0.6;
	}
	/* The picture and its hover bar: the frame is as wide as the picture, so the bar sits on it. */
	.dv-slot-frame {
		position: relative;
		display: inline-flex;
		max-width: 100%;
		min-width: var(--parasol-space-10);
		min-height: var(--parasol-space-10);
	}
	.dv-slot-pic {
		max-width: 100%;
		max-height: calc(var(--parasol-space-12) * 3);
		object-fit: contain;
		border-radius: var(--parasol-radius-4);
	}
	.dv-slot-hint {
		color: var(--muted-foreground);
	}
</style>
