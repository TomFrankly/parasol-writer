<!--
  The open row's page in a dialog over the view: Open pages in → Center peek (Notion's). The kit
  Dialog, the window's height less 100px above and below, at least 50px from the sides; a click
  outside it or Esc closes it (it has no close button), the page's own expand button
  takes it full page. On a phone it is a full-height sheet with a Close in the page's bar. It opens and closes at once, with no animation, as a full page does (a phone's sheet slides up).
  `children` draws the page for a row (ItemPage with `as="center"`, or the app's own page).

  Inside a container (`container`, ViewHost's): the scrim covers only that element and the peek is
  centered on it, its margins scaled to the room (100px above and below, 50px at the sides, less
  in a small box), and the page around it stays as it was; a click outside it closes it too.
-->
<script lang="ts">
	import type { Snippet } from 'svelte'
	import * as Dialog from '@parasolui/ui/dialog'
	import { viewport } from '@parasolui/ui/viewport'
	import type { ViewModel } from '../view-model.svelte'
	import { innerEscape } from '../parts/inner-escape'

	let {
		vm,
		open,
		pageKey,
		container = null,
		children,
	}: {
		vm: ViewModel
		/** Whether the open row shows here (not stacked on a phone, say). */
		open: boolean
		/** ViewHost's mark for its page surfaces (`data-dv-page`). */
		pageKey?: string
		/** Draws the peek inside this element instead of over the window (ViewHost's `container`). */
		container?: HTMLElement | null
		children: Snippet<[string]>
	} = $props()
	/** An Escape the page took (a picker, a property) doesn't also close the peek. */
	const esc = innerEscape()
	/**
	 * It opens as Notion's does: at the page's top, focus on the page itself, so the first Esc closes
	 * it. The dialog's own pick (design rule 18: the first text field) suits a form, but a page whose
	 * title can't be typed would hand it the body's editor, scrolled into view past the cover, title
	 * and properties, where Esc only selects a block. Something inside that took focus keeps it.
	 */
	let box = $state<HTMLElement>()
	function openFocus(e: Event) {
		e.preventDefault()
		requestAnimationFrame(() => {
			const dialog = box?.closest<HTMLElement>('[data-slot="dialog-content"]')
			if (!box?.isConnected || !dialog) return
			const at = document.activeElement
			if (at && at !== dialog && dialog.contains(at)) return
			;(box.querySelector<HTMLElement>('.dv-page') ?? dialog).focus({ preventScroll: true })
		})
	}
</script>

<!-- Mounted only while open, as the full page is: the dialog's own close waits a frame for its exit animation. -->
{#if open && vm.opened}{@const id = vm.opened}
	<Dialog.Root open onOpenChange={(o) => !o && vm.close()}>
		<Dialog.Content onEscapeKeydown={esc.onEscapeKeydown} onOpenAutoFocus={openFocus} returnFocus={() => vm.root} look="surface" size="lg" growCard={false} motionMs={viewport.phone ? undefined : 0} showCloseButton={false} {container} class="dv-center-peek" data-dv-page={pageKey} aria-label={vm.title(id) || 'Untitled'} data-testid="center-peek">
			<!-- The page inside hears an Escape first; this box tells the dialog whether it took one (parts/inner-escape). -->
			<div style="display: contents" bind:this={box} {@attach esc.attach}>
				{#key id}{@render children(id)}{/key}
			</div>
		</Dialog.Content>
	</Dialog.Root>
{/if}

<style>
	/* The page lays itself out (its own header and scroll), edge to edge. */
	:global([data-slot='dialog-content'].dv-center-peek) {
		gap: 0;
		padding: 0;
		overflow: hidden;
	}
	/* On a phone the kit makes it a full-height sheet (an lg dialog there, dialog-surface.css), and
	   the page shows a Close in its bar (ItemPage's `stacked`). */
	@media (min-width: 720px) {
		:global([data-slot='dialog-layout'][data-parasol-surface]:has(> .dv-center-peek)) {
			padding: 100px 50px;
		}
		/* In a container: the same margins in a big box, less in a small one (the box is a size container). */
		:global([data-contained] > [data-slot='dialog-layout'][data-parasol-surface]:has(> .dv-center-peek)) {
			padding: clamp(12px, 11cqh, 100px) clamp(12px, 5cqw, 50px);
		}
		:global([data-slot='dialog-content'][data-parasol-surface][data-size='lg'].dv-center-peek) {
			max-width: min(100%, 64rem);
			max-height: 100%;
		}
	}
</style>
