<!--
  A row's page whose code is still on its way (host-later.ts `rowPages`): the page's surface and
  its top bar at once, at the size the page will have, so nothing moves when it arrives. It acts as
  the page's frame meanwhile: Close (or Back) and Escape close it, it takes focus as the page would,
  and it's announced as the row's page, loading. Its title and properties show as skeleton bars
  only once the wait has lasted 300ms (the spinner timing), so a quick load shows no flash. If the
  code doesn't load, it says so, with Try again (LoadFailed).
-->
<script lang="ts">
	import { Skeleton, shellTooltip } from '@parasolui/ui/desktop'
	import { useDelayedBusy } from '@parasolui/ui/delayed-busy'
	import { Button } from '@parasolui/ui/button'
	import { ParasolIcon } from '@parasolui/ui/icon'
	import type { ViewModel } from '../view-model.svelte'
	import { rowPages } from '../host-later'
	import LoadFailed from '../parts/LoadFailed.svelte'

	let {
		vm,
		id,
		as,
		stacked = false,
	}: {
		vm: ViewModel
		/** The row whose page this stands for. */
		id: string
		/** Where the page opens: a center peek and a modal have their own close (Escape, outside). */
		as: 'side' | 'center' | 'page' | 'modal'
		/** The page is stacked over the view: Back rather than Close, as ItemPage. */
		stacked?: boolean
	} = $props()

	const busy = useDelayedBusy(() => !rowPages.error)
	const title = $derived(vm.title(id) || 'Untitled')
	const back = $derived(stacked && as === 'page')
	const closes = $derived(as === 'side' || as === 'page' || stacked)
	rowPages.preload()

	// Focus comes here as it would to the page (PageShell): after the first frame, when nothing else
	// has it; and when it's dropped to nowhere meanwhile (a full page hides the view that had it).
	// Focus the person sent nowhere (a click on blank space) stays there.
	function hold(el: HTMLElement) {
		const lost = () => {
			const at = document.activeElement
			return !at || at === document.body || !at.isConnected
		}
		const take = () => el.isConnected && lost() && el.focus({ preventScroll: true })
		let timer: ReturnType<typeof setTimeout> | undefined
		const frame = requestAnimationFrame(() => (timer = setTimeout(take)))
		// A press moves focus itself (or, on blank space, lets it go) in the same task: not ours to take.
		let pressing = false
		const off = new AbortController()
		const on = { capture: true, signal: off.signal }
		document.addEventListener('pointerdown', () => ((pressing = true), setTimeout(() => (pressing = false))), on)
		document.addEventListener('focusout', (e) => !e.relatedTarget && !pressing && setTimeout(take), on)
		return () => (cancelAnimationFrame(frame), clearTimeout(timer), off.abort())
	}
	function onkeydown(e: KeyboardEvent) {
		if (e.key === 'Escape' && closes && !e.defaultPrevented) (e.preventDefault(), vm.close())
	}
</script>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<section class="dv-page-wait" tabindex="-1" aria-label="{title}, loading" aria-busy={!rowPages.error} data-testid="page-wait" {onkeydown} {@attach hold}>
	<div class="dv-page-wait-bar">
		{#if closes}<Button variant="ghost" size="icon-sm" aria-label={back ? 'Back' : 'Close'} onclick={() => vm.close()} data-testid="page-close" {@attach shellTooltip({ text: back ? 'Back (Esc)' : 'Close (Esc)' })}><ParasolIcon name={back ? 'lucide:chevron-left' : as === 'center' ? 'lucide:x' : as === 'page' ? 'lucide:arrow-left' : 'lucide:panel-right-close'} class={back ? 'size-5' : undefined} /></Button>{/if}
	</div>
	{#if rowPages.error}
		<div class="dv-page-wait-column"><LoadFailed code={rowPages} what="This page" /></div>
	{:else if busy.current}
		<div class="dv-page-wait-column" aria-hidden="true">
			<Skeleton width="60%" height="1.75rem" />
			{#each { length: 4 }, i (i)}
				<div class="dv-page-wait-row"><Skeleton width="6rem" /><Skeleton width="{40 + ((i * 17) % 30)}%" /></div>
			{/each}
		</div>
	{/if}
</section>

<style>
	.dv-page-wait {
		display: flex;
		flex-direction: column;
		height: 100%;
		min-width: 0;
		min-height: 0;
		background: var(--parasol-pane-fill, var(--background));
		/* The column's sides are a tenth of the pane's width (cqi), as PageShell's scroll area measures them. */
		container-type: inline-size;
	}
	/* The page's top bar (PageShell .dv-bar): the same height and rule. */
	.dv-page-wait-bar {
		display: flex;
		align-items: center;
		height: calc(var(--parasol-control-h-md) + var(--parasol-inset));
		flex-shrink: 0;
		padding: 0 var(--parasol-space-2);
		border-bottom: 1px solid var(--border-subtle);
	}
	/* focus-ok: it takes focus only from code (tabindex -1), as the page does (PageShell); its Close shows its own. */
	.dv-page-wait:focus {
		outline: none;
	}
	/* The page's column (PageShell .dv-inner): the same width, sides and gaps. */
	.dv-page-wait-column {
		--dv-column-pad: clamp(var(--parasol-space-6), 10cqi, calc(var(--parasol-space-12) * 2));
		display: flex;
		flex-direction: column;
		gap: var(--parasol-space-5);
		width: 100%;
		max-width: calc(var(--parasol-space-12) * 11 + 2 * var(--dv-column-pad));
		margin: 0 auto;
		padding: var(--parasol-space-8) var(--dv-column-pad);
	}
	@media (max-width: 719.98px) {
		.dv-page-wait-column {
			--dv-column-pad: var(--parasol-space-6);
		}
	}
	.dv-page-wait-row {
		display: grid;
		/* The properties' columns (ItemPage .dv-props). */
		grid-template-columns: 10rem minmax(0, 1fr);
		gap: var(--parasol-space-3);
	}
</style>
