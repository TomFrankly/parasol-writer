<!--
  One row as a card (the kit's RecordCard): its preview on top, its primary value as the title, and
  the shown properties under it (empty ones left out), a line each or, with flow (a board),
  wrapping together. A checkbox is the table's tick box, ticked or empty, and always shown; where
  the view edits it (ViewModel.canSet) a click on it ticks or clears it, as in the table. The preview (Layout settings' Card preview) is a picture property, the row's
  page cut at the view's Preview height, or the first picture in that page. With Masonry on, a
  card keeps its own height: a picture its shape, a page its length.
  With the title and every property hidden, the card is its preview alone.
  An app's own cover (ViewHost's `cardCover`: a player for a video file) takes the picture's place
  whenever the card shows a picture preview; it gets the card's picture to draw where it likes.
  If the page preview's code doesn't load, each page box says so with Try again, and the view
  announces it once.
-->
<script module lang="ts">
	import { announce } from '@parasolui/ui/a11y'

	let said: unknown
	/** Says once that the preview's code didn't load, however many cards show it (each card's box is quiet). */
	function sayFailed(name: string, error: unknown): void {
		if (error === said) return
		said = error
		announce(`${name} didn't load`, { assertive: true })
	}
</script>

<script lang="ts">
	import { RecordCard } from '@parasolui/ui/record-card'
	import { clipLength, coverSizes, isClip, srcsetOf, stillOf } from '@parasolui/ui/picture'
	import { CheckMark } from '@parasolui/ui/value'
	import { shellTooltip } from '@parasolui/ui/desktop'
	import SyncMark from '../parts/SyncMark.svelte'
	import { isOverride, type Field } from '../core/model'
	import { isEmpty } from '../core/types'
	import type { ViewModel } from '../view-model.svelte'
	import CellValue from '../parts/CellValue.svelte'
	import ItemFields from '../parts/ItemFields.svelte'
	import ItemTitle from '../parts/ItemTitle.svelte'
	import RowIcon from '../parts/RowIcon.svelte'
	import { coverPicture, menuItem, openItem } from '../parts/items'
	import { cardPreview, previewLength, shownCover } from '../core/view'
	import { previewBodyOf } from '../core/model'
	import { firstImage, hasContent } from '@parasolui/editor/preview-json'
	import { pagePreview } from './page-preview'
	import LoadFailed from '../parts/LoadFailed.svelte'
	import type { Snippet } from 'svelte'

	// A gridcell: the gallery's line of cards, or the board's row around it, is the grid row.
	// `width`: the card's width in CSS px when the gallery knows it, so its cover asks for a copy that size (`sizes`).
	let { vm, id, group = '', fields, flow = false, width, onpick }: { vm: ViewModel; id: string; group?: string; fields: Field[]; flow?: boolean; width?: number; onpick: (e: PointerEvent) => void } = $props()

	const g = $derived(vm.view.gallery)
	const preview = $derived(cardPreview(vm.view))
	/** Masonry: each card keeps its own height (a board's stack anyway; there it's the preview that keeps its shape). */
	const own = $derived(!!g.masonry)
	const body = $derived(preview.kind === 'content' || preview.kind === 'image' ? previewBodyOf(vm.source, id) : null)
	const pic = $derived(preview.kind === 'field' ? coverPicture(vm, id) : null)
	/** A picture's small copy (Picture.thumb) when it has one: a card is a thumbnail, and the full picture can be many times the bytes. */
	// A thumbnail where there is one; a clip shows its still and length, and no player (t-media).
	const cover = $derived(preview.kind === 'image' ? firstImage(body) : stillOf(pic))
	const clip = $derived(isClip(pic))
	/** The cover's picture at other widths (Picture.srcset), when the cover is the picture's own still: a 2× or 3× screen takes a sharper copy. */
	const srcset = $derived(preview.kind === 'field' && cover === stillOf(pic) ? srcsetOf(pic) : undefined)
	const sizes = $derived(srcset && width ? coverSizes(pic, width, { fit: own ? 'contain' : g.fit }) : undefined)
	const len = $derived(previewLength(vm.view))
	const showsContent = $derived(preview.kind === 'content' && (!own || hasContent(body)))
	/** The page preview's code, fetched the first time a card shows a page (its box holds the card's shape meanwhile). */
	const PagePreview = $derived(pagePreview.current)
	$effect.pre(() => {
		// After a failure, only Try again fetches it again.
		if (showsContent && !PagePreview && !pagePreview.failed) pagePreview.preload()
	})
	$effect(() => {
		if (showsContent && pagePreview.error) sayFailed(pagePreview.name, pagePreview.error)
	})
	/**
	 * The cover box: 16:10 in a gallery of one card height (or a set height for a page cut at one);
	 * its content's own in a card that keeps its height, cut at a set height for a page.
	 */
	const coverHeight = $derived(preview.kind === 'content' ? (len.px ?? (own ? 'auto' : undefined)) : own ? 'auto' : undefined)
	/**
	 * Whether the card draws a cover box: always in a gallery's grid (so the cards of a line match),
	 * only with something in it where cards keep their own heights (Masonry, a board's column).
	 */
	const image = $derived(preview.kind === 'none' || preview.kind === 'content' ? undefined : (own || flow) && !cover ? undefined : cover)
	/** The app's own cover, in place of a picture preview (never a page's content, never with the preview off). */
	const appCover = $derived(preview.kind === 'field' || preview.kind === 'image' ? vm.cardCover : null)
	const lines = $derived(fields.filter((f) => !f.primary && f.id !== shownCover(vm.view)).map((f) => ({ f, d: vm.cell(id, f.id) })).filter(({ f, d }) => f.type === 'checkbox' || !isEmpty(d.value)))
	/** The title shows unless it's hidden (cards can be their preview alone); a card with nothing else keeps it. */
	const showTitle = $derived(fields.some((f) => f.primary) || (!lines.length && !image && !appCover && !showsContent))
	// The values alone, never a type's glyph, after their names when the view shows names.
	// With names off a value stays bare, and hovering it shows its name; a screen reader hears the
	// name before it from a hidden label. A ticked box is its property's icon, named for it.
	// Selected (for the keys, the actions, aria-selected). A card is drawn the same whether its
	// page is open beside it or not: the selected ring and tint when it's selected, and when it's the
	// open card with nothing selected (a click opens a card without selecting it), as it is once the
	// page closes. Unlike a list row (vm.showsSelected), the open card never takes a look of its own
	// while the keys are on it: a card switching its ring as a peek opens and closes read as two states.
	const on = $derived(vm.sel.isRow(id))
	const shows = $derived(on || (vm.opened === id && !vm.sel.count))
	const hidden = $derived(vm.view.hiddenRows.includes(id))
</script>

{#snippet custom(picture: Snippet)}{@render appCover?.({ id, src: cover, width: pic?.width, height: pic?.height, own, picture })}{/snippet}
{#snippet content()}<div class="dv-content" class:own>{#if PagePreview}<PagePreview doc={body} blocks={len.blocks} maxHeight={own ? len.px : undefined} />{:else if pagePreview.failed}<LoadFailed code={pagePreview} what={pagePreview.name} quiet />{/if}</div>{/snippet}
{#snippet title()}<span class="dv-card-title"><RowIcon {vm} {id} class="dv-card-icon" place="card" /><ItemTitle {vm} {id} class="dv-title" /></span>{/snippet}
{#snippet props()}
	{#if flow}
		<ItemFields {vm} {id} {fields} />
	{:else}
		{#each lines as { f, d } (f.id)}
			<div class="dv-line" data-field={f.id} {@attach shellTooltip(g.showNames ? null : f.name)}>
				{#if g.showNames}<span class="dv-name w-22 flex-none">{f.name}</span>{:else if f.type !== 'checkbox'}<span class="sr-only" data-testid="card-label">{f.name}: </span>{/if}
				<!-- A tick box, ticked or empty. One the view edits is named by the span around it, which items.ts
				     pressItem ticks or clears on a click (data-set-field); one that only shows is its own read-only
				     checkbox (aria-disabled). Numbers sit at the start like every other value. -->
				{#if f.type === 'checkbox' && !vm.kind(f)?.cell && vm.canSet(f)}<span class="dv-checkset" data-set-field={f.id} role="checkbox" aria-checked={d.value === true} aria-label={f.name} tabindex="-1"><CheckMark class="dv-check" checked={d.value === true} label={f.name} aria-hidden="true" /></span>
				{:else if f.type === 'checkbox' && !vm.kind(f)?.cell}<CheckMark class="dv-check" checked={d.value === true} label={f.name} />{:else}<CellValue field={f} value={d.value} error={d.error} kinds={vm.kinds} row={id} wrap={false} muted={d.origin === 'formula' && f.type === 'text'} />{/if}
				{#if isOverride(d)}<span class="dv-typed" aria-label="Typed over the formula"></span>{/if}
				<SyncMark source={vm.source} row={id} field={f.id} />
			</div>
		{/each}
	{/if}
{/snippet}

<RecordCard
	image={appCover ? (cover ?? null) : image}
	imageWidth={pic?.width}
	imageHeight={pic?.height}
	imageSrcset={srcset}
	imageSizes={sizes}
	placeholder={pic?.color}
	cover={showsContent ? content : appCover ? custom : undefined}
	{coverHeight}
	fit={own ? 'contain' : g.fit}
	frame={pic}
	selected={shows}
	aria-selected={on}
	current={vm.opened === id}
	dimmed={hidden}
	role="gridcell"
	tabindex={-1}
	data-row-id={id}
	data-group={group}
	data-testid="card"
	data-clip={clip && !showsContent && !appCover && image !== undefined ? '' : undefined}
	data-clip-length={clip && pic?.duration ? clipLength(pic.duration) : undefined}
	style={clip && pic?.duration ? `--dv-clip-length: '${clipLength(pic.duration)}'` : undefined}
	onpointerdown={onpick}
	oncontextmenu={(e) => menuItem(e, vm, id)}
	ondblclick={(e) => openItem(e, vm, id)}
	title={showTitle ? title : undefined}
	aria-label={showTitle ? undefined : vm.title(id) || 'Untitled'}
	children={lines.length ? props : undefined}
/>

<style>
	/* A clip: its length on its still, bottom right, as a video site's thumbnail has it, and a small
	   play mark bottom left. Drawn by CSS on the cover box, so a card makes no more elements than a
	   picture's (a snippet with a badge and an icon dropped a fifth more frames in a fast scroll). */
	:global(.parasol-record-card[data-clip] .parasol-record-card-cover) {
		position: relative;
	}
	:global(.parasol-record-card[data-clip] .parasol-record-card-cover)::before,
	:global(.parasol-record-card[data-clip][data-clip-length] .parasol-record-card-cover)::after {
		position: absolute;
		inset-block-end: var(--parasol-space-1-5);
		border-radius: var(--parasol-radius-4);
		background: color-mix(in srgb, var(--parasol-media-black) 65%, transparent);
		color: var(--parasol-media-white);
		pointer-events: none;
	}
	:global(.parasol-record-card[data-clip] .parasol-record-card-cover)::before {
		content: '';
		inset-inline-start: var(--parasol-space-1-5);
		width: 18px;
		height: 18px;
		background: color-mix(in srgb, var(--parasol-media-black) 65%, transparent)
			url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Cpath d='M8 5.5v13a.5.5 0 0 0 .77.42l10.2-6.5a.5.5 0 0 0 0-.84L8.77 5.08A.5.5 0 0 0 8 5.5z' fill='white'/%3E%3C/svg%3E")
			center / 12px no-repeat;
	}
	:global(.parasol-record-card[data-clip][data-clip-length] .parasol-record-card-cover)::after {
		content: var(--dv-clip-length);
		inset-inline-end: var(--parasol-space-1-5);
		padding: 1px var(--parasol-space-1-5);
		font-size: var(--parasol-type-caption);
		font-variant-numeric: tabular-nums;
		line-height: 1.4;
	}

	/* The page icon before the title, on its first line (as a Notion card's). */
	.dv-card-title {
		display: flex;
		align-items: flex-start;
		min-width: 0;
	}
	.dv-card-title > :global(.dv-card-icon) {
		margin-block-start: 0.1em;
	}
	.dv-card-title > :global(:not(.dv-card-icon, .dv-sub-count)) {
		flex: 1;
		min-width: 0;
	}
	/* A page as the preview: its text on the card's own colour, inset like the body under it. */
	.dv-content {
		align-self: stretch;
		width: 100%;
		height: 100%;
		padding: var(--parasol-space-3) var(--parasol-space-3) 0;
		background: var(--card, var(--background));
		overflow: hidden;
	}
	.dv-content.own {
		padding-bottom: var(--parasol-space-3);
	}
	.dv-content > :global(.pm-preview) {
		height: 100%;
	}
	.dv-line {
		position: relative;
		display: flex;
		align-items: center;
		gap: var(--parasol-space-2);
		min-width: 0;
		min-height: calc(var(--parasol-space-5) + var(--parasol-space-0-5));
		font-size: var(--parasol-type-label);
	}
	.dv-line > :global(*:not(.dv-name):not(.dv-typed):not(.dv-check):not(.dv-checkset)) {
		flex: 1;
		min-width: 0;
	}
	.dv-line :global(.dv-text.num) {
		text-align: start;
	}
	.dv-checkset {
		display: inline-flex;
		cursor: pointer;
	}
	.dv-name {
		color: var(--muted-foreground);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.dv-typed {
		position: absolute;
		top: 0;
		right: -0.5rem;
		width: 0;
		height: 0;
		border-top: 6px solid var(--parasol-hue-amber);
		border-left: 6px solid transparent;
	}
</style>
