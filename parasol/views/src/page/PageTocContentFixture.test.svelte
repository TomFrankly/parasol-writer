<!-- PageShell whose text starts under its properties (data-toc-content), for page-toc.svelte.test.ts. -->
<script lang="ts">
	import PageShell from './PageShell.svelte'
</script>

<PageShell title="A page">
	{#snippet bar()}<span>bar</span>{/snippet}
	<div class="props">Status · Date · Author</div>
	<div data-toc-content>
		<h2>Goal</h2>
		<p>Text</p>
		<h2>Where it stands</h2>
	</div>
</PageShell>
