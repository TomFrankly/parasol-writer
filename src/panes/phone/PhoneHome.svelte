<!--
  A phone's Home in a Notes workspace: the date, the newest notes as cards, the Notes section (All
  Notes, Bookmarks, Folders, Tags, each with its count) and, at the bottom, the capture dock: the
  folder captures go to and Note, Voice, Photo and Scan. Before the workspace's database has opened
  it draws from the copy kept of it (lib/first-screen.ts), and nothing on it does anything yet.
-->
<script lang="ts">
	import { untrack, type Snippet } from 'svelte'
	import { Button } from '@parasolui/ui/button'
	import { ParasolIcon } from '@parasolui/ui/icon'
	import { listFade } from '@parasolui/ui/list'
	import { shellTooltip, sidebarLink } from '@parasolui/ui/desktop'
	import { blockTree } from '../../lib/blocks/block-tree.svelte'
	import { phoneHome } from '../../lib/phone/capture.svelte'
	import { ago, dayLine, greeting } from '../../lib/phone/home'
	import type { FirstHome } from '../../lib/first-screen'

	export type HomeList = 'all' | 'bookmarks' | 'folders' | 'tags'
	export type Capture = 'note' | 'voice' | 'photo' | 'scan'

	let {
		copy = null,
		captures,
		switcher,
		tools,
		onopen,
		onlist,
		oncapture,
		onfolder,
		onsearch,
	}: {
		/** What Home showed when the app was left, drawn until the workspace has opened. */
		copy?: FirstHome | null
		/** The dock's buttons, in order (a browser has no document scanner). */
		captures: Capture[]
		/** The workspace switcher, at the top left. */
		switcher: Snippet
		/** What follows Search in the header (the gear's menu). */
		tools: Snippet
		onopen: (key: string) => void
		onlist: (list: HomeList) => void
		oncapture: (kind: Capture) => void
		/** The folder chip: pick where captures go. */
		onfolder: () => void
		onsearch: () => void
	} = $props()

	// Home stands where the shell's sidebar does: the shell stacks its screens only while it has one.
	const shell = sidebarLink()
	$effect(() => {
		if (!shell) return
		untrack(() => shell.sidebars++)
		return () => untrack(() => shell.sidebars--)
	})

	const ready = $derived(blockTree.status === 'ready')
	const recent = $derived(ready ? phoneHome.recent(3) : (copy?.recent ?? []))
	const counts = $derived(ready ? phoneHome.counts() : copy?.counts)
	const folder = $derived(ready ? phoneHome.folderName : (copy?.folder ?? 'Inbox'))
	// The date and "2h ago" are as of when Home was last looked at.
	let now = $state(new Date())
	$effect(() => {
		const again = () => document.visibilityState === 'visible' && (now = new Date())
		document.addEventListener('visibilitychange', again)
		const each = setInterval(again, 60000)
		return () => (document.removeEventListener('visibilitychange', again), clearInterval(each))
	})

	const TILES: { id: HomeList; label: string; icon: string }[] = [
		{ id: 'all', label: 'All Notes', icon: 'lucide:files' },
		{ id: 'bookmarks', label: 'Bookmarks', icon: 'lucide:bookmark' },
		{ id: 'folders', label: 'Folders', icon: 'lucide:folder' },
		{ id: 'tags', label: 'Tags', icon: 'lucide:tag' },
	]
	const CAPTURES: Record<Capture, { label: string; icon: string }> = {
		note: { label: 'Note', icon: 'lucide:square-pen' },
		voice: { label: 'Voice', icon: 'lucide:mic' },
		photo: { label: 'Photo', icon: 'lucide:camera' },
		scan: { label: 'Scan', icon: 'lucide:scan-line' },
	}
</script>

<aside class="parasol-sidebar pw-home" aria-label="Home" aria-busy={!ready} data-testid="phone-home">
	<header class="pw-home-top">
		{@render switcher()}
		<span class="flex-1"></span>
		<Button variant="ghost" size="icon-sm" aria-label="Search" disabled={!ready} onclick={onsearch} data-testid="home-search" {@attach shellTooltip('Search')}><ParasolIcon name="lucide:search" class="size-5" /></Button>
		{@render tools()}
	</header>
	<div class="pw-home-body" {@attach listFade()}>
		<div class="pw-home-greet">
			<p class="pw-home-day">{dayLine(now)}</p>
			<h1 class="pw-home-hello">{greeting(now)}</h1>
		</div>
		{#if recent.length}
			<div class="pw-home-sec">
				<h2>Recent</h2>
				<Button variant="ghost" size="sm" class="text-muted-foreground" disabled={!ready} onclick={() => onlist('all')} data-testid="home-all-notes">All Notes</Button>
			</div>
			<div class="pw-home-cards" data-testid="home-recent">
				{#each recent as note (note.key)}
					<!-- button-ok: a card is the whole tap target, with three lines of its own; the kit's Button is one line -->
					<button type="button" class="pw-home-card" disabled={!ready} onclick={() => onopen(note.key)} data-testid="home-recent-note">
						<span class="pw-home-card-title">{note.title}</span>
						<span class="pw-home-card-line">{note.line}</span>
						<span class="pw-home-card-when"><ParasolIcon name={note.audio ? 'lucide:audio-lines' : 'lucide:clock'} class="size-3.5" />{ago(note.when, now)}</span>
					</button>
				{/each}
			</div>
		{/if}
		<div class="pw-home-sec"><h2>Notes</h2></div>
		<div class="pw-home-tiles">
			{#each TILES as tile, i (tile.id)}
				<!-- button-ok: a tile is the whole tap target, an icon and a count over its name -->
				<button type="button" class="pw-home-tile" style:--pw-tile="var(--chart-{i + 1})" disabled={!ready} onclick={() => onlist(tile.id)} data-testid="home-{tile.id}">
					<span class="pw-home-tile-head">
						<span class="pw-home-tile-dot"><ParasolIcon name={tile.icon} class="size-4" /></span>
						<span class="pw-home-tile-count" data-testid="home-{tile.id}-count">{counts?.[tile.id] ?? ''}</span>
					</span>
					<span class="pw-home-tile-name">{tile.label}</span>
				</button>
			{/each}
		</div>
	</div>
	<div class="pw-home-dock" data-testid="capture-dock">
		<div class="pw-home-dock-head">
			<span class="pw-home-dock-name">Quick capture</span>
			<Button variant="ghost" size="sm" class="pw-home-dest" disabled={!ready} onclick={onfolder} data-testid="capture-folder" {@attach shellTooltip('Default folder')}>
				<ParasolIcon name={folder.toLowerCase() === 'inbox' ? 'lucide:inbox' : 'lucide:folder'} class="size-4" />
				<span class="pw-home-dest-text">To <b>{folder}</b></span>
				<ParasolIcon name="lucide:chevron-down" class="size-3.5" />
			</Button>
		</div>
		<div class="pw-home-caps">
			{#each captures as kind (kind)}
				<!-- button-ok: a dock button is an icon over its word, a column the kit's Button doesn't lay out -->
				<button type="button" class="pw-home-cap" data-voice={kind === 'voice' || undefined} disabled={!ready} onclick={() => oncapture(kind)} data-testid="capture-{kind}">
					<ParasolIcon name={CAPTURES[kind].icon} class="size-5" />
					{CAPTURES[kind].label}
				</button>
			{/each}
		</div>
	</div>
</aside>

<style>
	.pw-home {
		display: flex;
		flex-direction: column;
		min-width: 0;
		min-height: 0;
		background: var(--background);
		color: var(--foreground);
		border: 0;
	}
	.pw-home-top {
		display: flex;
		align-items: center;
		gap: var(--parasol-space-1);
		padding: var(--parasol-space-1) var(--parasol-space-3) 0 var(--parasol-space-2);
		min-width: 0;
	}
	.pw-home-body {
		flex: 1;
		min-height: 0;
		overflow-y: auto;
		overscroll-behavior: contain;
		padding: 0 var(--parasol-space-4) var(--parasol-space-4);
	}
	.pw-home-greet {
		padding: var(--parasol-space-3) var(--parasol-space-1) var(--parasol-space-1);
	}
	.pw-home-day {
		margin: 0;
		color: var(--muted-foreground);
		font-size: var(--parasol-type-body);
	}
	.pw-home-hello {
		margin: 0;
		color: var(--foreground-strong);
		font-size: var(--parasol-type-page-h1);
		font-weight: var(--parasol-font-weight-bold);
	}
	.pw-home-sec {
		display: flex;
		align-items: center;
		justify-content: space-between;
		min-height: var(--parasol-space-10);
		margin-top: var(--parasol-space-3);
		padding-left: var(--parasol-space-1);
	}
	.pw-home-sec h2 {
		margin: 0;
		color: var(--muted-foreground);
		font-size: var(--parasol-type-label);
		font-weight: var(--parasol-font-weight-semibold);
	}
	.pw-home-cards {
		display: flex;
		gap: var(--parasol-space-3);
		/* Room around the cards for their shadows, which a scrolling row would cut. */
		margin: calc(-1 * var(--parasol-space-2)) calc(-1 * var(--parasol-space-4)) calc(-1 * var(--parasol-space-8));
		padding: var(--parasol-space-2) var(--parasol-space-4) var(--parasol-space-10);
		overflow-x: auto;
		overscroll-behavior-x: contain;
		scroll-snap-type: x proximity;
		scroll-padding-inline: var(--parasol-space-4);
		scrollbar-width: none;
	}
	.pw-home-card {
		display: flex;
		flex: none;
		flex-direction: column;
		gap: var(--parasol-space-1);
		width: calc(var(--parasol-space-16) * 3);
		min-height: calc(var(--parasol-space-16) * 2);
		padding: var(--parasol-space-3) var(--parasol-space-3-5);
		border-radius: calc(var(--parasol-radius-12) * 1.67);
		background: var(--card);
		box-shadow:
			0 0 0 1px var(--border-subtle),
			var(--parasol-elevation-card);
		color: var(--foreground);
		text-align: left;
		scroll-snap-align: start;
	}
	.pw-home-card:active:not(:disabled) {
		background: var(--parasol-tint-hover);
	}
	.pw-home-card-title {
		display: -webkit-box;
		overflow: hidden;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		color: var(--foreground-strong);
		font-size: var(--parasol-type-body);
		font-weight: var(--parasol-font-weight-semibold);
	}
	.pw-home-card-line {
		display: -webkit-box;
		overflow: hidden;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		color: var(--muted-foreground);
		font-size: var(--parasol-type-label);
	}
	.pw-home-card-when {
		display: flex;
		align-items: center;
		margin-top: auto;
		gap: var(--parasol-space-1);
		color: var(--subtle-foreground);
		font-size: var(--parasol-type-caption);
	}
	.pw-home-tiles {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: var(--parasol-space-3);
	}
	.pw-home-tile {
		display: flex;
		flex-direction: column;
		gap: var(--parasol-space-2);
		padding: var(--parasol-space-3) var(--parasol-space-3-5);
		border-radius: calc(var(--parasol-radius-12) * 1.67);
		background: var(--card);
		box-shadow:
			0 0 0 1px var(--border-subtle),
			var(--parasol-elevation-card);
		color: var(--foreground-strong);
		text-align: left;
	}
	.pw-home-tile:active:not(:disabled) {
		background: var(--parasol-tint-hover);
	}
	.pw-home-tile-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
	}
	.pw-home-tile-dot {
		display: grid;
		place-items: center;
		width: var(--parasol-space-8);
		height: var(--parasol-space-8);
		border-radius: var(--parasol-radius-full);
		background: color-mix(in oklab, var(--pw-tile) 18%, transparent);
		color: var(--pw-tile);
	}
	.pw-home-tile-count {
		color: var(--muted-foreground);
		font-size: var(--parasol-type-title);
		font-weight: var(--parasol-font-weight-semibold);
		font-variant-numeric: tabular-nums;
	}
	.pw-home-tile-name {
		font-size: var(--parasol-type-body);
		font-weight: var(--parasol-font-weight-semibold);
	}
	.pw-home-dock {
		flex: none;
		margin: 0 var(--parasol-space-3);
		padding: var(--parasol-space-2) var(--parasol-space-2-5) var(--parasol-space-2-5);
		border-radius: calc(var(--parasol-radius-12) * 2.5);
		background: var(--card);
		box-shadow:
			0 0 0 1px var(--border-subtle),
			var(--parasol-elevation-popover);
	}
	.pw-home-dock-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		min-width: 0;
		margin-bottom: var(--parasol-space-2);
		padding-left: var(--parasol-space-3);
	}
	.pw-home-dock-name {
		flex: none;
		color: var(--muted-foreground);
		font-size: var(--parasol-type-label);
		font-weight: var(--parasol-font-weight-semibold);
	}
	.pw-home-dock :global(.pw-home-dest) {
		min-width: 0;
		height: var(--parasol-space-12);
		padding-inline: var(--parasol-space-4);
		border-radius: var(--parasol-radius-full);
		color: var(--muted-foreground);
	}
	.pw-home-dest-text {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.pw-home-dest-text b {
		color: var(--foreground-strong);
		font-weight: var(--parasol-font-weight-semibold);
	}
	.pw-home-caps {
		display: grid;
		grid-auto-columns: minmax(0, 1fr);
		grid-auto-flow: column;
		gap: var(--parasol-space-2);
	}
	.pw-home-cap {
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: var(--parasol-space-1);
		min-height: var(--parasol-space-16);
		border-radius: calc(var(--parasol-radius-12) * 1.67);
		background: var(--muted);
		color: var(--foreground-strong);
		font-size: var(--parasol-type-label);
		font-weight: var(--parasol-font-weight-medium);
	}
	.pw-home-cap[data-voice] :global(svg) {
		color: var(--destructive);
	}
	.pw-home-cap:active:not(:disabled) {
		background: var(--parasol-tint-active);
	}
	/* Held sideways, the screen is short: the dock is one row, and so are the tiles. */
	@media (max-height: 499.98px) and (pointer: coarse) {
		.pw-home-tiles {
			grid-template-columns: repeat(4, minmax(0, 1fr));
		}
		.pw-home-dock {
			display: flex;
			align-items: center;
			gap: var(--parasol-space-2);
			padding: var(--parasol-space-1-5);
		}
		.pw-home-dock-head {
			max-width: 40%;
			margin: 0;
			padding: 0;
		}
		.pw-home-dock-name {
			display: none;
		}
		.pw-home-caps {
			flex: 1;
		}
		.pw-home-cap {
			flex-direction: row;
			gap: var(--parasol-space-2);
			min-height: var(--parasol-space-12);
		}
	}
</style>
