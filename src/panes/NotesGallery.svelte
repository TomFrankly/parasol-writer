<!--
  The notes as a gallery (View Options › Layout › Gallery): the kit's RecordCard for each note, in a
  grid that fills the pane, as many cards across as its width takes at the Card Size. A card shows
  the note's opening words where a cover goes (Card Preview), then its title, date and tags (or its
  folder, in All Notes, Bookmarks and a tag). The folder's attachments follow as cards of their own,
  a picture's thumbnail or its kind's icon on top.

  It works as the list does: a click picks a note (it opens in the active tab), ← → ↑ ↓ walk the
  cards, ↵ opens, a right-click or the ⋯ opens the note's menu, and a card drags onto a sidebar
  folder, or among the cards to put it in place (NotesPane runs the drag). ⌘-click and a
  middle-click are NotesPane's (they find the card by `data-note-id`).
-->
<script lang="ts">
	import { tick, type Snippet } from 'svelte'
	import { RecordCard } from '@parasolui/ui/record-card'
	import { Button } from '@parasolui/ui/button'
	import { ParasolIcon } from '@parasolui/ui/icon'
	import { shellTooltip } from '@parasolui/ui/desktop'
	import * as ContextMenu from '@parasolui/ui/context-menu'
	import type { ContextMenuOpen } from '@parasolui/ui/context-menu'
	import { CellValue } from '@parasolui/views'
	import { moveSelection } from '@parasolui/ui/desktop'
	import type { Note } from '../lib/workspace/workspace.svelte'
	import type { NoteTags } from '../lib/workspace/note-tags.svelte'
	import { KIND_ICON, fileSize, kindLabel, type Attachment, type Attachments } from '../lib/workspace/attachments.svelte'
	import type { GalleryLook } from '../lib/workspace/list-look.svelte'
	import { shortDate } from '../lib/dates'

	let {
		notes,
		files,
		shownFiles,
		tags,
		look,
		selected,
		excerpts,
		placeOf,
		showPlace,
		autoselect,
		loading,
		onselect,
		onopen,
		onmenu,
		ondragstart,
		ondragend,
		empty,
	}: {
		notes: Note[]
		files: Attachments
		/** The folder's attachments shown after the notes. */
		shownFiles: Attachment[]
		tags: NoteTags
		look: GalleryLook
		/** The open note's (or attachment's) id. */
		selected: string | null
		/** Searching: each match's line, in place of the opening words. */
		excerpts: Map<string, string>
		placeOf: (folder: string) => string
		/** A card shows its folder in place of its tags (All Notes, Bookmarks, a tag). */
		showPlace: boolean
		autoselect: boolean
		loading: boolean
		onselect: (id: string) => void
		/** ↵ on a card. */
		onopen: (id: string) => void
		onmenu: (at: ContextMenuOpen) => void
		ondragstart: (e: DragEvent, n: Note) => void
		ondragend: () => void
		empty: Snippet
	} = $props()

	let grid = $state<HTMLElement | null>(null)
	let box = $state<HTMLElement | null>(null)
	/** How many cards the grid lays across, read from its own columns (for ↑ ↓). */
	let cols = $state(1)
	const keys = $derived([...notes.map((n) => n.id), ...shownFiles.map((f) => f.id)])
	const idOf = (key: string) => `pw-card-${key.replace(/[^\w-]/g, '_')}`
	/** The cards in lines of `cols`, each line a grid row for a screen reader; the CSS grid lays them out (a line is display: contents). */
	const linesOf = <T,>(items: T[]) => Array.from({ length: Math.ceil(items.length / cols) }, (_, i) => items.slice(i * cols, (i + 1) * cols))

	$effect(() => {
		const g = grid
		if (!g) return
		const read = () => (cols = Math.max(1, getComputedStyle(g).gridTemplateColumns.split(' ').filter(Boolean).length))
		read()
		const ro = new ResizeObserver(read)
		ro.observe(g)
		return () => ro.disconnect()
	})
	// With nothing open, the first note opens (as the list's autoSelect).
	$effect(() => {
		if (autoselect && !loading && selected === null && notes[0]) onselect(notes[0].id)
	})
	// The picked card stays in view (picked by the keys, or from elsewhere).
	$effect(() => {
		const id = selected
		if (!id || !box) return
		void tick().then(() => box?.querySelector(`#${CSS.escape(idOf(id))}`)?.scrollIntoView({ block: 'nearest' }))
	})

	// Thumbnails: a picture attachment's own bytes, read once its card is shown.
	let urls = $state<Record<string, string>>({})
	$effect(() => {
		for (const f of shownFiles) {
			if (f.kind !== 'image' || urls[f.id]) continue
			void files.url(f).then(
				(u) => (urls[f.id] = u),
				() => {},
			)
		}
	})

	/** A key on the gallery, or from the search field: ← → ↑ ↓ Home End move, ↵ opens. True when it used it. */
	export function keydown(e: KeyboardEvent): boolean {
		if (e.metaKey || e.ctrlKey || e.altKey || !keys.length) return false
		if (e.key === 'Enter' && selected && keys.includes(selected)) {
			e.preventDefault()
			if (!files.has(selected)) onopen(selected)
			return true
		}
		const at = selected ? keys.indexOf(selected) : -1
		const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -cols, ArrowDown: cols }[e.key]
		const next = step === undefined ? moveSelection(keys, selected, e.key) : keys[at < 0 ? 0 : Math.min(keys.length - 1, Math.max(0, at + step))]
		if (next === undefined) return false
		e.preventDefault()
		if (next !== selected) onselect(next)
		return true
	}
	export function focus() {
		box?.focus({ preventScroll: true })
	}
	function menuFrom(e: MouseEvent, id: string) {
		e.stopPropagation()
		const b = e.currentTarget as HTMLElement
		onmenu({ at: b, value: id, opener: b })
	}
</script>

<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
<div bind:this={box} class="pw-gallery" data-size={look.size} role="grid" aria-label="Notes" tabindex="0" data-focus-park aria-activedescendant={selected && keys.includes(selected) ? idOf(selected) : undefined} onkeydown={keydown} data-testid="notes-gallery">
	{#if !loading && !notes.length && !shownFiles.length}
		<div role="row"><div class="pw-gallery-empty" role="gridcell">{@render empty()}</div></div>
	{/if}
	<!-- The notes' grid is where a dragged card lands (`dropSpot` reads these marks; NotesPane runs the drag). -->
	<div bind:this={grid} class="pw-gallery-grid" data-drop-group="">
		{#each linesOf(notes) as line, i (i)}
			<div class="pw-gallery-line" role="row">
				{#each line as n (n.id)}
					<ContextMenu.Trigger value={n.id}>
						{#snippet child({ props })}
							{@const excerpt = excerpts.get(n.id)}
							{#snippet words()}<div class="pw-card-words"><p>{excerpt ?? n.snippet}</p></div>{/snippet}
							<RecordCard
								{...props}
								id={idOf(n.id)}
								class="pw-card"
								title={n.title || 'Untitled'}
								cover={look.preview || excerpt ? words : undefined}
								coverHeight="auto"
								selected={selected === n.id}
								role="gridcell"
								draggable="true"
								ondragstart={(e: DragEvent) => ondragstart(e, n)}
								ondragend={ondragend}
								onclick={() => onselect(n.id)}
								data-note-id={n.id}
								data-row-id={n.id}
								data-group=""
								data-testid="note-card"
							>
								<div class="pw-card-line pw-card-date">{n.modified ? shortDate(n.modified) : ''}</div>
								{#if showPlace}
									<div class="pw-card-line pw-card-place">{placeOf(n.folder)}</div>
								{:else if n.tags.length}
									<div class="pw-card-line"><CellValue field={tags.field} value={tags.of(n.id)} wrap={false} /></div>
								{/if}
								<span class="pw-card-action">
									<Button variant="ghost" size="icon-xs" tabindex={-1} aria-label="Note menu" onclick={(e: MouseEvent) => menuFrom(e, n.id)} data-testid="note-card-menu" {@attach shellTooltip('More')}>
										<ParasolIcon name="lucide:ellipsis" class="size-4" />
									</Button>
								</span>
							</RecordCard>
						{/snippet}
					</ContextMenu.Trigger>
				{/each}
			</div>
		{/each}
	</div>
	{#if shownFiles.length}
		<div class="pw-gallery-head" role="row" data-testid="attachments-heading">
			<div role="columnheader"><span class="pw-gallery-head-title">Attachments</span> {shownFiles.length}</div>
		</div>
		<div class="pw-gallery-grid">
			{#each linesOf(shownFiles) as line, i (i)}
				<div class="pw-gallery-line" role="row">
					{#each line as f (f.id)}
						{#snippet icon()}<span class="pw-card-icon"><ParasolIcon name={KIND_ICON[f.kind]} class="size-6" /></span>{/snippet}
						<RecordCard
							id={idOf(f.id)}
							class="pw-card"
							title={f.name}
							image={f.kind === 'image' ? (urls[f.id] ?? null) : undefined}
							cover={f.kind === 'image' ? undefined : icon}
							selected={selected === f.id}
							role="gridcell"
							onclick={() => onselect(f.id)}
							data-file-id={f.id}
							data-kind={f.kind}
							data-testid="attachment-card"
						>
							<div class="pw-card-line pw-card-date">{kindLabel(f)} · {fileSize(f.size)}</div>
						</RecordCard>
					{/each}
				</div>
			{/each}
		</div>
	{/if}
</div>

<style>
	/* The gallery holds the focus for its keys (data-focus-park: no ring); the picked card shows where they are. */
	/* The cards fill the pane: as many across as fit at the Card Size, each line sharing the width.
	   Medium's 10rem puts two across from a pane of about 360px (the default 280 shows one), three
	   from about 530; Small two from about 290, Large two from about 450. */
	.pw-gallery {
		--pw-card-min: calc(var(--parasol-space-16) * 2.5);
		flex: 1;
		min-height: 0;
		overflow: auto;
		overscroll-behavior: none;
		padding: var(--parasol-space-2) var(--parasol-space-3) var(--parasol-space-4);
	}
	.pw-gallery[data-size='small'] {
		--pw-card-min: calc(var(--parasol-space-16) * 2);
	}
	.pw-gallery[data-size='large'] {
		--pw-card-min: calc(var(--parasol-space-16) * 3.25);
	}
	.pw-gallery-grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, var(--pw-card-min)), 1fr));
		gap: var(--parasol-space-3);
	}
	.pw-gallery-line {
		display: contents;
	}
	.pw-gallery-empty {
		display: flex;
		justify-content: center;
	}
	/* The attachments' heading: a section's label over its cards, as the list's. */
	.pw-gallery-head {
		display: flex;
		gap: var(--parasol-space-2);
		margin-block: var(--parasol-space-5) var(--parasol-space-2);
		padding-block-end: var(--parasol-space-1);
		border-block-end: 1px solid var(--border-subtle);
		font-size: var(--parasol-type-caption);
		line-height: var(--parasol-leading-caption);
		color: var(--muted-foreground);
	}
	.pw-gallery-head-title {
		font-weight: var(--parasol-font-weight-semibold);
		color: var(--foreground);
	}
	/* The note's opening words in the cover's place, on the card's own color: five lines, cut where the box ends. */
	.pw-card-words {
		width: 100%;
		height: calc(5 * var(--parasol-leading-caption) + var(--parasol-space-3));
		padding: var(--parasol-space-3) var(--parasol-space-3) 0;
		overflow: hidden;
		background: var(--card, var(--background));
	}
	/* The words fade out where the box cuts them. */
	.pw-card-words > p {
		height: 100%;
		margin: 0;
		overflow: hidden;
		font-size: var(--parasol-type-caption);
		line-height: var(--parasol-leading-caption);
		color: var(--muted-foreground);
		mask-image: linear-gradient(to bottom, black 70%, transparent);
	}
	.pw-card-icon {
		color: var(--muted-foreground);
	}
	.pw-card-line {
		display: flex;
		align-items: center;
		min-width: 0;
		overflow: hidden;
		font-size: var(--parasol-type-caption);
		line-height: var(--parasol-leading-caption);
	}
	.pw-card-date,
	.pw-card-place {
		color: var(--muted-foreground);
		white-space: nowrap;
		text-overflow: ellipsis;
	}
	/* The ⋯: top right, while the pointer is on the card or its menu is open, as a list row's. */
	.pw-card-action {
		position: absolute;
		top: var(--parasol-space-1-5);
		inset-inline-end: var(--parasol-space-1-5);
		z-index: 2;
		border-radius: var(--parasol-radius-4);
		background: var(--card, var(--background));
		opacity: 0;
	}
	:global(.pw-card:is(:hover, :focus-within, [data-state='open'])) .pw-card-action {
		opacity: 1;
	}
</style>
