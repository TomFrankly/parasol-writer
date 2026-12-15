<!-- PageShell with headings in its page, for page-toc.svelte.test.ts. -->
<script lang="ts">
	import PageShell from './PageShell.svelte'
	let { toc = true }: { toc?: boolean } = $props()
</script>

<PageShell title="A page" {toc}>
	{#snippet bar()}<span>bar</span>{/snippet}
	<h2>Goal</h2>
	<p>Text</p>
	<h2>Where it stands</h2>
	<h3>Decisions</h3>
</PageShell>
