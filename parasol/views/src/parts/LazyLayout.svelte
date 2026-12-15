<!--
  A layout whose code loads the first time it's drawn (layouts.ts): nothing while it loads (one
  fetch, usually started earlier by ViewHost or a switcher's hover), then the layout itself. A
  layout that has loaded draws at once. Until it draws, it holds the kit's first content
  (whenFirstContent), so what loads after the rows doesn't start before them.
  Cards that show a page (gallery/page-preview.ts) wait for the preview's code too on the first
  draw, so no card changes size as it arrives (or until it fails: each card then says so); once
  drawn, the layout stays drawn.
-->
<script lang="ts">
	import { holdFirstContent } from '@parasolui/ui/host'
	import type { Layout } from '../layouts'
	import type { ViewModel } from '../view-model.svelte'
	import { drawsPagePreview, pagePreview } from '../gallery/page-preview'

	let { layout, vm }: { layout: Layout; vm: ViewModel } = $props()

	const code = $derived(layout.loaded())
	const previews = $derived(drawsPagePreview(vm.view))
	/** Set once the layout has drawn, so a view switched to page previews later keeps its cards (each shows its box until the code is in). */
	let drew = $state(false)
	const Drawn = $derived(code && (drew || !previews || pagePreview.current || pagePreview.failed) ? code : undefined)
	$effect.pre(() => {
		if (!code) layout.preload()
		if (previews && !drew) pagePreview.preload()
	})
	$effect.pre(() => {
		if (Drawn) drew = true
	})
	// Until it draws, the view's rows (the app's first content) are still on their way: what loads after them waits.
	$effect(() => {
		if (!Drawn) return holdFirstContent()
	})
</script>

{#if Drawn}<Drawn {vm} />{/if}
