<!-- Test fixture for chart.test.ts: a ChartCard with a Legend over a two-series chart (`kind`). -->
<script lang="ts">
	import { AreaChart, BarChart, ChartCard, LineChart } from './index'

	let { kind = 'line' }: { kind?: 'line' | 'bar' | 'area' } = $props()
	const labels = ['Mon', 'Tue', 'Wed']
	const series = [
		{ name: 'Small', values: [1, 2, 3] },
		{ name: 'Big', values: [100, 200, 300] },
	]
</script>

<ChartCard title="Visits" legend={series.map((s) => ({ name: s.name }))}>
	{#if kind === 'bar'}
		<BarChart {labels} {series} />
	{:else if kind === 'area'}
		<AreaChart {labels} {series} />
	{:else}
		<LineChart {labels} {series} />
	{/if}
</ChartCard>
