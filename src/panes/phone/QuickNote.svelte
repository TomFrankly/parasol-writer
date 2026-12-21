<!--
  A phone's quick note: a sheet that slides up with the keyboard open and the caret in the text.
  Its title is a field at the top that shows the name the note gets when none is typed ("New Note,
  Dec 21"); the chip under it says the folder it goes to. Done, or a swipe down, saves it there. A
  note with no title and no text isn't kept. A photo or a scan opens the same sheet with the
  picture already in it.
-->
<script lang="ts">
	import { tick, untrack } from 'svelte'
	import * as Drawer from '@parasolui/ui/drawer'
	import { Button } from '@parasolui/ui/button'
	import { ParasolIcon } from '@parasolui/ui/icon'
	import type { PageEditorHandle } from '@parasolui/editor'
	import { blockTree } from '../../lib/blocks/block-tree.svelte'
	import { pageAudio } from '../../lib/blocks/page-editing'
	import { addNote, phoneHome } from '../../lib/phone/capture.svelte'
	import { captureTitle, type CaptureKind } from '../../lib/phone/home'
	import { toaster } from '../../toaster'

	export type QuickAsk = {
		kind: CaptureKind
		/** The folder it goes to when not the capture folder (New Note from a folder's list). */
		folder?: string | null
		/** A tag it starts with (New Note from a tag's list). */
		tag?: string | null
		/** Pictures to put in it first (a photo, a scan's pages). */
		files?: File[]
	}

	let { ask = $bindable(null), onsaved }: { ask?: QuickAsk | null; /** It was kept: its key, and its folder's name. */ onsaved: (key: string, folder: string) => void } = $props()
	/** The folders, listed under the chip. They are rows in this sheet: a second sheet would sit behind this one's modal layer and take no taps. */
	let picking = $state(false)
	const folders = $derived(picking ? blockTree.folders().map((f) => ({ id: f.id, label: blockTree.folderPath(f.id) })) : [])

	const editorLoad = import('@parasolui/editor/page-editor')
	let title = $state('')
	let body: unknown = null
	let handle: PageEditorHandle | null = null
	let field = $state<HTMLInputElement | null>(null)
	let saving = false
	const at = new Date()
	const placeholder = $derived(captureTitle(ask?.kind ?? 'note', at))
	const fixed = $derived(ask?.folder && blockTree.get(ask.folder)?.folder ? ask.folder : null)
	const folder = $derived(fixed ? blockTree.get(fixed)?.title || 'Untitled' : phoneHome.folderName)

	// Each time it opens: a fresh note.
	$effect(() => {
		if (!ask) return
		untrack(() => {
			title = ''
			body = null
			handle = null
			saving = false
		})
	})

	/** The editor is in: the caret goes to its text, after the pictures it starts with. */
	function ready(h: PageEditorHandle) {
		handle = h
		const files = ask?.files ?? []
		if (files.length) {
			// As a paste of the files: the editor keeps and places them as it does any picture.
			const data = new DataTransfer()
			for (const f of files) data.items.add(f)
			h.view.dom.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))
		}
		h.view.focus()
	}

	async function close(keep: boolean) {
		const asked = ask
		if (!asked || saving) return
		saving = true
		handle?.flush()
		await tick()
		ask = null
		picking = false
		const named = title.trim()
		if (!keep || (!named && !body)) return
		const key = await addNote({ title: named || captureTitle(asked.kind, at), body: body ? JSON.parse(JSON.stringify(body)) : undefined, folder: fixed, tag: asked.tag })
		if (key) onsaved(key, folder)
		else toaster.error('That note couldn’t be saved.')
	}
</script>

<Drawer.Root bind:open={() => !!ask, (v) => !v && void close(true)}>
	<Drawer.Content expanded expandable={false} showCloseButton={false} class="pw-quick" data-testid="quick-note">
		<Drawer.Header class="pw-quick-head">
			<Drawer.Title class="sr-only">New Note</Drawer.Title>
			<Drawer.Description class="sr-only">Saved to {folder} when you tap Done.</Drawer.Description>
			<span class="pw-quick-name parasol-focus-within"><input
				bind:this={field}
				bind:value={title}
				class="pw-quick-title text-ellipsis"
				{placeholder}
				aria-label="Title"
				enterkeyhint="next"
				autocapitalize="sentences"
				onkeydown={(e) => {
					if (e.key !== 'Enter') return
					e.preventDefault()
					handle?.view.focus()
				}}
				data-testid="quick-title"
			/></span>
			<Button variant="ghost" size="sm" class="pw-quick-done" onclick={() => void close(true)} data-testid="quick-done">Done</Button>
		</Drawer.Header>
		<div class="pw-quick-to">
			<Button variant="ghost" size="sm" class="text-muted-foreground" disabled={!!fixed} aria-expanded={picking} onclick={() => (picking = !picking)} data-testid="quick-folder">
				<ParasolIcon name={folder.toLowerCase() === 'inbox' ? 'lucide:inbox' : 'lucide:folder'} class="size-4" />
				<span>To <b>{folder}</b></span>
				{#if !fixed}<ParasolIcon name="lucide:chevron-down" class="size-3.5" />{/if}
			</Button>
		</div>
		{#if picking}
			<div class="pw-quick-folders" data-testid="quick-folders">
				{#each folders as f (f.id)}
					<!-- button-ok: a row is the whole tap target, with its check at the end -->
					<button type="button" class="pw-quick-folder parasol-focus-inset" aria-pressed={f.id === phoneHome.folder} onclick={() => ((phoneHome.folder = f.id), (picking = false), handle?.view.focus())} data-testid="capture-folder-row">
						<ParasolIcon name="lucide:folder" class="size-4.5 text-muted-foreground" />
						<span>{f.label}</span>
						{#if f.id === phoneHome.folder}<ParasolIcon name="lucide:check" class="size-4.5 text-primary" />{/if}
					</button>
				{/each}
			</div>
		{/if}
		<Drawer.Body class="pw-quick-body">
			{#if ask}
				{#await editorLoad then { default: PageEditor }}
					<PageEditor initialDoc={null} placeholder="Start writing" label="Note" onchange={(doc) => (body = doc)} onready={ready} extensions={pageAudio} footnotes toggleHeadings />
				{/await}
			{/if}
		</Drawer.Body>
	</Drawer.Content>
</Drawer.Root>

<style>
	.pw-quick-folders {
		max-height: 40%;
		overflow-y: auto;
		padding: 0 var(--parasol-space-3) var(--parasol-space-2);
		border-bottom: 1px solid var(--border);
	}
	.pw-quick-folder {
		display: flex;
		align-items: center;
		gap: var(--parasol-space-3);
		width: 100%;
		min-height: var(--parasol-space-12);
		padding: 0 var(--parasol-space-2);
		border-radius: var(--parasol-radius-8);
		color: var(--foreground-strong);
		font-size: var(--parasol-type-body);
		text-align: left;
	}
	.pw-quick-folder > span {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	:global(.pw-quick .pw-quick-head[data-slot]) {
		display: flex;
		flex-direction: row;
		align-items: center;
		gap: var(--parasol-space-2);
		/* Done stands where the sheet's close button would (it has none). */
		padding-inline-end: var(--parasol-space-2);
	}
	.pw-quick-name {
		display: flex;
		flex: 1;
		min-width: 0;
		border-radius: var(--parasol-radius-4);
	}
	.pw-quick-title {
		flex: 1;
		min-width: 0;
		border: 0;
		text-overflow: ellipsis;
		background: transparent;
		color: var(--foreground-strong);
		font: inherit;
		font-size: var(--parasol-type-title);
		font-weight: var(--parasol-font-weight-semibold);
	}
	.pw-quick-title::placeholder {
		color: var(--subtle-foreground);
	}
	:global(.pw-quick .pw-quick-done) {
		flex: none;
		color: var(--primary-text, var(--primary));
		font-weight: var(--parasol-font-weight-semibold);
	}
	.pw-quick-to {
		padding: 0 var(--parasol-space-2);
	}
	.pw-quick-to b {
		color: var(--foreground-strong);
		font-weight: var(--parasol-font-weight-semibold);
	}
	:global(.pw-quick .pw-quick-body) {
		flex: 1;
		min-height: 0;
		overflow-y: auto;
		padding-top: var(--parasol-space-1);
	}
</style>
