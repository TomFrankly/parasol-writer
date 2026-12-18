<!--
  What a tabbed page layout puts under a row page's properties (ItemPage's `body`): the page's tabs
  (PageTabs), then the tab showing. The Content tab is the page's own text, flowing on in the
  page's column (the host passes ItemPage `bodyFlows` for it); a relation tab is a data view at the
  column's width (on the sheet in Paper mode) that fills the pane and scrolls inside itself (the app draws it, `relation`,
  usually RelationTab). `bar` replaces the tabs (Customize layout's own). The tabs keep their place as you switch (rule 93).
  With the page's Full width views (PageShell `afterWide`) the view spans the pane, the tabs still
  at the text's width.
-->
<script lang="ts">
	import type { Snippet } from 'svelte'
	import PageTabs from './PageTabs.svelte'
	import type { ShownTab } from './layout'

	let {
		tabs,
		value,
		onchange,
		notes,
		relation,
		count,
		end,
		bar,
	}: {
		/** The tabs to show, in order: Content and each relation shown as a tab. */
		tabs: ShownTab[]
		/** The tab showing. */
		value: string
		/** Gets the id of the tab picked. */
		onchange: (id: string) => void
		/** The page's editor (ItemPage hands it to its body). */
		notes: Snippet
		/** A relation tab's view. */
		relation: Snippet<[ShownTab]>
		/** A number after a tab's name (a relation's related rows): null while it isn't known yet, undefined for none (PageTabs). */
		count?: (tab: ShownTab) => number | null | undefined
		/** Drawn after the tabs (the app's own buttons). */
		end?: Snippet
		/** Drawn in place of the tabs (LayoutTabsBar, while the layout is being customized). */
		bar?: Snippet
	} = $props()

	const tab = $derived(tabs.find((t) => t.id === value) ?? tabs[0])
</script>

{#snippet strip()}
	<div class="dv-tabs-row">{#if bar}{@render bar()}{:else}<PageTabs {tabs} {value} {onchange} {count} {end} />{/if}</div>
{/snippet}

<!-- One place for the tabs on every tab, so they stay the same element (and keep their state) as you switch. -->
<div class={tab?.kind === 'relation' ? 'dv-tabs-column' : 'dv-tabs-flow'}>{@render strip()}</div>
{#if tab?.kind === 'relation'}
	<div class="dv-tab-view" data-testid="page-tab-view">{#key tab.id}{@render relation(tab)}{/key}</div>
{:else}
	<div class="dv-tab-content" data-toc-content data-testid="page-tab-content">{@render notes()}</div>
{/if}

<style>
	/* A relation tab's body is the page column's last part (PageShell's host body), so the tabs
	   are in the column on every tab and line up with the title and properties. */
	.dv-tabs-column {
		flex: none;
		min-width: 0;
	}
	/* On the Content tab the tabs flow in the page's column as it is. */
	.dv-tabs-flow {
		display: contents;
	}
	/* A quiet tab's fill has padding: pulled out by it, its icon lines up with the property icons above. */
	.dv-tabs-row {
		display: flex;
		min-width: 0;
		margin-inline-start: calc(-1 * var(--parasol-space-2));
		/* No line under the tabs (rule 114): the picked tab's fill marks it, and a relation tab's
		   view brings its own toolbar line. */
		padding-bottom: var(--parasol-space-2);
	}
	.dv-tab-view {
		display: flex;
		flex-direction: column;
		flex: 1;
		min-height: 0;
	}
	/* The page's Full width views (PageShell's `afterWide`): the view goes out to the pane's side
	   room, centered on the column (which is centered in the pane), never narrower than the column;
	   the tabs above it stay at the text's width. */
	:global(.dv-host-body.wide) > .dv-tab-view {
		align-self: center;
		width: max(100%, calc(100cqi - 2 * var(--dv-column-pad)));
	}
	/* With the tabs row's own padding, the column's gap (--parasol-space-5) again: tabs to text is
	   the same room as title to text. */
	.dv-tab-content {
		flex: 1;
		padding-top: var(--parasol-space-3);
		padding-bottom: calc(2 * var(--parasol-space-8));
	}
</style>
