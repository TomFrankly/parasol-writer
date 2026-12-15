<!-- Test fixture for chart.test.ts: a LineChart inside a ChartCard. -->
<script lang="ts">
	import { ChartCard, LineChart } from './index'
</script>

<ChartCard title="Visitors" description="Nov 1 – Nov 5" value={18} delta={4.2}>
	<LineChart labels={['Mon', 'Tue', 'Wed', 'Thu', 'Fri']} series={[{ name: 'Visitors', values: [1, 4, 2, 6, 5] }]} />
</ChartCard>
