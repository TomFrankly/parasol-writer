<!--
  The frame every chart sits in (Chart styles 4 · Soft gradient): a hairline card with the title,
  an optional sub line, a control on the right (a SegmentedControl or Select for the period), then
  an optional Metric with its Delta, the Legend, and the chart. While a mark inside is focused
  (pointer or keyboard), the Metric shows that mark's value and the sub line its name. The Legend's
  keys hide and show their series, and the chart rescales to what is left. A table button beside the
  control shows the chart's numbers as a table in the chart's place (`table={false}` leaves it
  out). Search words: chart card, KPI card, dashboard tile, widget, panel, data table, show as table.

    <ChartCard title="Visitors" description="Nov 1 – Nov 30" value={32956} delta={8.4}
      legend={[{ name: 'This period' }, { name: 'Previous period', color: 'var(--parasol-chart-compare)' }]}>
      <LineChart labels={days} series={[thisPeriod, previous]} compare />
    </ChartCard>
-->
<script lang="ts">
	import type { Snippet } from 'svelte'
	import { cn } from '../../utils.js'
	import { Toggle } from '../toggle'
	import ParasolIcon from '../../icon.svelte'
	import { shellTooltip } from '../../desktop/shellTooltip.svelte'
	import { ChartFocus, provideChartFocus, type ChartFormat } from './chart-scale.svelte.js'
	import Metric from './metric.svelte'
	import Delta from './delta.svelte'
	import Legend from './legend.svelte'

	let {
		title,
		description,
		control,
		value,
		format = 'number',
		delta,
		better = 'up',
		legend,
		table = true,
		children,
		class: className,
	}: {
		/** The card's title, top left. */
		title: string
		/** The sub line under the title (a date range); while a mark is focused it shows that mark's name instead. */
		description?: string
		/** Right of the title: the period switcher or a Select. */
		control?: Snippet
		/** The headline number. */
		value?: number
		/** How the headline `value` reads: 'number', 'compact', 'currency', 'percent', 'duration' or your own function. Default: 'number'. */
		format?: ChartFormat
		/** Change in percent beside the number. */
		delta?: number
		/** Which way `delta` is good: `down` for a measure where less is better (errors, churn), so a fall shows green. Default: 'up'. */
		better?: 'up' | 'down'
		/** Series keys, named as the series are; pass them for any chart with two or more series. */
		legend?: { name: string; color?: string }[]
		/** The button that shows the chart's numbers as a table (default on, when the chart gives its numbers). */
		table?: boolean
		/** The chart, drawn under the number and legend. */
		children: Snippet
		/** Classes added to the card. */
		class?: string
	} = $props()

	const focus = provideChartFocus(new ChartFocus())
	let asTable = $state(false)
	let body = $state<HTMLElement | null>(null)
	/** The chart's height when the table took its place, so the card keeps its size. */
	let tableHeight = $state(0)
	const canTable = $derived(table && !!focus.table)
	const showTable = $derived(asTable && canTable)

	function flip(on: boolean) {
		if (on) tableHeight = body?.offsetHeight ?? 0
		asTable = on
	}
</script>

<section class={cn('parasol-chart-card', className)} aria-label={title}>
	<header class="parasol-chart-card-head">
		<div class="min-w-0">
			<h3 class="parasol-chart-card-title">{title}</h3>
			{#if description || focus.label}
				<p class="parasol-chart-card-sub">{focus.label ?? description}</p>
			{/if}
		</div>
		{#if control || canTable}
			<div class="parasol-chart-card-tools">
				{#if control}{@render control()}{/if}
				{#if canTable}
					<Toggle size="sm" class="px-0 text-muted-foreground" aria-label="Show as table" pressed={asTable} onPressedChange={flip} {@attach shellTooltip('Show as table')}>
						<ParasolIcon name="lucide:table-2" />
					</Toggle>
				{/if}
			</div>
		{/if}
	</header>
	{#if value != null}
		<div class="parasol-chart-card-num">
			<Metric {value} {format} />
			{#if delta != null}<Delta value={delta} {better} />{/if}
		</div>
	{/if}
	{#if legend?.length}<Legend items={legend} />{/if}
	<!-- The chart stays mounted under the table: it is what gives the table its numbers. -->
	<div class="parasol-chart-card-body" bind:this={body} hidden={showTable}>{@render children()}</div>
	{#if showTable && focus.table}
		<div class="parasol-chart-card-table" style:height={tableHeight ? `${tableHeight}px` : undefined}>
			<table>
				<thead>
					<tr>
						{#each focus.table.head as h, i (i)}<th scope="col">{h}</th>{/each}
					</tr>
				</thead>
				<tbody>
					{#each focus.table.rows as row, r (r)}
						<tr>
							{#each row as cell, i (i)}
								{#if i === 0}<th scope="row">{cell}</th>{:else}<td>{cell}</td>{/if}
							{/each}
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	{/if}
</section>

<style>
	.parasol-chart-card {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
		min-width: 0;
		padding: 1rem;
		border: 1px solid var(--border);
		border-radius: var(--radius);
		background: var(--card, var(--background));
		container-type: inline-size;
	}
	.parasol-chart-card-head {
		display: flex;
		align-items: flex-start;
		gap: 0.75rem;
	}
	.parasol-chart-card-tools {
		display: flex;
		align-items: center;
		gap: 0.25rem;
		flex-shrink: 0;
		margin-inline-start: auto;
	}
	.parasol-chart-card-title {
		margin: 0;
		font-size: var(--parasol-type-body, 0.8125rem);
		font-weight: 500;
		color: var(--foreground);
	}
	.parasol-chart-card-sub {
		margin: 0.0625rem 0 0;
		font-size: var(--parasol-type-label, 0.75rem);
		color: var(--muted-foreground);
	}
	.parasol-chart-card-num {
		display: flex;
		align-items: baseline;
		gap: 0.5rem;
	}
	.parasol-chart-card-body {
		min-width: 0;
		margin-top: 0.125rem;
	}
	.parasol-chart-card-table {
		min-height: 6rem;
		margin-top: 0.125rem;
		overflow: auto;
		overscroll-behavior: none;
		font-size: var(--parasol-type-label, 0.75rem);
		font-variant-numeric: tabular-nums;
	}
	.parasol-chart-card-table table {
		width: 100%;
		border-collapse: collapse;
	}
	.parasol-chart-card-table th,
	.parasol-chart-card-table td {
		padding: 0.25rem 0.5rem;
		border-bottom: 1px solid var(--border);
		text-align: end;
		white-space: nowrap;
	}
	.parasol-chart-card-table th:first-child {
		padding-inline-start: 0;
		text-align: start;
	}
	.parasol-chart-card-table td:last-child,
	.parasol-chart-card-table th:last-child {
		padding-inline-end: 0;
	}
	.parasol-chart-card-table thead th {
		position: sticky;
		top: 0;
		background: var(--card, var(--background));
		font-weight: 500;
		color: var(--muted-foreground);
	}
	.parasol-chart-card-table tbody th {
		font-weight: 400;
		color: var(--muted-foreground);
	}
	.parasol-chart-card-table td {
		color: var(--foreground);
	}
</style>
