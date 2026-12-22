<!-- Reference rows in packages/views/README.md: the field guide's view, its pages' text locked, and a stats card above it (`stats`). -->
<script lang="ts">
	import type { Snippet } from 'svelte'
	import { ViewHost } from '@parasolui/views'
	import { makeView } from '@parasolui/views/core'
	import { MeterList } from '@parasolui/ui/meter'
	import { creatures, statsOf } from './creatures'

	let { stats = false, opened = $bindable(null) }: { stats?: boolean; opened?: string | null } = $props()

	const view = $state(makeView(creatures.fields, { name: 'All creatures', kind: 'table' }))
</script>

<!-- #region parts -->
{#snippet statsCard(id: string, text: Snippet)}
	{@const e = statsOf(id)}
	{#if e}
		<MeterList label="Stats" items={[{ key: 'speed', label: 'Speed', value: e.speed }, { key: 'strength', label: 'Strength', value: e.strength }]} />
	{/if}
	{@render text()}
{/snippet}
<!-- #endregion -->

{#if stats}
	<ViewHost source={creatures} {view} pageText="read" bind:opened pageParts={{ body: statsCard, bodyFlows: () => true }} />
{:else}
	<!-- #region host -->
	<ViewHost source={creatures} {view} pageText="read" bind:opened />
	<!-- #endregion -->
{/if}
