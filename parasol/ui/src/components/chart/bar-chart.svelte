<!--
  A column chart: a value per label (a day, a plan, a country), one series or several stacked or
  side by side. Columns take 60% of their slot, with a 2 px gap between stacked parts and only the
  top end rounded. Pointing at a column, or ← → with the chart focused, dims the others and shows
  a tooltip; a ChartCard's number follows. Values below 0 hang down from a zero line on the same
scale (a diverging chart: sign-ups up, cancellations down), with the axis labeled below 0, at 0
and above; stacked, the parts below 0 stack down and the tooltip's Total is the net. Search words:
bar chart, column chart, histogram, stacked bars, grouped bars, counts, diverging bars, negative
values, gains and losses.

    <BarChart labels={weeks} series={[{ name: 'New', values: a }, { name: 'Returning', values: b }]} stacked />

  For a ranked list with names (top pages, countries) use BarList.
-->
<script lang="ts">
	import { axisRange, barDown, barUp, chartFocus, formatValue, seriesTable, shareTable, shownSeries, STYLE, tickValue, type ChartFormat, type ChartSeries } from './chart-scale.svelte.js'
	import ChartTooltip from './chart-tooltip.svelte'
	import './chart.css'

	let {
		labels,
		series,
		stacked = false,
		format = 'number',
		height = 220,
		label,
	}: {
		/** The labels along the x axis, one per column. */
		labels: string[]
		/** The series: each a `name`, one value per label and an optional `color`. Two or more stand side by side, or stack with `stacked`. A value below 0 draws down from the zero line. */
		series: ChartSeries[]
		/** Stack the series in one column; otherwise they stand side by side. */
		stacked?: boolean
		/** How values read: 'number', 'compact' (1.2K), 'currency', 'percent', 'duration' (seconds as 3m 12s) or your own function. Default: 'number'. */
		format?: ChartFormat
		/** The chart's height in px. Default: 220. */
		height?: number
		/** What the chart shows, for screen readers (default: the series names). */
		label?: string
	} = $props()

	const focus = chartFocus()
	let width = $state(0)
	let at = $state<number | null>(null)

	const n = $derived(labels.length)
	// What a ChartCard's Legend left showing; the columns and the axis are only these.
	const shown = $derived(shownSeries(series, focus))
	shareTable(focus, () => seriesTable('', labels, shown, format))
	const sum = (i: number) => shown.reduce((t, s) => t + (s.values[i] ?? 0), 0)
	/** What column i reaches above 0 and below it: stacked, the parts of each sign added up. */
	const reach = (i: number) => {
		const vs = shown.map((s) => s.values[i] ?? 0)
		const add = (keep: (v: number) => boolean) => vs.filter(keep).reduce((t, v) => t + v, 0)
		return stacked ? [add((v) => v > 0), add((v) => v < 0)] : [Math.max(0, ...vs), Math.min(0, ...vs)]
	}
	const scale = $derived(axisRange(labels.flatMap((_, i) => reach(i))))
	const pl = $derived(Math.max(...scale.ticks.map((t) => tickValue(t, format).length)) * 7.2 + 10)
	const pt = 8
	const pb = 22
	const iw = $derived(Math.max(1, width - pl - 6))
	const ih = $derived(height - pt - pb)
	const slot = $derived(iw / Math.max(1, n))
	const bw = $derived(Math.max(2, slot * STYLE.barShare))
	const h = (v: number) => (v / (scale.max - scale.min || 1)) * ih
	/** The zero line: the plot's bottom unless a value is below 0. */
	const base = $derived(pt + h(scale.max))
	const every = $derived(Math.max(1, Math.ceil(n / Math.max(2, Math.floor(iw / 56)))))

	/**
	 * The rectangles of column i: the index in the shown series, x, y (the edge nearer the top), w, h,
	 * `end` (the part at the column's far end from zero, which gets the rounded corners) and `down`.
	 */
	function parts(i: number) {
		const x0 = pl + i * slot + (slot - bw) / 2
		if (stacked) {
			// Parts above 0 stack up from the zero line and parts below it stack down, each in order.
			const side = (down: boolean) => {
				const filled = shown.map((s, k) => [k, s.values[i] ?? 0] as const).filter(([, v]) => (down ? v < 0 : v > 0))
				let edge = base
				return filled.map(([k, v], j) => {
					const hh = h(Math.abs(v))
					const gap = j ? STYLE.gap : 0
					const y = down ? edge + gap : edge - hh
					edge = down ? edge + hh : y
					return { k, x: x0, y, w: bw, h: Math.max(0, hh - gap), end: j === filled.length - 1, down }
				})
			}
			return [...side(false), ...side(true)]
		}
		const w = (bw - STYLE.gap * (shown.length - 1)) / shown.length
		return shown.map((s, k) => {
			const v = s.values[i] ?? 0
			return { k, x: x0 + k * (w + STYLE.gap), y: v < 0 ? base : base - h(v), w, h: h(Math.abs(v)), end: true, down: v < 0 }
		})
	}
	const shape = (p: ReturnType<typeof parts>[number]) =>
		!p.end ? `M${p.x},${p.y}h${p.w}v${p.h}h${-p.w}Z` : p.down ? barDown(p.x, p.y, p.w, p.h) : barUp(p.x, p.y, p.w, p.h)

	function show(i: number | null) {
		at = i
		focus?.set(i == null ? null : sum(i), i == null ? null : labels[i])
	}
	function move(e: PointerEvent) {
		const r = (e.currentTarget as SVGElement).getBoundingClientRect()
		const i = Math.floor((e.clientX - r.left - pl) / slot)
		show(i >= 0 && i < n ? i : null)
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
			class:parasol-chart-dim={at != null}
			aria-label={label ?? `Bar chart: ${shown.map((s) => s.name).join(', ')}, ${labels[0]} to ${labels[n - 1]}`}
			onpointermove={move}
			onpointerleave={() => show(null)}
			onkeydown={key}
			onblur={() => show(null)}
		>
			{#each scale.ticks as t, k (t)}
				<!-- 0 and the top, and the bottom when a value is below 0. -->
				{#if k === 0 || k === scale.ticks.length - 1 || scale.min !== 0}
					<text class="parasol-chart-tick" x={pl - 8} y={base - h(t) + 3.5} text-anchor="end">{tickValue(t, format)}</text>
				{/if}
			{/each}
			{#each labels as l, i (i)}
				<g class="parasol-chart-mark" class:on={at === i}>
					{#each parts(i) as p (p.k)}
						<path d={shape(p)} fill={shown[p.k].color} />
					{/each}
				</g>
				{#if i % every === 0}<text class="parasol-chart-tick" x={pl + i * slot + slot / 2} y={height - 6} text-anchor="middle">{l}</text>{/if}
			{/each}
			<line class="parasol-chart-base" x1={pl} x2={pl + iw} y1={Math.round(base) + 0.5} y2={Math.round(base) + 0.5} />
		</svg>
		{#if at != null}
			<ChartTooltip
				x={pl + at * slot + slot / 2}
				y={base - h(reach(at)[0])}
				{width}
				title={labels[at]}
				rows={[
					...shown.map((s) => ({ name: s.name, color: s.color, value: formatValue(s.values[at!] ?? 0, format) })).reverse(),
					...(stacked && shown.length > 1 ? [{ name: 'Total', value: formatValue(sum(at), format) }] : []),
				]}
			/>
		{/if}
	{/if}
</div>
