<!--
  A line chart: one or more series over the same labels (days, months). The first series gets a
  soft gradient underneath; with `compare` the last series is a previous period, drawn as a dashed
  ink line. Pointing at the plot, or ← → with it focused, shows a crosshair with a dot on every
  series and a tooltip, and a ChartCard's number follows. No gridlines: a baseline, and the axis
  labelled at 0 and its top. Search words: line graph, trend, time series, over time, comparison.

    <LineChart labels={days} series={[{ name: 'This period', values }, { name: 'Previous', values: prev }]} compare />

  For parts of a whole over time use AreaChart; for counts per bucket, BarChart.
-->
<script lang="ts">
	import { chartFocus, chartId, formatValue, linePath, seriesColor, seriesTable, shareTable, shownSeries, STYLE, ticks, type ChartFormat, type ChartSeries } from './chart-scale.svelte.js'
	import ChartTooltip from './chart-tooltip.svelte'
	import './chart.css'

	let {
		labels,
		series,
		compare = false,
		fill = true,
		format = 'number',
		height = 220,
		label,
	}: {
		/** The labels along the x axis, one per value (days, months). */
		labels: string[]
		/** The lines: each a `name`, one value per label and an optional `color`. */
		series: ChartSeries[]
		/** The last series is a comparison (a previous period): dashed, in ink. */
		compare?: boolean
		/** A gradient under the first series. */
		fill?: boolean
		/** How values read: 'number', 'compact' (1.2K), 'currency', 'percent', 'duration' (seconds as 3m 12s) or your own function. Default: 'number'. */
		format?: ChartFormat
		/** The chart's height in px. Default: 220. */
		height?: number
		/** What the chart shows, for screen readers (default: the series names). */
		label?: string
	} = $props()

	const focus = chartFocus()
	const id = chartId()
	let width = $state(0)
	let at = $state<number | null>(null)

	const isCompare = (i: number) => compare && i === series.length - 1
	const colorOf = (i: number) => (isCompare(i) ? 'var(--parasol-chart-compare)' : seriesColor(i, series[i].color))
	// What a ChartCard's Legend left showing; the axis fits only these.
	const shown = $derived(shownSeries(series, focus, colorOf))
	const scale = $derived(ticks(Math.max(1, ...shown.flatMap((s) => s.values)), 2))
	shareTable(focus, () => seriesTable('', labels, shown, format))
	const pl = $derived(Math.max(...scale.ticks.map((t) => formatValue(t, format, true).length)) * 7.2 + 10)
	const pt = 8
	const pb = 22
	const iw = $derived(Math.max(1, width - pl - 6))
	const ih = $derived(height - pt - pb)
	const n = $derived(labels.length)
	const x = (i: number) => pl + (n < 2 ? iw / 2 : (i / (n - 1)) * iw)
	const y = (v: number) => pt + ih - (v / scale.top) * ih
	const every = $derived(Math.max(1, Math.ceil(n / Math.max(2, Math.floor(iw / 70)))))

	function show(i: number | null) {
		at = i
		focus?.set(i == null ? null : shown[0].values[i], i == null ? null : labels[i])
	}
	function move(e: PointerEvent) {
		const r = (e.currentTarget as SVGElement).getBoundingClientRect()
		const i = Math.round(((e.clientX - r.left - pl) / iw) * (n - 1))
		show(Math.max(0, Math.min(n - 1, i)))
	}
	function key(e: KeyboardEvent) {
		if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
		e.preventDefault()
		show(Math.max(0, Math.min(n - 1, (at ?? (e.key === 'ArrowLeft' ? n : -1)) + (e.key === 'ArrowLeft' ? -1 : 1))))
	}
</script>

<div class="parasol-chart" bind:clientWidth={width}>
	{#if width}
		<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions (a chart is an image you can step through with ← →) -->
		<svg
			{width}
			{height}
			role="img"
			tabindex="0"
			aria-label={label ?? `Line chart: ${shown.map((s) => s.name).join(', ')}, ${labels[0]} to ${labels[n - 1]}`}
			onpointermove={move}
			onpointerleave={() => show(null)}
			onkeydown={key}
			onblur={() => show(null)}
		>
			<defs>
				<linearGradient {id} x1="0" y1="0" x2="0" y2="1">
					<stop offset="0" stop-color={shown[0]?.color} stop-opacity="0.34" />
					<stop offset="1" stop-color={shown[0]?.color} stop-opacity="0" />
				</linearGradient>
			</defs>
			{#each scale.ticks as t, k (t)}
				{#if k === 0 || k === scale.ticks.length - 1}
					<text class="parasol-chart-tick" x={pl - 8} y={y(t) + 3.5} text-anchor="end">{formatValue(t, format, true)}</text>
				{/if}
			{/each}
			<line class="parasol-chart-base" x1={pl} x2={pl + iw} y1={pt + ih + 0.5} y2={pt + ih + 0.5} />
			{#each labels as l, i (i)}
				{#if i % every === 0}<text class="parasol-chart-tick" x={x(i)} y={height - 6} text-anchor={i === 0 ? 'start' : 'middle'}>{l}</text>{/if}
			{/each}
			{#if fill && shown[0] && !isCompare(shown[0].index)}
				<path d="{linePath(shown[0].values.map((v, i) => [x(i), y(v)]))}L{x(n - 1)},{y(0)}L{x(0)},{y(0)}Z" fill="url(#{id})" />
			{/if}
			{#each [...shown].reverse() as s (s.index)}
				<path
					class="parasol-chart-line"
					class:dashed={isCompare(s.index)}
					d={linePath(s.values.map((v, i) => [x(i), y(v)]))}
					stroke={s.color}
					stroke-width={isCompare(s.index) ? 1.5 : STYLE.line}
				/>
			{/each}
			{#if at != null}
				<line class="parasol-chart-crosshair" x1={x(at)} x2={x(at)} y1={pt} y2={pt + ih} />
				{#each shown as s (s.index)}
					<circle class="parasol-chart-dot" cx={x(at)} cy={y(s.values[at])} r="4" fill={s.color} />
				{/each}
			{/if}
		</svg>
		{#if at != null}
			<ChartTooltip
				x={x(at)}
				y={Math.min(...shown.map((s) => y(s.values[at!])))}
				{width}
				title={labels[at]}
				rows={shown.map((s) => ({ name: s.name, color: s.color, value: formatValue(s.values[at!], format) }))}
			/>
		{/if}
	{/if}
</div>
