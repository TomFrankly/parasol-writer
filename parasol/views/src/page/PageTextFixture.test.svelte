<!-- PageShell with a paragraph of text, Paper and a hidden bar as props, for page-text.svelte.test.ts. -->
<script lang="ts">
	import PageShell from './PageShell.svelte'

	let { paper = false, barHidden = false, focus = false }: { paper?: boolean; barHidden?: boolean; focus?: boolean } = $props()
</script>

<PageShell {paper} {barHidden} {focus} title="A page">
	{#snippet bar()}<button>More</button>{/snippet}
	<div class="pm-doc"><p>Text</p></div>
</PageShell>
