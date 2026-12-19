<!--
  Audio in a note (audio-embeds.svelte.ts): its name over the browser's own player.
-->
<script lang="ts">
	import { ParasolIcon } from '@parasolui/ui/icon'
	import { shellTooltip } from '@parasolui/ui/desktop'

	let { name, url, failed }: { name: string; url: string | null; failed: string | null } = $props()
</script>

<div class="pw-audio-bar" contenteditable="false">
	<ParasolIcon name="lucide:mic" class="size-4 shrink-0 text-muted-foreground" />
	<span class="pw-audio-name" {@attach shellTooltip({ text: name, truncated: true })}>{name}</span>
</div>
{#if failed}
	<div class="pw-audio-note" data-testid="audio-embed-failed">Couldn’t open {name}: {failed}</div>
{:else if url}
	<audio class="pw-audio-player" src={url} controls preload="metadata" data-testid="audio-embed-player"></audio>
{:else}
	<div class="pw-audio-player" data-testid="audio-embed-waiting"></div>
{/if}

<style>
	/* The block (audio-embeds.svelte.ts makes it): a framed player as wide as the text. */
	:global(.pw-audio) {
		/* The editor keeps spaces as typed (pre-wrap): the space between the bar and the player was a blank line between them. */
		white-space: normal;
		margin-block: var(--parasol-space-2);
		padding: var(--parasol-space-2) var(--parasol-space-3) var(--parasol-space-3);
		border-radius: var(--parasol-radius-8);
		box-shadow: inset 0 0 0 1px var(--border);
	}
	/* Selected: a band of the text selection's color round it, as a selected picture has. */
	:global(.pw-audio.ProseMirror-selectednode) {
		box-shadow:
			inset 0 0 0 1px var(--border),
			0 0 0 var(--parasol-space-1) var(--pm-selection);
	}
	.pw-audio-bar {
		display: flex;
		align-items: center;
		gap: var(--parasol-space-2);
		padding-block: var(--parasol-space-1) var(--parasol-space-2);
		font-size: var(--parasol-type-label);
		user-select: none;
	}
	.pw-audio-name {
		flex: 1 1 auto;
		min-width: 0;
		overflow: hidden;
		white-space: nowrap;
		text-overflow: ellipsis;
		color: var(--foreground);
	}
	.pw-audio-player {
		display: block;
		width: 100%;
		height: var(--parasol-space-10);
	}
	.pw-audio-note {
		color: var(--muted-foreground);
	}
</style>
