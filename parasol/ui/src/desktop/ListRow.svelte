<!--
  A rich list row's layout, for ListPane (or any list of options): a leading thumbnail, avatar or
  icon, the title with a quiet meta at its end (a number, a date), a small state `mark` right
  after the title (a star, an unread dot), and a second line of real data (tags, a sender, a
  status). No explanatory second line (rule 34): it is data or nothing. `trailing` is for an icon
  or a mark that every row has, and its room is reserved on every row. Not a button in a ListPane:
  a row there is an option, which can't hold one; give ListPane `actions` instead (row-actions.ts).

  The title is plain text. Where it is more than that (a name typed in place with InlineEdit, a
  link), draw it with `titleContent`; `title` stays the row's name. The second line is one line by
  default; `wrap` lets a row whose height is its own (not a ListPane row) run it onto more.

    <ListRow title="Quarterly report.pdf" meta="Mar 4">
      {#snippet leading()}<Media src={thumb} alt="" size="2.5rem" />{/snippet}
      {#snippet mark()}<ParasolIcon name="lucide:star" class="size-3" />{/snippet}
      {#snippet sub()}<Tag hue="blue" label="Work" size="sm" />{/snippet}
    </ListRow>

  A row with a right-click menu goes inside ContextMenu.Trigger's `child`, in a wrapper with
  `w-full flex-1`: the row sizes its text by its container's width, and a wrapper without one
  collapses it to nothing.

    {#snippet row(n)}
      <ContextMenu.Trigger>
        {#snippet child({ props })}<div {...props} class="w-full flex-1"><ListRow title={n.title} /></div>{/snippet}
      </ContextMenu.Trigger>
    {/snippet}

    <ListRow title={doc.name}>
      {#snippet titleContent()}<InlineEdit value={doc.name} bind:editing oncommit={rename} label="Name" />{/snippet}
    </ListRow>
-->
<script lang="ts">
	import type { Snippet } from 'svelte'
	import { humanize } from '../humanize'
	import { prefetchIntent } from '../hover-intent'

	let {
		title,
		titleContent,
		meta,
		leading,
		sub,
		mark,
		trailing,
		slug = false,
		wrap = false,
		fixed = false,
		prefetch,
	}: {
		/** The row's name, shown as its title. */
		title: string
		/** Draws the title in place of the plain text, e.g. an InlineEdit over `title`. It gets the
		    title's weight and color; clipping a long name is then its own job. */
		titleContent?: Snippet
		/** `title` is a slug from data (`mr-mime`): shown as words, "Mr Mime". */
		slug?: boolean
		/** Quiet text at the end of the title line: a number, a date. It sits in a slot of one width
		    on every row, right-aligned, so a list's dates line up as a column; keep it short ("Nov 24",
		    "9:42 AM"). Set `--parasol-list-meta-width` on the list to change the slot's width. */
		meta?: string
		/** Before the text: a thumbnail, an avatar or an icon. */
		leading?: Snippet
		/** The second line: tags, a sender, a status. */
		sub?: Snippet
		/** Let the second line wrap onto more lines. Not in a ListPane, whose rows are one height. */
		wrap?: boolean
		/** The row is a set number of lines (a data view's list with Lines set): narrow, it still
		    cuts its title to fit beside the meta, as a ListPane row does, instead of wrapping the
		    title and dropping the meta onto a line of its own. */
		fixed?: boolean
		/** Right after the title, on its line: a small state mark (a favorite's star, unread). Its
		    room is reserved on every row whether or not the mark shows, so the title never shifts
		    (rule 14); it moves nothing else, and the meta keeps its place at the end. */
		mark?: Snippet
		/** After the text, at the row's end: an icon that is the same on every row. A button only
		    outside a listbox; in a ListPane use its `actions`. */
		trailing?: Snippet
		/** Starts loading what the row opens when the pointer rests on it or it's pressed, before the click (prefetchIntent). */
		prefetch?: () => void
	} = $props()
</script>

<span class="parasol-list-item" data-fixed={fixed || undefined} {@attach prefetch ? prefetchIntent(prefetch) : undefined}>
	{#if leading}<span class="parasol-list-item-lead">{@render leading()}</span>{/if}
	<span class="parasol-list-item-text">
		<span class="parasol-list-item-line">
			<span class="parasol-list-item-name">
				{#if titleContent}
					<span class="parasol-list-item-title" data-content>{@render titleContent()}</span>
				{:else}
					<span class="parasol-list-item-title">{slug ? humanize(title) : title}</span>
				{/if}
				{#if mark}<span class="parasol-list-item-mark">{@render mark()}</span>{/if}
			</span>
			{#if meta}<span class="parasol-list-item-meta">{meta}</span>{/if}
		</span>
		{#if sub}<span class="parasol-list-item-sub" data-wrap={wrap || undefined}>{@render sub()}</span>{/if}
	</span>
	{#if trailing}<span class="parasol-list-item-trail">{@render trailing()}</span>{/if}
</span>

<style>
	.parasol-list-item {
		display: flex;
		align-items: center;
		gap: var(--parasol-gap);
		width: 100%;
		min-width: 0;
		container: parasol-list-item / inline-size;
	}
	.parasol-list-item-lead,
	.parasol-list-item-trail {
		display: flex;
		align-items: center;
		flex: none;
	}
	.parasol-list-item-trail {
		min-width: var(--parasol-control-h-xs);
		justify-content: center;
	}
	.parasol-list-item-text {
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
		flex: 1;
		min-width: 0;
	}
	.parasol-list-item-line {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		min-width: 0;
	}
	.parasol-list-item-name {
		display: flex;
		align-items: center;
		gap: 0.375rem;
		flex: 1;
		min-width: 0;
	}
	/* Reserved: an empty mark still holds its room, so a star appearing shifts nothing. */
	.parasol-list-item-mark {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		flex: none;
		min-width: 0.875rem;
	}
	.parasol-list-item-title {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		font-weight: 500;
		color: var(--foreground-strong);
	}
	/* Drawn by the caller: it clips its own text, and a field over it keeps its focus ring. */
	.parasol-list-item-title[data-content] {
		flex: 1;
		overflow: visible;
		white-space: normal;
	}
	/* One width on every row, text at the end, so a list's dates line up as a column; never cut. */
	.parasol-list-item-meta {
		flex: none;
		min-width: var(--parasol-list-meta-width, 5em);
		text-align: end;
		white-space: nowrap;
		font-size: var(--parasol-type-caption);
		font-variant-numeric: tabular-nums;
		color: var(--subtle-foreground);
	}
	/* It cuts what runs past its end, but leaves room before its start (its box starts as before):
	   a pill that opens the line hangs a little past the edge to line up with the title (optical
	   alignment, @parasolui/views ItemFields), and must not lose its round end. */
	.parasol-list-item-sub {
		display: flex;
		align-items: center;
		gap: 0.25rem;
		min-width: 0;
		overflow: hidden;
		padding-inline-start: var(--parasol-space-1);
		margin-inline-start: calc(-1 * var(--parasol-space-1));
	}
	.parasol-list-item-sub[data-wrap] {
		flex-wrap: wrap;
		overflow: visible;
	}
	/* Survives 200% text (flourish 45): a row that is narrow for its text (under 16em of it: 208px at
	   13px, so rows at today's sizes never meet it) wraps its title and second line and grows,
	   instead of ending them in "…", and the meta drops under the title when the two don't fit
	   (it used to keep its width and squeeze the title to nothing). Not in a ListPane, whose rows
	   are one fixed height (its rowHeight is in rem, so it grows with the text as a whole), nor in
	   a row that's a set number of lines (`fixed`). */
	@container parasol-list-item (max-width: 16em) {
		.parasol-list-item:not(:global(.parasol-list-row) *):not([data-fixed]) {
			& .parasol-list-item-line {
				flex-wrap: wrap;
			}
			& .parasol-list-item-name {
				flex: 1 1 6em;
			}
			& .parasol-list-item-title {
				white-space: normal;
				overflow-wrap: anywhere;
			}
			& .parasol-list-item-sub {
				flex-wrap: wrap;
				overflow: visible;
			}
		}
	}
</style>
