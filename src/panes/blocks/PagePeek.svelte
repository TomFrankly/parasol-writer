<!--
  A Block Tree page in a peek, as Notion's: beside the open page in the kit's DockPane (side peek,
  resizable, its width kept), or over it in the kit's Dialog (center peek: the window's height less
  100px above and below, a click outside or Esc closes it), as the kit's row pages peek
  (@parasolui/views CenterPeek). ⌥-click a page link or chip to open one; its bar switches between
  the two and opens it as a full page. Each tab group has its own: it goes in the group's flex row,
  after the group's page, so a side peek stays with the tab that opened it.
-->
<script lang="ts">
	import { DockPane } from '@parasolui/ui/desktop'
	import * as Dialog from '@parasolui/ui/dialog'
	import { blockTree } from '../../lib/blocks/block-tree.svelte'
	import BlockPage from './BlockPage.svelte'

	/** The tab group this peek belongs to: its side peek docks inside that group's pane. */
	let { group, narrow = false }: { group: string; /** The group has no room for a side peek: it shows as a center peek. */ narrow?: boolean } = $props()
	const mine = $derived(blockTree.peeks[group] ?? null)
	const live = $derived(mine && blockTree.tree.has(mine.id) && !blockTree.tree.isTrashed(mine.id) ? mine : null)
	const peek = $derived(live && narrow && live.as === 'side' ? { id: live.id, as: 'center' as const } : live)
	/** What the side pane draws: kept while it eases shut, let go once it has. */
	let side = $state<string | null>(null)
	$effect(() => {
		if (peek?.as === 'side') side = peek.id
	})
	// A page moved to the Trash (or gone) while peeked: the peek closes.
	$effect(() => {
		if (mine && !peek) blockTree.closePeek(group)
	})
</script>

<DockPane id="pw-page-peek" side="end" defaultSize={520} min={360} max={1000} room={420} label="Peek width" onclosed={() => (side = peek?.as === 'side' ? peek.id : null)} bind:open={() => peek?.as === 'side', (v) => !v && blockTree.closePeek(group)}>
	{#if side}{#key side}<BlockPage id={side} as="side" />{/key}{/if}
</DockPane>

{#if peek?.as === 'center'}
	<Dialog.Root open onOpenChange={(o) => !o && blockTree.closePeek(group)}>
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
