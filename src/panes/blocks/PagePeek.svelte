<!--
  A Block Tree page in a peek, as Notion's: beside the open page in the kit's DockPane (side peek,
  resizable, its width kept), or over it in the kit's Dialog (center peek: the window's height less
  100px above and below, a click outside or Esc closes it), as the kit's row pages peek
  (@parasolui/views CenterPeek). ⌥-click a page link or chip to open one; its bar switches between
  the two and opens it as a full page. Goes in the main area's flex row, after the open page.
-->
<script lang="ts">
	import { DockPane } from '@parasolui/ui/desktop'
	import * as Dialog from '@parasolui/ui/dialog'
	import { blockTree } from '../../lib/blocks/block-tree.svelte'
	import BlockPage from './BlockPage.svelte'

	const peek = $derived(blockTree.peek && blockTree.tree.has(blockTree.peek.id) && !blockTree.tree.isTrashed(blockTree.peek.id) ? blockTree.peek : null)
	/** What the side pane draws: kept while it eases shut, let go once it has. */
	let side = $state<string | null>(null)
	$effect(() => {
		if (peek?.as === 'side') side = peek.id
	})
	// A page moved to the Trash (or gone) while peeked: the peek closes.
	$effect(() => {
		if (blockTree.peek && !peek) blockTree.closePeek()
	})
</script>

<DockPane id="pw-page-peek" side="end" defaultSize={520} min={360} max={1000} room={420} label="Peek width" onclosed={() => (side = peek?.as === 'side' ? peek.id : null)} bind:open={() => peek?.as === 'side', (v) => !v && blockTree.closePeek()}>
	{#if side}{#key side}<BlockPage id={side} as="side" />{/key}{/if}
</DockPane>

{#if peek?.as === 'center'}
	<Dialog.Root open onOpenChange={(o) => !o && blockTree.closePeek()}>
		<Dialog.Content look="surface" size="lg" growCard={false} motionMs={0} showCloseButton={false} class="pw-center-peek" aria-label={blockTree.tree.get(peek.id)?.title || 'Untitled'} data-testid="center-peek">
			{#key peek.id}<BlockPage id={peek.id} as="center" />{/key}
		</Dialog.Content>
	</Dialog.Root>
{/if}

<style>
	/* The page lays itself out (its own bar and scroll), edge to edge, as the kit's center peek. */
	:global([data-slot='dialog-content'].pw-center-peek) {
		gap: 0;
		padding: 0;
		overflow: hidden;
		display: flex;
		flex-direction: column;
	}
	@media (min-width: 720px) {
		:global([data-slot='dialog-layout'][data-parasol-surface]:has(> .pw-center-peek)) {
			padding: calc(var(--parasol-space-12) * 2) var(--parasol-space-12);
		}
		:global([data-slot='dialog-content'][data-parasol-surface][data-size='lg'].pw-center-peek) {
			max-width: min(100%, var(--parasol-dialog-lg));
			height: 100%;
			max-height: 100%;
		}
	}
</style>
