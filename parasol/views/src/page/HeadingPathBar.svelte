<!--
  The heading path bar: the second bar over a page while one heading's section is shown (drilled
  into from the outline, Bifocal's "Focus this section"). It reads like breadcrumbs: the page
  (its icon and title; a click shows the whole page again), then each heading down to the shown
  one, each with its level ("H2"). A heading above the shown one goes up to it; the last is where
  you are. Long headings are cut to 42 characters, as Bifocal's.

  PageShell draws it as its `subbar`, under the top bar, so Focus mode and Hide Toolbar slide the
  two away together and pointing at either brings both back. `hidden` leaves it out (an app that
  hides it on its own).
-->
<script lang="ts">
	import { ParasolIcon } from '@parasolui/ui/icon'
	import { Button } from '@parasolui/ui/button'
	import { Icon } from '@parasolui/ui/icon-picker'
	import { iconOf, type IconLike } from '@parasolui/ui/icon-value'
	import { shellTooltip } from '@parasolui/ui/desktop'
	import type { SectionStep } from '@parasolui/editor'

	let {
		title,
		icon = null,
		path,
		onnavigate,
		hidden = false,
	}: {
		/** The page's title (the first crumb). */
		title: string
		/** The page's icon before its title; a page icon when there's none. */
		icon?: IconLike
		/** The shown section's headings, outermost first. */
		path: readonly SectionStep[]
		/** Go to `depth` headings down: 0 is the whole page, `path.length - 1` the heading above the shown one. */
		onnavigate: (depth: number) => void
		/** Left out. */
		hidden?: boolean
	} = $props()

	/** Bifocal's 42 characters at most. */
	const cut = (text: string) => (text.length > 42 ? `${text.slice(0, 39)}...` : text) || 'Untitled'
</script>

{#if !hidden && path.length}
	<nav class="dv-heading-path" aria-label="Heading path" data-testid="heading-path">
		<Button variant="ghost" size="xs" class="dv-crumb" onclick={() => onnavigate(0)} data-testid="heading-path-page" {@attach shellTooltip({ text: 'Show whole page' })}>
			{#if iconOf(icon)}<Icon value={icon} size="var(--parasol-space-3-5)" />{:else}<ParasolIcon name="lucide:file-text" />{/if}
			<span class="dv-crumb-text">{cut(title)}</span>
		</Button>
		{#each path as step, i (i)}
			<ParasolIcon name="lucide:chevron-right" class="dv-crumb-sep" aria-hidden="true" />
			{@const here = i === path.length - 1}
			<Button variant="ghost" size="xs" class="dv-crumb" disabled={here} aria-current={here ? 'location' : undefined} onclick={() => onnavigate(i + 1)} data-testid="heading-path-crumb" {@attach shellTooltip({ text: here ? '' : step.text })}>
				<span class="dv-crumb-level">H{step.level}</span>
				<span class="dv-crumb-text">{cut(step.text)}</span>
			</Button>
		{/each}
	</nav>
{/if}

<style>
	/* Bifocal's: a bar as tall as the page's top bar, the crumbs 2px apart, a hairline under it. */
	.dv-heading-path {
		display: flex;
		align-items: center;
		gap: 2px;
		height: calc(var(--parasol-control-h-md) + var(--parasol-inset));
		min-width: 0;
		padding: 0 var(--parasol-space-2);
		overflow: hidden;
		border-bottom: 1px solid var(--border-subtle);
		background: var(--parasol-pane-fill, var(--background));
		font-size: var(--parasol-type-label);
	}
	.dv-heading-path :global(.dv-crumb) {
		min-width: 0;
		max-width: 180px;
		flex: 0 1 auto;
		font-weight: 500;
		color: var(--muted-foreground);
	}
	.dv-heading-path :global(.dv-crumb:hover) {
		color: var(--foreground);
	}
	/* Where you are: not a link, in the text's colour. */
	.dv-heading-path :global(.dv-crumb:disabled) {
		opacity: 1;
		color: var(--foreground);
	}
	.dv-crumb-text {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.dv-heading-path :global(.dv-crumb-sep) {
		flex: none;
		width: var(--parasol-space-3);
		height: var(--parasol-space-3);
		color: var(--subtle-foreground);
	}
	/* The heading's level (Bifocal's badge: 24 by 20, a hairline round it, bold). */
	.dv-crumb-level {
		flex: none;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		min-width: var(--parasol-space-6);
		height: var(--parasol-space-5);
		padding: 0 var(--parasol-space-1);
		border: 1px solid var(--border);
		border-radius: var(--radius-sm);
		font-size: var(--parasol-type-min);
		font-weight: 700;
		line-height: 1;
	}
</style>
