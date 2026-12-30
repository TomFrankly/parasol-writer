<!--
  A PDF in a note (pdf-embeds.ts): its name and Open in Tab over the browser's own PDF viewer.
-->
<script lang="ts">
	import EmbedBar from './EmbedBar.svelte'

	let { name, url, failed, onopen }: { name: string; url: string | null; failed: string | null; onopen: () => void } = $props()
</script>

<EmbedBar icon="lucide:file-text" {name} open="Open in Tab" openIcon="lucide:app-window" tip={{ text: 'Open in a tab' }} {onopen} testid="pdf-embed-open" />
{#if failed}
	<div class="pw-pdf-note" data-testid="pdf-embed-failed">Couldn’t open {name}: {failed}</div>
{:else if url}
	<iframe class="pw-pdf-frame" src={url} title={name} data-testid="pdf-embed-frame"></iframe>
{:else}
	<div class="pw-pdf-frame" data-testid="pdf-embed-waiting"></div>
{/if}

<style>
	/* The block (pdf-embeds.svelte.ts makes it): a framed viewer as wide as the text. */
	:global(.pw-pdf) {
		position: relative;
		/* The editor keeps spaces as typed (pre-wrap): the space between the bar and the frame was a blank line between them. */
		white-space: normal;
		margin-block: var(--parasol-space-2);
		overflow: hidden;
		border-radius: var(--parasol-radius-8);
	}
	/* Its rim is drawn over the viewer: the browser's viewer paints its toolbar and pages to the
	   frame's edges, so a rim under it showed only where the viewer is see-through. */
	:global(.pw-pdf)::after {
		content: '';
		position: absolute;
		inset: 0;
		border-radius: inherit;
		box-shadow: inset 0 0 0 1px var(--border);
		pointer-events: none;
	}
	/* Selected: a band of the text selection's color round it, as a selected picture has. */
	:global(.pw-pdf.ProseMirror-selectednode) {
		box-shadow: 0 0 0 var(--parasol-space-1) var(--pm-selection);
	}
	.pw-pdf-frame,
	.pw-pdf-note {
		display: block;
		width: 100%;
		/* A tall dialog's height, or most of the pane (the page's scroll is a size container) when that's shorter. */
		height: min(75cqh, var(--parasol-dialog-lg-height));
		border: 0;
	}
	.pw-pdf-note {
		height: auto;
		min-height: var(--parasol-space-16);
		padding: var(--parasol-space-3);
		color: var(--muted-foreground);
	}
</style>
