<!--
  A YouTube video in a note from Notion: its caption and Open on YouTube over YouTube's own player.
  Nothing may be drawn over the player, so with CRT Mode on (`still`) there is a picture of the video in its
  place, which opens it on YouTube. The same picture is there when Notion hasn't let the block have the
  player's address (`blocked`), with what to do about it.
-->
<script lang="ts">
	import { Button } from '@parasolui/ui/button'
	import { ParasolIcon } from '@parasolui/ui/icon'
	import { shellTooltip } from '@parasolui/ui/desktop'
	import { PLAYER, playerOf, stillOf, type YouTube } from './youtube'

	let { video, caption, near, still, blocked, onopen }: { video: YouTube; caption: string; near: boolean; still: boolean; blocked: boolean; onopen: () => void } = $props()
	const name = $derived(caption || 'YouTube video')
	let noPicture = $state(false)
</script>

<div class="pw-yt-bar" contenteditable="false">
	<ParasolIcon name="lucide:play" class="size-4 shrink-0 text-muted-foreground" />
	<span class="pw-yt-name" {@attach shellTooltip({ text: name, truncated: true })}>{name}</span>
	<Button variant="ghost" size="sm" onclick={onopen} data-testid="youtube-open">Open on YouTube</Button>
</div>
{#if still || blocked}
	{#if !noPicture}
		<!-- button-ok: the picture is the button, edge to edge -->
		<button type="button" class="pw-yt-still parasol-focus-inset" aria-label="{name}: Open on YouTube" onclick={onopen} data-testid="youtube-still">
			<!-- (The CRT can only draw a picture whose site lets a page read it.) -->
			<img src={stillOf(video)} alt="" crossorigin="anonymous" referrerpolicy="no-referrer" onerror={() => (noPicture = true)} />
			<svg viewBox="0 0 11 12" aria-hidden="true"><polygon points="0,0 11,6 0,12" fill="currentColor" /></svg>
		</button>
	{/if}
	{#if blocked}<div class="pw-yt-note" data-testid="youtube-blocked">To play it here, approve {PLAYER} in Notion, in Settings › Workers › Workspace-approved domains.</div>{/if}
{:else if near}
	<iframe class="pw-yt-player" src={playerOf(video)} title={name} allow="autoplay; encrypted-media; fullscreen; picture-in-picture" allowfullscreen referrerpolicy="strict-origin-when-cross-origin" data-testid="youtube-player"></iframe>
{:else}
	<div class="pw-yt-player"></div>
{/if}

<style>
	/* The block (kept-media.svelte.ts makes it): framed, as wide as the text, as a PDF is. The rim is round the player, never over it. */
	:global(.pw-yt) {
		white-space: normal;
		margin-block: var(--parasol-space-2);
		overflow: hidden;
		border: 1px solid var(--border);
		border-radius: var(--parasol-radius-8);
	}
	:global(.pw-yt.ProseMirror-selectednode) {
		box-shadow: 0 0 0 var(--parasol-space-1) var(--pm-selection);
	}
	.pw-yt-bar {
		display: flex;
		align-items: center;
		gap: var(--parasol-space-2);
		padding: var(--parasol-space-1) var(--parasol-space-1) var(--parasol-space-1) var(--parasol-space-3);
		border-bottom: 1px solid var(--border-subtle);
		font-size: var(--parasol-type-label);
		user-select: none;
	}
	.pw-yt-name {
		flex: 1 1 auto;
		min-width: 0;
		overflow: hidden;
		white-space: nowrap;
		text-overflow: ellipsis;
		color: var(--foreground);
	}
	.pw-yt-player,
	.pw-yt-still {
		display: block;
		width: 100%;
		aspect-ratio: 16 / 9;
		border: 0;
	}
	.pw-yt-still {
		position: relative;
		overflow: hidden;
	}
	.pw-yt-still img {
		width: 100%;
		height: 100%;
		margin: 0;
		object-fit: cover;
	}
	.pw-yt-still svg {
		position: absolute;
		inset: 0;
		width: var(--parasol-space-16);
		height: var(--parasol-space-16);
		margin: auto;
		padding: var(--parasol-space-4);
		border-radius: var(--parasol-radius-full);
		/* palette-data: over a picture, in every theme */
		color: white;
		background: rgb(0 0 0 / 0.7);
	}
	.pw-yt-note {
		padding: var(--parasol-space-3);
		color: var(--muted-foreground);
		font-size: var(--parasol-type-label);
	}
</style>
