<!--
  A stacked area chart: how a whole splits into parts over the same labels, each series stacked on
  the ones before it, each band a soft gradient with a 2 px line on top. Pointing at it, or ← →
  with it focused, shows a crosshair and a tooltip with every part and the total; a ChartCard's
  number follows the total. Search words: stacked area, area graph, composition over time, share.

    <AreaChart labels={months} series={[{ name: 'Organic', values: a }, { name: 'Paid', values: b }]} />

  For one or two lines to compare use LineChart; for exact counts per bucket, BarChart.
-->
<script lang="ts">
	import { chartFocus, chartId, formatValue, linePath, seriesTable, shareTable, shownSeries, STYLE, ticks, type ChartFormat, type ChartSeries } from './chart-scale.svelte.js'
	import ChartTooltip from './chart-tooltip.svelte'
	import './chart.css'

	let {
		labels,
		series,
		format = 'number',
		height = 220,
		label,
	}: {
		/** The labels along the x axis, one per value (days, months). */
		labels: string[]
		/** The parts, stacked in order: each a `name`, one value per label and an optional `color`. */
		series: ChartSeries[]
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

	const n = $derived(labels.length)
	// What a ChartCard's Legend left showing; the stack and the axis are only these.
	const shown = $derived(shownSeries(series, focus))
	shareTable(focus, () => seriesTable('', labels, shown, format))
	/** Running totals: stack[s][i] is the top of series s at label i. */
	const stack = $derived.by(() => {
		const out: number[][] = []
		shown.forEach((s, k) => out.push(labels.map((_, i) => (k ? out[k - 1][i] : 0) + (s.values[i] ?? 0))))
		return out
	})
	const totals = $derived(stack[stack.length - 1] ?? [])
	const scale = $derived(ticks(Math.max(1, ...totals), 2))
	const pl = $derived(Math.max(...scale.ticks.map((t) => formatValue(t, format, true).length)) * 7.2 + 10)
	const pt = 8
	const pb = 22
	const iw = $derived(Math.max(1, width - pl - 6))
	const ih = $derived(height - pt - pb)
	const x = (i: number) => pl + (n < 2 ? iw / 2 : (i / (n - 1)) * iw)
	const y = (v: number) => pt + ih - (v / scale.top) * ih
	const every = $derived(Math.max(1, Math.ceil(n / Math.max(2, Math.floor(iw / 70)))))

	function band(k: number) {
		const top = stack[k].map((v, i) => [x(i), y(v)] as [number, number])
		const bottom = labels.map((_, i) => [x(i), y(k ? stack[k - 1][i] : 0)] as [number, number]).reverse()
		return `${linePath(top)}${bottom.map(([a, b]) => `L${a.toFixed(1)},${b.toFixed(1)}`).join('')}Z`
	}
	function show(i: number | null) {
		at = i
		focus?.set(i == null ? null : totals[i], i == null ? null : labels[i])
	}
	function move(e: PointerEvent) {
		const r = (e.currentTarget as SVGElement).getBoundingClientRect()
		show(Math.max(0, Math.min(n - 1, Math.round(((e.clientX - r.left - pl) / iw) * (n - 1)))))
	}
	function key(e: KeyboardEvent) {
		if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
		e.preventDefault()
		const d = e.key === 'ArrowLeft' ? -1 : 1
		show(Math.max(0, Math.min(n - 1, (at ?? (d < 0 ? n : -1)) + d)))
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
			aria-label={label ?? `Stacked area chart: ${shown.map((s) => s.name).join(', ')}, ${labels[0]} to ${labels[n - 1]}`}
			onpointermove={move}
			onpointerleave={() => show(null)}
			onkeydown={key}
			onblur={() => show(null)}
		>
			<defs>
				{#each shown as s (s.index)}
					<linearGradient id="{id}-{s.index}" x1="0" y1="0" x2="0" y2="1">
						<stop offset="0" stop-color={s.color} stop-opacity="0.42" />
						<stop offset="1" stop-color={s.color} stop-opacity="0.12" />
					</linearGradient>
				{/each}
			</defs>
			<text class="parasol-chart-tick" x={pl - 8} y={y(0) + 3.5} text-anchor="end">{formatValue(0, format, true)}</text>
			<text class="parasol-chart-tick" x={pl - 8} y={y(scale.top) + 3.5} text-anchor="end">{formatValue(scale.top, format, true)}</text>
			{#each labels as l, i (i)}
				{#if i % every === 0}<text class="parasol-chart-tick" x={x(i)} y={height - 6} text-anchor={i === 0 ? 'start' : 'middle'}>{l}</text>{/if}
			{/each}
			{#each shown as s, k (s.index)}
				<path d={band(k)} fill="url(#{id}-{s.index})" />
				<path class="parasol-chart-line" d={linePath(stack[k].map((v, i) => [x(i), y(v)]))} stroke={s.color} stroke-width={STYLE.line} />
			{/each}
			<line class="parasol-chart-base" x1={pl} x2={pl + iw} y1={pt + ih + 0.5} y2={pt + ih + 0.5} />
			{#if at != null}
				<line class="parasol-chart-crosshair" x1={x(at)} x2={x(at)} y1={pt} y2={pt + ih} />
				{#each shown as s, k (s.index)}
					<circle class="parasol-chart-dot" cx={x(at)} cy={y(stack[k][at])} r="4" fill={s.color} />
				{/each}
			{/if}
		</svg>
		{#if at != null}
			<ChartTooltip
				x={x(at)}
				y={y(totals[at])}
				{width}
				title={labels[at]}
				rows={[
					...shown.map((s) => ({ name: s.name, color: s.color, value: formatValue(s.values[at!] ?? 0, format) })).reverse(),
					{ name: 'Total', value: formatValue(totals[at], format) },
				]}
			/>
		{/if}
	{/if}
</div>
