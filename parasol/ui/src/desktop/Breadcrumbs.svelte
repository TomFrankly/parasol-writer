<!--
  Where something sits, as a row of links: each place above it (its icon and title), then itself,
  separated by chevrons (Notion's breadcrumbs over a page). A click on a place goes there (⌘-click
  and middle-click pass the event on, for a new tab); the last item is where you are and isn't a
  link. Titles show in full while there's room (Obsidian's path bar); when the row runs out, the
  places above shrink first, each down to a few letters, and the last (where you are) is cut only
  after them. With `onrename`, a click or right-click on the last item edits its name in place:
  Return or leaving the field keeps it, Escape puts it back.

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
		onrename,
	}: {
		/** From the outermost place down to the current one (last). */
		items: readonly Crumb[]
		/** Go to a place above (every item but the last); the click's event says how (⌘, middle button). */
		onnavigate: (id: string, event: MouseEvent) => void
		/** The nav's accessible name. */
		label?: string
		/** The nav's test id; each item's is `${testid}-item`. */
		testid?: string
		/** Rename where you are: the last item becomes editable. Return false to keep editing (a bad name). */
		onrename?: (name: string) => void | boolean | Promise<void | boolean>
	} = $props()

	let editing = $state(false)
	let draft = $state('')
	function startRename(e: MouseEvent, c: Crumb) {
		if (!onrename) return
		e.preventDefault()
		draft = c.label
		editing = true
	}
	async function finish(keep: boolean) {
		if (!editing) return
		const name = draft.trim()
		const last = items[items.length - 1]
		if (keep && name && name !== last?.label && onrename) {
			if ((await onrename(name)) === false) return
		}
		editing = false
	}
	const focusSelect = (el: HTMLInputElement) => {
		el.focus()
		el.select()
	}
</script>

{#if items.length}
	<nav class="parasol-crumbs" aria-label={label} data-testid={testid} style:--parasol-crumbs-above={items.length - 1}>
		{#each items as c, i (c.id)}
			{@const here = i === items.length - 1}
			{#if i > 0}<ParasolIcon name="lucide:chevron-right" class="parasol-crumb-sep" aria-hidden="true" />{/if}
			{#if here && editing}
				<input
					class="parasol-crumb-input"
					aria-label="Name"
					bind:value={draft}
					size={Math.max(4, draft.length + 1)}
					onkeydown={(e) => {
						if (e.key === 'Enter') (e.preventDefault(), void finish(true))
						else if (e.key === 'Escape') (e.preventDefault(), e.stopPropagation(), void finish(false))
					}}
					onblur={() => void finish(true)}
					data-testid="{testid}-rename"
					{@attach focusSelect}
				/>
			{:else if here && onrename}
				<Button
					variant="ghost"
					size="xs"
					class="parasol-crumb"
					data-here=""
					aria-current="location"
					onclick={(e: MouseEvent) => startRename(e, c)}
					oncontextmenu={(e: MouseEvent) => startRename(e, c)}
					data-testid="{testid}-item"
					data-crumb={c.id}
					{@attach shellTooltip({ text: 'Rename' })}
				>
					{#if c.icon}<Icon value={c.icon} size="var(--parasol-space-3-5)" />{/if}
					<span class="parasol-crumb-text">{c.label}</span>
				</Button>
			{:else}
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
			{/if}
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
	/* The places above give way first, each down to its icon and a letter or two. The last (where
	   you are) doesn't shrink: it's cut only when it's longer than the row less the room every
	   place above keeps at its smallest (its 40px, the chevron and the gaps). */
	.parasol-crumbs :global(.parasol-crumb) {
		min-width: var(--parasol-space-10);
		flex: 0 1 auto;
		font-weight: 500;
		color: var(--muted-foreground);
	}
	.parasol-crumbs :global(.parasol-crumb:last-of-type) {
		min-width: 0;
		flex-shrink: 0;
		max-width: calc(100% - var(--parasol-crumbs-above) * (var(--parasol-space-10) + var(--parasol-space-3) + var(--parasol-space-1)));
	}
	.parasol-crumbs :global(.parasol-crumb:hover) {
		color: var(--foreground);
	}
	/* Where you are: not a link, in the text's color. */
	.parasol-crumbs :global(.parasol-crumb:disabled),
	.parasol-crumbs :global(.parasol-crumb[data-here]) {
		opacity: 1;
		color: var(--foreground);
	}
	.parasol-crumb-input {
		flex: none;
		min-width: 0;
		max-width: calc(100% - var(--parasol-crumbs-above) * (var(--parasol-space-10) + var(--parasol-space-3) + var(--parasol-space-1)));
		height: var(--parasol-control-h-xs);
		padding: 0 var(--parasol-space-1-5);
		border: 1px solid var(--input);
		border-radius: var(--parasol-radius-6);
		background: var(--background);
		color: var(--foreground);
		font: inherit;
		font-weight: 500;
		&:focus-visible {
			outline: var(--parasol-focus-ring-width) solid var(--parasol-focus-ring-color);
			outline-offset: var(--parasol-focus-ring-offset);
		}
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
