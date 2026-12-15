<!--
  A labelled group of SidebarItems. In a rail the label hides and a rail divider (the kit Separator, rule 44) takes its place; the first section has none;
  with `hideInRail` the whole section goes (a long list of rows without icons).
-->
<script lang="ts">
	import type { Snippet } from 'svelte'
	import { Separator } from '../components/separator'
	import { getSidebarMode } from './sidebar'

	let { label, hideInRail = false, children }: {
		/** The group's heading; hidden in a rail, where a divider takes its place. */
		label?: string
		/** Leaves the whole section out of a rail (a long list of rows without icons). */
		hideInRail?: boolean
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
	{:else if label}
		<div class="parasol-sidebar-label" {id}>{label}</div>
	{/if}
	<ul class="parasol-sidebar-items">
		{@render children?.()}
	</ul>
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
		/* Its text starts where the rows' icons do (SidebarItem's 0.75rem inset). */
		padding: var(--parasol-space-1) 0.75rem;
		font-size: var(--parasol-type-caption);
		line-height: var(--parasol-leading-caption);
		font-weight: 500;
		color: var(--subtle-foreground);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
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
