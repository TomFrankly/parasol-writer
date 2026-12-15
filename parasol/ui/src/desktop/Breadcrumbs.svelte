<!--
  Where something sits, as a row of links: each place above it (its icon and title), then itself,
  separated by chevrons (Notion's breadcrumbs over a page). A click on a place goes there (⌘-click
  and middle-click pass the event on, for a new tab); the last item is where you are and isn't a
  link. Long titles are cut with an ellipsis; when the row runs out of room the places in the
  middle shrink first, so the first and the last stay readable.

    <Breadcrumbs items={[{ id: 'home', label: 'Home', icon: 'lucide:house' }, { id: 'db', label: 'Reading' }]} onnavigate={(id, e) => go(id, e)} />
-->
<script lang="ts" module>
	import type { IconLike } from '../icon-value'

	/** A place: its id (what `onnavigate` gets), title and icon (a name, an emoji, a page's icon value). */
	export type Crumb = { id: string; label: string; icon?: IconLike }
</script>

<script lang="ts">
	import ParasolIcon from '../icon.svelte'
	import { Button } from '../components/button'
	import Icon from '../components/icon-picker/icon.svelte'
	import { shellTooltip } from './shellTooltip.svelte'

	let {
		items,
		onnavigate,
		label = 'Breadcrumbs',
		testid = 'breadcrumbs',
	}: {
		/** From the outermost place down to the current one (last). */
		items: readonly Crumb[]
		/** Go to a place above (every item but the last); the click's event says how (⌘, middle button). */
		onnavigate: (id: string, event: MouseEvent) => void
		/** The nav's accessible name. */
		label?: string
		/** The nav's test id; each item's is `${testid}-item`. */
		testid?: string
	} = $props()
</script>

{#if items.length}
	<nav class="parasol-crumbs" aria-label={label} data-testid={testid}>
		{#each items as c, i (c.id)}
			{@const here = i === items.length - 1}
			{#if i > 0}<ParasolIcon name="lucide:chevron-right" class="parasol-crumb-sep" aria-hidden="true" />{/if}
			<Button
				variant="ghost"
				size="xs"
				class="parasol-crumb"
				disabled={here}
				aria-current={here ? 'location' : undefined}
				onclick={(e: MouseEvent) => onnavigate(c.id, e)}
				onauxclick={(e: MouseEvent) => {
					if (e.button === 1 && !here) onnavigate(c.id, e)
				}}
				data-testid="{testid}-item"
				data-crumb={c.id}
				{@attach shellTooltip({ text: here ? '' : c.label })}
			>
				{#if c.icon}<Icon value={c.icon} size="var(--parasol-space-3-5)" />{/if}
				<span class="parasol-crumb-text">{c.label}</span>
			</Button>
		{/each}
	</nav>
{/if}

<style>
	.parasol-crumbs {
		display: flex;
		align-items: center;
		gap: 2px;
		min-width: 0;
		overflow: hidden;
		font-size: var(--parasol-type-label);
	}
	.parasol-crumbs :global(.parasol-crumb) {
		min-width: 0;
		max-width: 180px;
		flex: 0 1 auto;
		font-weight: 500;
		color: var(--muted-foreground);
	}
	/* The ones in the middle give way first. */
	.parasol-crumbs :global(.parasol-crumb:not(:first-of-type):not(:last-of-type)) {
		flex-shrink: 4;
	}
	.parasol-crumbs :global(.parasol-crumb:hover) {
		color: var(--foreground);
	}
	/* Where you are: not a link, in the text's color. */
	.parasol-crumbs :global(.parasol-crumb:disabled) {
		opacity: 1;
		color: var(--foreground);
	}
	.parasol-crumb-text {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.parasol-crumbs :global(.parasol-crumb-sep) {
		flex: none;
		width: var(--parasol-space-3);
		height: var(--parasol-space-3);
		color: var(--muted-foreground);
		opacity: 0.6;
	}
</style>
