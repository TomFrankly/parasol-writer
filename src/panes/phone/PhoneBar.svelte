<!--
  The bar at the bottom of a phone's lists (Folders, Tags, a list of notes): Home, Search, and New,
  which offers a note or a voice note. Not on Home (the capture dock is there) or in a note.
  It floats: the rows run on under it to the bottom of the screen, fading out behind it.
-->
<script lang="ts">
	import { Button } from '@parasolui/ui/button'
	import { ParasolIcon } from '@parasolui/ui/icon'
	import * as DropdownMenu from '@parasolui/ui/dropdown-menu'
	import { shellTooltip } from '@parasolui/ui/desktop'

	import { pageMenu } from '../../lib/phone/page-card.svelte'

	let { voice = true, onhome, onsearch, onnote, onvoice }: { /** Whether this device can record. */ voice?: boolean; onhome: () => void; onsearch: () => void; onnote: () => void; onvoice: () => void } = $props()
	/** In the phone app, iOS's own card. */
	const add = pageMenu(() => 'New', () => [{ id: 'note', label: 'New Note', icon: 'square-pen', run: onnote }, ...(voice ? [{ id: 'voice', label: 'Voice Note', icon: 'mic', run: onvoice }] : [])])
</script>

<div class="pw-phone-bar-fade" aria-hidden="true"></div>
<nav class="pw-phone-bar" aria-label="Notes" data-testid="phone-bar">
	<Button variant="outline" size="icon" class="pw-phone-bar-round" aria-label="Home" onclick={onhome} data-testid="bar-home" {@attach shellTooltip('Home')}><ParasolIcon name="lucide:house" class="size-5" /></Button>
	<!-- button-ok: it looks like the search field it opens, and is as wide as the bar allows -->
	<button type="button" class="pw-phone-bar-search" onclick={onsearch} data-testid="bar-search"><ParasolIcon name="lucide:search" class="size-4.5" /><span>Search</span></button>
	<DropdownMenu.Root bind:open={add.open}>
		<DropdownMenu.Trigger>
			{#snippet child({ props })}
				<Button {...props} variant="outline" size="icon" class="pw-phone-bar-round" aria-label="New" data-testid="bar-new" {@attach shellTooltip('New')}><ParasolIcon name="lucide:square-pen" class="size-5" /></Button>
			{/snippet}
		</DropdownMenu.Trigger>
		<DropdownMenu.Content side="top" align="end" class="min-w-48" data-testid="bar-new-menu">
			<DropdownMenu.Item onSelect={onnote} data-testid="bar-new-note"><ParasolIcon name="lucide:square-pen" />New Note</DropdownMenu.Item>
			{#if voice}<DropdownMenu.Item onSelect={onvoice} data-testid="bar-voice-note"><ParasolIcon name="lucide:mic" />Voice Note</DropdownMenu.Item>{/if}
		</DropdownMenu.Content>
	</DropdownMenu.Root>
</nav>

<style>
	/* Above the Home indicator, and clear of the screen's round corners. */
	.pw-phone-bar {
		position: absolute;
		inset: auto 0 max(env(safe-area-inset-bottom, 0px), var(--parasol-space-3));
		z-index: 3;
		display: flex;
		align-items: center;
		gap: var(--parasol-space-2);
		padding: 0 var(--parasol-space-4);
	}
	.pw-phone-bar-fade {
		position: absolute;
		inset: auto 0 0;
		z-index: 2;
		height: calc(max(env(safe-area-inset-bottom, 0px), var(--parasol-space-3)) + var(--parasol-space-12) + var(--parasol-space-10));
		background: linear-gradient(to top, var(--background) 30%, transparent);
		pointer-events: none;
	}
	.pw-phone-bar :global(.pw-phone-bar-round) {
		flex: none;
		width: var(--parasol-space-12);
		height: var(--parasol-space-12);
		border-radius: var(--parasol-radius-full);
		background: var(--card);
		box-shadow: var(--parasol-elevation-popover);
		color: var(--foreground-strong);
	}
	.pw-phone-bar-search {
		display: flex;
		flex: 1;
		align-items: center;
		gap: var(--parasol-space-2);
		min-width: 0;
		height: var(--parasol-space-12);
		padding: 0 var(--parasol-space-4);
		border: 1px solid var(--border);
		border-radius: var(--parasol-radius-full);
		background: var(--card);
		box-shadow: var(--parasol-elevation-popover);
		color: var(--muted-foreground);
		font-size: var(--parasol-type-body);
		text-align: left;
	}
</style>
