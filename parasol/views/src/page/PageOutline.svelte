<!--
  A page's outline (beside its document): its headings, indented by level. A click on a
  heading goes there; while a section is shown (drilled into) it shows that heading's section
  instead, and ⌘-click (Ctrl-click) drills in or out either way. Pointing at a heading shows its
  drill-in button (an expand icon at the row's end, 12 px in a 20 px button); on the
  shown section's own heading it stays, as a collapse icon that shows the whole page again.

  Sections are the host's to offer: without `ondrill` the outline is a plain list of headings, each
  going there on a click, with no drill-in button (and ⌘-click going there too).

  It's only the list: the host reads the page's headings (@parasolui/editor's pageHeadings, from the
  editor's document, so a heading a section hides is still listed) and keeps which one is shown.
-->
<script lang="ts">
	import { ParasolIcon } from '@parasolui/ui/icon'
	import { Button } from '@parasolui/ui/button'
	import { shellTooltip } from '@parasolui/ui/desktop'

	let {
		headings,
		active = -1,
		onjump,
		ondrill,
		empty = 'Headings in this page show here.',
		'data-testid': testid = 'page-outline',
	}: {
		/** The page's headings in order: level 1 for a Heading 1. */
		headings: readonly { level: number; text: string }[]
		/** The heading whose section is shown, or -1 (the whole page). */
		active?: number
		/** Go to heading `index` (the whole page shows). */
		onjump: (index: number) => void
		/** Show heading `index`'s section, or the whole page (-1). Without it there are no sections: no drill-in button. */
		ondrill?: (index: number) => void
		/** Shown when the page has no headings. */
		empty?: string
		/** The outline's data-testid. Default: 'page-outline'. */
		'data-testid'?: string
	} = $props()

	const top = $derived(headings.reduce((m, h) => Math.min(m, h.level), Infinity))

	function pick(i: number, e: MouseEvent) {
		if (!ondrill) onjump(i)
		else if (e.metaKey || e.ctrlKey) ondrill(i === active ? -1 : i)
		else if (active >= 0) ondrill(i)
		else onjump(i)
	}
</script>

{#if headings.length}
	<ol class="dv-outline" class:drills={!!ondrill} data-testid={testid}>
		{#each headings as h, i (i)}
			{@const here = i === active}
			<li class="dv-outline-row" class:here style:--dv-outline-depth={h.level - top}>
				<Button variant="ghost" size="sm" class="dv-outline-go" aria-current={here ? 'location' : undefined} onclick={(e: MouseEvent) => pick(i, e)} data-testid="page-outline-item">
					<span class="dv-outline-text">{h.text || 'Untitled'}</span>
				</Button>
				{#if ondrill}
					<Button
						variant="ghost"
						size="icon-xs"
						class="dv-outline-drill"
						aria-label={here ? 'Show whole page' : `Drill into ${h.text || 'heading'}`}
						onclick={() => ondrill(here ? -1 : i)}
						data-testid="page-outline-drill"
						{@attach shellTooltip({ text: here ? 'Show whole page' : 'Drill into heading' })}
					>
						<ParasolIcon name={here ? 'lucide:minimize-2' : 'lucide:maximize-2'} />
					</Button>
				{/if}
			</li>
		{/each}
	</ol>
{:else}
	<p class="dv-outline-empty">{empty}</p>
{/if}

<style>
	.dv-outline {
		display: flex;
		flex-direction: column;
	}
	.dv-outline-row {
		position: relative;
		display: flex;
		align-items: center;
		min-width: 0;
	}
	.dv-outline-row :global(.dv-outline-go) {
		flex: 1;
		min-width: 0;
		justify-content: flex-start;
		/* 12 px a level, as the table of contents. */
		padding-inline: calc(var(--dv-outline-depth) * var(--parasol-space-3) + var(--parasol-space-2)) var(--parasol-space-2);
		font-weight: 400;
		color: var(--muted-foreground);
	}
	/* Room at the row's end for the drill-in button, when there is one. */
	.drills .dv-outline-row :global(.dv-outline-go) {
		padding-inline-end: var(--parasol-space-6);
	}
	.dv-outline-row.here :global(.dv-outline-go) {
		color: var(--foreground);
	}
	@media (hover: hover) {
		.dv-outline-row :global(.dv-outline-go:hover) {
			color: var(--foreground);
		}
	}
	.dv-outline-row.here :global(.dv-outline-go) {
		font-weight: 500;
		background: var(--parasol-tint-hover);
	}
	.dv-outline-text {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	/* At the row's end, shown while the row is pointed at or holds focus, and always on the shown section's heading. */
	.dv-outline-row :global(.dv-outline-drill) {
		position: absolute;
		inset-inline-end: var(--parasol-space-1);
		opacity: 0;
		transition: opacity var(--parasol-duration-fast, 0.12s) ease-out;
	}
	.dv-outline-row:hover :global(.dv-outline-drill),
	.dv-outline-row:focus-within :global(.dv-outline-drill),
	.dv-outline-row.here :global(.dv-outline-drill) {
		opacity: 1;
	}
	@media (hover: none) {
		.dv-outline-row :global(.dv-outline-drill) {
			opacity: 1;
		}
	}
	.dv-outline-empty {
		padding-inline: var(--parasol-space-2);
		color: var(--muted-foreground);
	}
</style>
