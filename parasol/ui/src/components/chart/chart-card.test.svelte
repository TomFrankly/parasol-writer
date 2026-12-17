<!-- Test fixture for chart.test.ts: a LineChart inside a ChartCard. -->
<script lang="ts">
	import { ChartCard, LineChart } from './index'

	let { follow = true, description = 'Nov 1 – Nov 5', loading = false }: { follow?: boolean; description?: string; loading?: boolean } = $props()
</script>

<ChartCard title="Visitors" {description} value={18} delta={4.2} {follow} {loading} loadingHeight={160}>
	<LineChart labels={['Mon', 'Tue', 'Wed', 'Thu', 'Fri']} series={[{ name: 'Visitors', values: [1, 4, 2, 6, 5] }]} height={160} />
</ChartCard>
