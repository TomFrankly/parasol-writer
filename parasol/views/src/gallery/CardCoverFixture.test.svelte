<!-- A ViewHost whose cards draw a player for the rows named in `players` and their own picture otherwise. -->
<script lang="ts">
	import ViewHost from '../ViewHost.svelte'
	import type { DataSource } from '../core/model'
	import type { ViewConfig } from '../core/view'
	let { source, view, players = [] }: { source: DataSource; view: ViewConfig; players?: string[] } = $props()
</script>

<ViewHost {source} {view}>
	{#snippet cardCover(c)}
		{#if players.includes(c.id)}<video data-testid="player" data-row={c.id} data-own={c.own}></video>{:else}{@render c.picture()}{/if}
	{/snippet}
</ViewHost>
