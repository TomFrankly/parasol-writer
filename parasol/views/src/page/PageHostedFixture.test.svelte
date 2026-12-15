<!-- PageShell with a body that doesn't flow (`after`, a relation tab's data view), for page-edges.svelte.test.ts. -->
<script lang="ts">
	import PageShell from './PageShell.svelte'

	let { paper = false, wide = false }: { paper?: boolean; wide?: boolean } = $props()
</script>

<PageShell {paper} afterWide={wide} title="A page" onicon={() => {}} coverEditable>
	{#snippet bar()}<button>More</button>{/snippet}
	{#snippet after()}<div data-testid="hosted-view">A data view</div>{/snippet}
</PageShell>
