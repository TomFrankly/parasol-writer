<!--
  The note a phone's visit starts on, drawn from the copy kept of it (lib/first-screen.ts) before
  the workspace's database has opened: the kit's own row page and editor, on a source of one row
  that lives only here, so the page is laid out exactly as the note's own will be. Nothing in it
  takes a tap, a key or the caret (it scrolls), and its source is saved nowhere. App.svelte shows it
  over the note's place and takes it away once the database's page of the same note is drawn under
  it, scrolled to wherever this one was.
-->
<script lang="ts">
	import { onMount, type Snippet } from 'svelte'
	import { MemorySource, ViewHost, pageEditor, rowPages, type PageEditorOptions, type PageWriting } from '@parasolui/views'
	import { makeView, type Field, type Value } from '@parasolui/views/core'
	import { Button } from '@parasolui/ui/button'
	import { ParasolIcon } from '@parasolui/ui/icon'
	import { Breadcrumbs } from '@parasolui/ui/desktop'
	import { pageDesk, pageText, writingModes, writingSetting } from '@parasolui/ui/writing'
	import type { FirstNote } from '../../lib/first-screen'
	import { audioEmbeds, audioViews } from '../../lib/editor/audio-embeds.svelte'
	import { holdPictureRoom, noteScroller, whenNoteDrawn } from '../../lib/launch'
	import { toaster } from '../../toaster'

	let { note, lead }: { note: FirstNote; lead?: Snippet } = $props()

	/** One clear pixel. */
	const EMPTY_PICTURE = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw=='

	// The page's code, if it isn't on its way already.
	rowPages.preload()
	pageEditor.preload()

	// svelte-ignore state_referenced_locally (the copy is read once: it doesn't change)
	const fields = note.fields as unknown as Field[]
	// svelte-ignore state_referenced_locally
	const source = new MemorySource(fields, [{ id: note.row, values: note.values as Record<string, Value> }])
	// svelte-ignore state_referenced_locally
	if (note.body) source.setBody(note.row, note.body)
	const view = makeView(fields, { name: 'Notes', kind: 'list' })
	// svelte-ignore state_referenced_locally
	const title = String(note.values[fields.find((f) => f.primary)?.id ?? ''] ?? '') || 'Untitled'

	// The editor as the note's own page sets it up, as far as how it looks goes. A recording's
	// player waits for the database, which has its file.
	const editor: PageEditorOptions = { footnotes: true, toggleHeadings: true, extensions: [audioEmbeds, audioViews({ blob: () => new Promise<Blob>(() => {}) })] }
	// svelte-ignore state_referenced_locally
	const key = note.key
	const writing: PageWriting = {
		editor: () => editor,
		paper: () => writingModes.on(key, 'paper'),
		focus: () => writingModes.focus,
		details: () => writingSetting.focus.details,
		hemingway: () => (writingModes.on(key, 'hemingway') ? writingSetting.hemingway : null),
		text: () => pageText.text(key),
		desk: () => pageDesk.desk(key),
	}

	let page = $state<HTMLElement | null>(null)
	// Once its text is in: where the note was scrolled to, and nothing in the page can be focused
	// (its styles already keep taps off it). What scrolls stays live.
	onMount(() =>
		whenNoteDrawn('[data-pw-start-note]', () => {
			for (const el of page?.querySelectorAll<HTMLElement>('.ProseMirror, .dv-page-add, .dv-icon, .dv-title, .dv-hero') ?? []) el.inert = true
			// A picture kept in the note's text isn't in the copy: its room is, so the text is where it was.
			holdPictureRoom('[data-pw-start-note]', note.pictures)
			// An empty picture in place of each, so none is drawn as a missing one (its name, at some size of its own).
			for (const img of page?.querySelectorAll<HTMLImageElement>('.ProseMirror .ref-picture img') ?? []) {
				img.removeAttribute('loading')
				img.src = EMPTY_PICTURE
			}
			const box = noteScroller('[data-pw-start-note]')
			if (box && note.top > 0) box.scrollTop = note.top
			// Where it was put, so the handover can tell a copy that was scrolled since from one that wasn't.
			if (box) box.dataset.pwTop = String(box.scrollTop)
		}),
	)
</script>

{#snippet bar()}
	<!-- The bar of the note's own page, as it will be: its buttons do nothing until that page is here. -->
	<div class="contents" inert>
		{@render lead?.()}
		<Breadcrumbs items={[{ id: note.key, label: title, icon: 'lucide:file-text' }]} onnavigate={() => {}} />
		<span class="flex-1"></span>
		<Button variant="ghost" size="icon-sm" class="pw-bookmark" aria-label="Bookmark"><ParasolIcon name={note.bookmarked ? 'lucide:bookmark-check' : 'lucide:bookmark'} class="size-4" /></Button>
		<Button variant="ghost" size="icon-sm" aria-label="Focus Mode"><ParasolIcon name="lucide:focus" class="size-4" /></Button>
		<Button variant="ghost" size="icon-sm" class="text-muted-foreground" aria-label="Page menu"><ParasolIcon name="lucide:ellipsis" /></Button>
		<Button variant="ghost" size="icon-sm" class="text-muted-foreground" aria-label="Show Side Pane"><ParasolIcon name="lucide:panel-right" /></Button>
	</div>
{/snippet}

<section bind:this={page} class="pw-start flex min-h-0 min-w-0 flex-1 flex-col" aria-label="{title} page" aria-busy="true" data-pw-start-note data-testid="start-note">
	<ViewHost
		{source}
		{view}
		bind:opened={() => note.row, () => {}}
		opensAs={() => 'page'}
		stackBelow={100000}
		history="none"
		paneId=""
		strayKeys={false}
		viewSettings={false}
		{writing}
		pageParts={{ bar, propertiesHere: () => false }}
		{toaster}
	/>
</section>

<style>
	/* The page scrolls and nothing else: no tap reaches its text, title, icon or cover. */
	.pw-start :global(.dv-scroll > *) {
		pointer-events: none;
		user-select: none;
		-webkit-user-select: none;
	}
	/* A picture kept in the note's text isn't in the copy: its room is, tinted. The room's shape is
	   the kept size's alone (the kit's rule lets a loaded picture's own shape win, and what is
	   loaded here is one clear pixel). A picture whose size isn't known takes no room, as on the
	   note's own page before it has loaded. */
	.pw-start :global(.ProseMirror .ref-picture[data-reserved] .ref-image) {
		aspect-ratio: var(--ref-picture-w) / var(--ref-picture-h);
		background: color-mix(in oklab, var(--foreground) 6%, transparent);
	}
	.pw-start :global(.ProseMirror .ref-picture:not([data-reserved]) .ref-image) {
		display: none;
	}
</style>
