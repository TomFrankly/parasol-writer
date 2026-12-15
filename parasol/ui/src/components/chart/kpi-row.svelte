<!--
  A row of headline numbers, each with its label, change and an optional sparkline: the top of a
  dashboard. Tiles share one hairline card, split by hairlines, and wrap to two columns when the
  row is narrow. Tiles can be links or buttons (`href`, `onselect`), say to the list behind a count.
  Search words: KPI row, stats, stat tiles, scorecard, metrics strip, summary.

    <KpiRow items={[{ label: 'Visitors', value: 32956, delta: 8.4, values: trend }, …]} />
-->
<script lang="ts">
	import type { ChartFormat, KpiItem } from './chart-scale.svelte.js'
	import Metric from './metric.svelte'
	import Delta from './delta.svelte'
	import Sparkline from './sparkline.svelte'
	import { appHref } from '../value/fit.js'

	let {
		items,
		onselect,
	}: {
		/** The tiles, in order: each a `label`, a `value`, and optionally its `format`, `delta`, sparkline `values` and `href`. */
		items: KpiItem[]
		/** Makes every tile without an `href` a button that hands back its item. */
		onselect?: (item: KpiItem) => void
	} = $props()
</script>

{#snippet tile(it: KpiItem)}
	<span class="parasol-kpi-label">{it.label}</span>
	<span class="parasol-kpi-num">
		<Metric value={it.value} format={it.format} size="sm" follow={false} />
		{#if it.delta != null}<Delta value={it.delta} better={it.better} />{/if}
	</span>
	{#if it.values?.length}<Sparkline values={it.values} color={it.color} height={28} />{/if}
{/snippet}

<ul class="parasol-kpi-row" aria-label="Key numbers">
	{#each items as it (it.label)}
		<li class="parasol-kpi-cell">
			{#if it.href && appHref(it.href)}
				<a class="parasol-kpi" href={appHref(it.href)} aria-current={it.current ? 'page' : undefined}>{@render tile(it)}</a>
			{:else if onselect}
				<button type="button" class="parasol-kpi" aria-pressed={it.current ?? undefined} onclick={() => onselect(it)}>{@render tile(it)}</button>
			{:else}
				<div class="parasol-kpi">{@render tile(it)}</div>
			{/if}
		</li>
	{/each}
</ul>

<style>
	.parasol-kpi-row {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(10rem, 1fr));
		margin: 0;
		padding: 0;
		list-style: none;
		border: 1px solid var(--border);
		border-radius: var(--radius);
		background: var(--card, var(--background));
		overflow: hidden;
	}
	.parasol-kpi-cell {
		display: flex;
		min-width: 0;
		/* Hairlines between tiles, whichever way they wrap. */
		box-shadow:
			-1px 0 0 var(--border),
			0 -1px 0 var(--border);
	}
	.parasol-kpi {
		flex: 1;
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
		min-width: 0;
		padding: 0.875rem 1rem;
		border: 0;
		background: none;
		color: inherit;
		font: inherit;
		text-align: start;
		text-decoration: none;
	}
	a.parasol-kpi,
	button.parasol-kpi {
		cursor: pointer;
	}
	a.parasol-kpi:hover,
	button.parasol-kpi:hover,
	.parasol-kpi[aria-current='page'],
	.parasol-kpi[aria-pressed='true'] {
		background: var(--accent);
	}
	a.parasol-kpi:focus-visible,
	button.parasol-kpi:focus-visible {
		outline: var(--parasol-focus-ring-width) solid var(--parasol-focus-ring-color);
		/* Inside the tile: the row clips its corners. */
		outline-offset: calc(-1 * var(--parasol-focus-ring-width));
	}
	.parasol-kpi-label {
		font-size: var(--parasol-type-label, 0.75rem);
		color: var(--muted-foreground);
	}
	.parasol-kpi-num {
		display: flex;
		align-items: baseline;
		gap: 0.5rem;
	}
</style>
