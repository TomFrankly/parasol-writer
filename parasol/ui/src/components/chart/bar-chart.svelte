<!--
  A column chart: a value per label (a day, a plan, a country), one series or several stacked or
  side by side. Columns take 60% of their slot, with a 2 px gap between stacked parts and only the
  top end rounded. Pointing at a column, or ← → with the chart focused, dims the others and shows
  a tooltip; a ChartCard's number follows. Search words: bar chart, column chart, histogram,
  stacked bars, grouped bars, counts.

    <BarChart labels={weeks} series={[{ name: 'New', values: a }, { name: 'Returning', values: b }]} stacked />

  For a ranked list with names (top pages, countries) use BarList.
-->
<script lang="ts">
	import { barUp, chartFocus, formatValue, seriesTable, shareTable, shownSeries, STYLE, ticks, type ChartFormat, type ChartSeries } from './chart-scale.svelte.js'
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
		/** The series: each a `name`, one value per label and an optional `color`. Two or more stand side by side, or stack with `stacked`. */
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
	const max = $derived(Math.max(1, ...labels.map((_, i) => (stacked ? sum(i) : Math.max(...shown.map((s) => s.values[i] ?? 0))))))
	const scale = $derived(ticks(max, 2))
	const pl = $derived(Math.max(...scale.ticks.map((t) => formatValue(t, format, true).length)) * 7.2 + 10)
	const pt = 8
	const pb = 22
	const iw = $derived(Math.max(1, width - pl - 6))
	const ih = $derived(height - pt - pb)
	const slot = $derived(iw / Math.max(1, n))
	const bw = $derived(Math.max(2, slot * STYLE.barShare))
	const h = (v: number) => (v / scale.top) * ih
	const base = $derived(pt + ih)
	const every = $derived(Math.max(1, Math.ceil(n / Math.max(2, Math.floor(iw / 56)))))

	/** The rectangles of column i: [index in the shown series, x, y, w, h, top?]. */
	function parts(i: number) {
		const x0 = pl + i * slot + (slot - bw) / 2
		if (stacked) {
			let y = base
			const filled = shown.map((s, k) => [k, s.values[i] ?? 0] as const).filter(([, v]) => v > 0)
			return filled.map(([k, v], j) => {
				const hh = h(v)
				const gap = j ? STYLE.gap : 0
				y -= hh
				return { k, x: x0, y, w: bw, h: Math.max(0, hh - gap), top: j === filled.length - 1 }
			})
		}
		const w = (bw - STYLE.gap * (shown.length - 1)) / shown.length
		return shown.map((s, k) => ({ k, x: x0 + k * (w + STYLE.gap), y: base - h(s.values[i] ?? 0), w, h: h(s.values[i] ?? 0), top: true }))
	}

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
			<text class="parasol-chart-tick" x={pl - 8} y={base + 3.5} text-anchor="end">{formatValue(0, format, true)}</text>
			<text class="parasol-chart-tick" x={pl - 8} y={pt + 3.5} text-anchor="end">{formatValue(scale.top, format, true)}</text>
			{#each labels as l, i (i)}
				<g class="parasol-chart-mark" class:on={at === i}>
					{#each parts(i) as p (p.k)}
						<path d={p.top ? barUp(p.x, p.y, p.w, p.h) : `M${p.x},${p.y}h${p.w}v${p.h}h${-p.w}Z`} fill={shown[p.k].color} />
					{/each}
				</g>
				{#if i % every === 0}<text class="parasol-chart-tick" x={pl + i * slot + slot / 2} y={height - 6} text-anchor="middle">{l}</text>{/if}
			{/each}
			<line class="parasol-chart-base" x1={pl} x2={pl + iw} y1={base + 0.5} y2={base + 0.5} />
		</svg>
		{#if at != null}
			<ChartTooltip
				x={pl + at * slot + slot / 2}
				y={base - h(stacked ? sum(at) : Math.max(...shown.map((s) => s.values[at!] ?? 0)))}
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
