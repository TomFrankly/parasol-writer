<!--
  A labelled group of SidebarItems. In a rail the label hides and a rail divider (the kit Separator, rule 44) takes its place; the first section has none;
  with `hideInRail` the whole section goes (a long list of rows without icons).
  `collapsible` makes the label a button that folds the section away, as Notion's and Finder's
  sidebar sections do: a chevron right after the label shows on hover (and while folded, so a
  folded section says so). Bind `open` to keep it across visits.

    <SidebarSection label="Folders" collapsible bind:open={foldersOpen}>…</SidebarSection>
-->
<script lang="ts">
	import type { Snippet } from 'svelte'
	import { Separator } from '../components/separator'
	import { getSidebarMode } from './sidebar'
	import ParasolIcon from '../icon.svelte'

	let { label, hideInRail = false, collapsible = false, open = $bindable(true), children }: {
		/** The group's heading; hidden in a rail, where a divider takes its place. */
		label?: string
		/** Leaves the whole section out of a rail (a long list of rows without icons). */
		hideInRail?: boolean
		/** The label folds the section away and back (a chevron after it on hover). */
		collapsible?: boolean
		/** Whether a collapsible section's rows show. */
		open?: boolean
		/** The section's SidebarItems. */
		children?: Snippet
	} = $props()

	const mode = getSidebarMode()
	const id = `parasol-sidebar-section-${Math.random().toString(36).slice(2, 8)}`
</script>

{#if !(hideInRail && mode() === 'rail')}
<div class="parasol-sidebar-section" role="group" aria-label={label && mode() === 'rail' ? label : undefined} aria-labelledby={label && mode() !== 'rail' ? id : undefined}>
	{#if label && mode() === 'rail'}
		<Separator variant="rail" class="parasol-sidebar-rail-rule" />
	{:else if label && collapsible}
		<button type="button" class="parasol-sidebar-label parasol-sidebar-fold parasol-focus" {id} aria-expanded={open} onclick={() => (open = !open)} data-testid="sidebar-fold"
			>{label}<ParasolIcon name="lucide:chevron-down" class="parasol-sidebar-fold-icon size-3" /></button
		>
	{:else if label}
		<div class="parasol-sidebar-label" {id}>{label}</div>
	{/if}
	{#if open || !collapsible || mode() === 'rail'}
		<ul class="parasol-sidebar-items">
			{@render children?.()}
		</ul>
	{/if}
</div>
{/if}

<style>
	.parasol-sidebar-section {
		display: flex;
		flex-direction: column;
		gap: 2px;
	}
	/* A heading, not a row (as the Claude app, Mintlify and Vercel's docs draw theirs): one
	   caption line, lighter than the rows (subtle, where they're muted), starting where their text
	   does (the row's own 0.5rem). The space sits above it, setting the section off from the last
	   row of the one before; under it, only a little, so it belongs to its own rows. */
	.parasol-sidebar-label {
		margin-top: var(--parasol-space-2);
		padding: var(--parasol-space-1) var(--parasol-space-2);
		font-size: var(--parasol-type-caption);
		line-height: var(--parasol-leading-caption);
		font-weight: 500;
		color: var(--subtle-foreground);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	/* A label that folds its section: the label's look, a button's behavior, the chevron just after the words. */
	.parasol-sidebar-fold {
		display: flex;
		align-items: center;
		gap: var(--parasol-space-1);
		width: 100%;
		border: 0;
		background: none;
		text-align: start;
		cursor: pointer;
		border-radius: var(--parasol-radius-4);
		&:hover {
			color: var(--muted-foreground);
		}
	}
	.parasol-sidebar-fold :global(.parasol-sidebar-fold-icon) {
		flex: none;
		opacity: 0;
		transition:
			opacity var(--parasol-duration-fast),
			rotate var(--parasol-duration-fast);
	}
	.parasol-sidebar-fold:is(:hover, :focus-visible) :global(.parasol-sidebar-fold-icon),
	.parasol-sidebar-fold[aria-expanded='false'] :global(.parasol-sidebar-fold-icon) {
		opacity: 1;
	}
	.parasol-sidebar-fold[aria-expanded='false'] :global(.parasol-sidebar-fold-icon) {
		rotate: -90deg;
	}
	/* The first section has nothing above it to set off from. */
	:global(.parasol-sidebar-body) > .parasol-sidebar-section:first-child > .parasol-sidebar-label {
		margin-top: 0;
	}
	/* A rail's divider: the body's gap sits above it, so the same space goes below (the section's own
	   gap between rows is smaller). The first section has nothing above to divide from. */
	.parasol-sidebar-section > :global(.parasol-sidebar-rail-rule) {
		margin-bottom: calc(var(--parasol-inset) - 2px);
	}
	:global(.parasol-sidebar-body > :first-child) > :global(.parasol-sidebar-rail-rule) {
		display: none;
	}
	.parasol-sidebar-items {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 1px;
	}
</style>
