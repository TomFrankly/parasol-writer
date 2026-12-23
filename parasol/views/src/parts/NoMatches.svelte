<!--
  What a layout shows in place of its rows when there are none to show. A source with no rows says
  "No rows yet." A view its search or filter emptied names what did it and offers the way back
  (Clear search, Clear filters), as Notion and Linear do: "No results for “zzz”". It goes above the
  layout's New row, so the reason is read first. A view whose scope lets no row in
  (ViewConfig.scope) isn't empty because of anything its reader did: where rows can be added the
  layout draws its Add row instead (vm.empty, design rule 91), so this says "Nothing here yet."
  only where they can't, and offers no Clear. Table, List and Gallery share it.
-->
<script lang="ts">
	import { Button } from '@parasolui/ui/button'
	import type { ViewModel } from '../view-model.svelte'
	import { canClearFilters, clearFilters, filterRules, ruleApplies } from '../core/view'
	import { quiet } from './button-looks'

	let { vm }: { vm: ViewModel } = $props()

	const q = $derived(vm.view.search.trim())
	/** A rule still waiting for its value filters nothing, so it isn't named here. A quick filter's value is a rule like any other. */
	const filtered = $derived(filterRules(vm.view).some((r) => ruleApplies(r, vm.source.fields, vm.kinds)))
	/** Nothing is in the view's scope: the reader's filter and search have nothing to answer for. */
	const unscoped = $derived(vm.result.inScope === 0)
	/** The source has rows, or none came back because of the search or filters it ran itself (`narrowed`). */
	const some = $derived(!!vm.source.rows.length || vm.narrowed)
	const text = $derived(
		!some ? `No ${vm.words.rows} yet.` : unscoped ? 'Nothing here yet.' : q ? `No results for “${q}”${filtered ? ' with these filters' : ''}.` : filtered ? `No ${vm.words.rows} match these filters.` : `No ${vm.words.rows} match this view.`,
	)
</script>

<span class="dv-no-matches" data-testid="no-matches">
	<span>{text}</span>
	{#if some && !unscoped && (q || filtered)}
		<span class="dv-no-matches-actions">
			{#if q}<Button variant="ghost" size="sm" class={quiet} onclick={() => (vm.view.search = '')} data-testid="no-matches-clear-search">Clear search</Button>{/if}
			{#if filtered && canClearFilters(vm.view)}<Button variant="ghost" size="sm" class={quiet} onclick={() => clearFilters(vm.view)} data-testid="no-matches-clear-filters">Clear filters</Button>{/if}
		</span>
	{/if}
</span>

<style>
	.dv-no-matches {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: var(--parasol-space-1);
	}
	/* The buttons' text lines up with the message's: their padding hangs out to the start. */
	.dv-no-matches-actions {
		display: flex;
		gap: var(--parasol-space-1);
		margin-inline-start: calc(-1 * var(--parasol-space-2));
	}
</style>
