<!--
  The bar of a file or a video in a note: what it is, its name, and a button that opens it. The player or the
  viewer goes under it; with nothing under it, it's a card for the file.
-->
<script lang="ts">
	import { Button } from '@parasolui/ui/button'
	import { type IconName, ParasolIcon } from '@parasolui/ui/icon'
	import { shellTooltip, type ShellTip } from '@parasolui/ui/desktop'

	let { icon, name, open, openIcon, tip, onopen, testid }: { icon: IconName; name: string; open: string; openIcon?: IconName; tip?: ShellTip; onopen: () => void; testid: string } = $props()
</script>

<div class="pw-embed-bar" contenteditable="false">
	<ParasolIcon name={icon} class="size-4 shrink-0 text-muted-foreground" />
	<span class="pw-embed-name" {@attach shellTooltip({ text: name, truncated: true })}>{name}</span>
	<Button variant="ghost" size="sm" onclick={onopen} data-testid={testid} {@attach tip && shellTooltip(tip)}>{#if openIcon}<ParasolIcon name={openIcon} class="size-4" />{/if}{open}</Button>
</div>

<style>
	/* A block with the bar at its top, as wide as the text. Its rim is round what's in it, never over it. */
	:global(.pw-embed) {
		/* The editor keeps spaces as typed (pre-wrap). */
		white-space: normal;
		margin-block: var(--parasol-space-2);
		overflow: hidden;
		border: 1px solid var(--border);
		border-radius: var(--parasol-radius-8);
	}
	:global(.pw-embed.ProseMirror-selectednode) {
		box-shadow: 0 0 0 var(--parasol-space-1) var(--pm-selection);
	}
	.pw-embed-bar {
		display: flex;
		align-items: center;
		gap: var(--parasol-space-2);
		padding: var(--parasol-space-1) var(--parasol-space-1) var(--parasol-space-1) var(--parasol-space-3);
		font-size: var(--parasol-type-label);
		user-select: none;
	}
	.pw-embed-bar:not(:last-child) {
		border-bottom: 1px solid var(--border-subtle);
	}
	.pw-embed-name {
		flex: 1 1 auto;
		min-width: 0;
		overflow: hidden;
		white-space: nowrap;
		text-overflow: ellipsis;
		color: var(--foreground);
	}
</style>
