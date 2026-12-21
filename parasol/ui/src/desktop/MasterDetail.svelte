<!--
  A list and its detail that lay out for the room they have. Wide: a SplitPane, the list at `size`
  px with a divider to drag. Narrow (below `stackBelow`, its own width, not the window's): one pane
  at a time, the list, then the detail sliding in over it while `open`; Back (DetailPanel's
  `onback`) sets `open` false and the list slides back with its scroll where it was. The pane
  that's off screen is inert (rule 29), so Tab and a screen reader stay in the one you see; reduced
  motion turns the slide off. The slide runs on the page clock, as the shell's own push does. `stacked` reports which layout is showing, so the page can show Back
  and decide what a click on a row does.

  The page owns `open`. Stacked, opening the detail adds a history entry (`history`), so the
  browser's Back and a phone's back gesture close it, and closing it (Back) takes the entry off
  again. It's on by default inside a DesktopShell whose pushes are history entries (a full-window
  app with `stack`), so a list → detail in the shell's pushed page goes back detail → list → home;
  pass `history` to turn it on elsewhere, or `history={false}` to keep the page's history yourself.

    <MasterDetail bind:open bind:stacked bind:size label="List width">
      {#snippet list()}<ListPane … />{/snippet}
      {#snippet detail()}<DetailPanel onback={stacked ? back : undefined} … />{/snippet}
    </MasterDetail>
-->
<script lang="ts">
	import SplitPane from './SplitPane.svelte'
	import { shellStack } from './sidebar-link.svelte'
	import { untrack, type Snippet } from 'svelte'

	let {
		open = $bindable(false),
		stacked = $bindable(false),
		size = $bindable(360),
		defaultSize = 360,
		min = 280,
		max = 520,
		endMin = 360,
		stackBelow = 640,
		label = 'List width',
		list,
		detail,
		onresize,
		history,
	}: {
		/** Narrow only: the detail is showing. */
		open?: boolean
		/** Read it: true while one pane shows at a time. */
		stacked?: boolean
		/** The list's width in px, wide only. */
		size?: number
		/** The list's width (px) a double-click on the divider resets to. Default: 360. */
		defaultSize?: number
		/** The narrowest the list gets (px). Default: 280. */
		min?: number
		/** The widest the list gets (px). Default: 520. */
		max?: number
		/** Room the detail keeps beside the list. */
		endMin?: number
		/** Below this width (px, the component's own) the panes stack. */
		stackBelow?: number
		/** The divider's accessible name. */
		label?: string
		/** The list pane (a ListPane, with its header and search). */
		list: Snippet
		/** The detail pane (a DetailPanel): beside the list when wide, sliding in over it when stacked. */
		detail: Snippet
		/** Called with the list's new width (px) after a drag or a key: save it here. */
		onresize?: (size: number) => void
		/** Stacked, opening the detail adds a history entry, so the browser's Back closes it. Default: on inside a DesktopShell whose pushes are history entries. */
		history?: boolean
	} = $props()

	// History: stacked, the open detail is an entry of its own, after the shell's (a full-window
	// app's pushed page), so Back goes detail → list → home.
	const shell = shellStack()
	const usesHistory = $derived(history ?? shell.history)
	const id = `parasol-detail-${Math.random().toString(36).slice(2)}`
	let entry = false
	$effect(() => {
		if (!usesHistory || !stacked) return
		const now = open
		if (now && !entry) {
			entry = true
			window.history.pushState({ ...(window.history.state ?? {}), parasolDetail: id }, '')
		} else if (!now && entry) {
			entry = false
			if (window.history.state?.parasolDetail === id) window.history.back()
		}
	})
	$effect(() => {
		if (!usesHistory) return
		const popped = () => {
			if (!entry || window.history.state?.parasolDetail === id) return
			entry = false
			open = false
		}
		window.addEventListener('popstate', popped)
		return () => window.removeEventListener('popstate', popped)
	})

	// The slide starts two frames after `open` changes, in a frame of its own: what the new screen
	// had to draw (a note's page) is painted by then. A slide that starts in the same frame as heavy
	// drawing is over before WebKit shows its first frame, and the screen just cuts.
	let slid = $state(untrack(() => open))
	$effect(() => {
		const now = open
		if (now === untrack(() => slid)) return
		let second = 0
		const first = requestAnimationFrame(() => (second = requestAnimationFrame(() => (slid = now))))
		return () => {
			cancelAnimationFrame(first)
			cancelAnimationFrame(second)
		}
	})
	let width = $state(innerWidth)
	$effect.pre(() => {
		stacked = width > 0 && width < stackBelow
	})
</script>

<div class="parasol-master-detail" bind:clientWidth={width} data-stacked={stacked || undefined}>
	{#if stacked}
		<div class="parasol-stack" data-open={slid || undefined}>
			<div class="parasol-stack-pane parasol-stack-list" inert={open}>{@render list()}</div>
			<div class="parasol-stack-pane parasol-stack-detail" inert={!open}>{@render detail()}</div>
		</div>
	{:else}
		<SplitPane bind:size {defaultSize} {min} {max} {endMin} {label} {onresize}>
			{#snippet start()}{@render list()}{/snippet}
			{#snippet end()}{@render detail()}{/snippet}
		</SplitPane>
	{/if}
</div>

<style>
	.parasol-master-detail {
		display: flex;
		flex: 1;
		min-width: 0;
		min-height: 0;
	}
	.parasol-stack {
		position: relative;
		flex: 1;
		min-width: 0;
		overflow: hidden;
	}
	.parasol-stack-pane {
		position: absolute;
		inset: 0;
		display: flex;
		flex-direction: column;
		/* It covers the other pane while it slides, so it stays opaque. */
		background: var(--parasol-cover-fill, var(--background));
		transition:
			transform var(--parasol-duration-page) var(--parasol-ease-sheet),
			visibility 0s linear var(--parasol-duration-page);
	}
	/* The detail slides in from the end; the list moves a little the other way under it. */
	.parasol-stack-detail {
		transform: translateX(100%);
		visibility: hidden;
		box-shadow: var(--parasol-elevation-popover);
	}
	/* Its own panes only (>): a MasterDetail inside this one's detail keeps its own state. */
	.parasol-stack[data-open] > .parasol-stack-detail {
		transform: none;
		visibility: visible;
		transition-delay: 0s;
	}
	.parasol-stack[data-open] > .parasol-stack-list {
		transform: translateX(-25%);
		visibility: hidden;
	}
	.parasol-stack:not([data-open]) > .parasol-stack-list {
		transition-delay: 0s;
	}
	@media (prefers-reduced-motion: reduce) {
		.parasol-stack-pane {
			transition: none;
		}
	}
</style>
