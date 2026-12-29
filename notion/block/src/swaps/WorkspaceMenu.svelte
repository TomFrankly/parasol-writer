<!--
  In the workspace switcher's place: there is one workspace, the Notion database, so its menu has
  what goes with Notion. Settings stays at the end of the row, where Writer has it.
-->
<script lang="ts">
	import type { Snippet } from 'svelte'
	import { Button } from '@parasolui/ui/button'
	import { shellTooltip } from '@parasolui/ui/desktop'
	import * as DropdownMenu from '@parasolui/ui/dropdown-menu'
	import { ParasolIcon } from '@parasolui/ui/icon'
	import { blockTree, rowOf } from '../../../../src/lib/blocks/block-tree.svelte'
	import { toaster } from '../../../../src/toaster'
	import { askToken } from '../ask-token'
	import { connection } from '../connection'
	import { open } from './vault'

	let { compact = false, end }: { compact?: boolean; end?: Snippet; [writers: string]: unknown } = $props()
	const page = () => open.vault?.pageOf(rowOf(blockTree.current)?.row ?? '')
	async function openInNotion() {
		const id = page()
		if (!id) return
		try {
			await blockTree.saveTyped()
			await (await connection).rows.open(id)
		} catch (e) {
			toaster.error('The page couldn’t be opened in Notion', { description: (e as Error).message })
		}
	}
</script>

<div class="notion-box" class:foot={!compact}>
	<DropdownMenu.Root>
		<DropdownMenu.Trigger>
			{#snippet child({ props })}
				<Button {...props} variant="ghost" size="sm" class="notion-trigger" data-testid="workspace-switcher" {@attach shellTooltip({ text: 'Notion' })}>
					<ParasolIcon name="lucide:database" class="size-4" /><span class="name">Notion</span>
				</Button>
			{/snippet}
		</DropdownMenu.Trigger>
		<DropdownMenu.Content side={compact ? 'bottom' : 'top'} align="start" class="min-w-56">
			<DropdownMenu.Item disabled={!rowOf(blockTree.current)} onSelect={() => void openInNotion()} data-testid="open-in-notion"><ParasolIcon name="lucide:external-link" />Open Note in Notion</DropdownMenu.Item>
			<DropdownMenu.Item onSelect={() => void askToken(true)} data-testid="change-token"><ParasolIcon name="lucide:plug" />Change Connection Token…</DropdownMenu.Item>
		</DropdownMenu.Content>
	</DropdownMenu.Root>
	{#if end}<span class="end">{@render end()}</span>{/if}
</div>

<style>
	.notion-box.foot {
		container-type: inline-size;
		display: flex;
		align-items: center;
		gap: var(--parasol-space-1);
		width: 100%;
		min-width: 0;
		padding-inline: 0;
	}
	.end {
		display: flex;
		flex: none;
	}
	/* Flush only: a line across the whole sidebar, as Writer's own switcher has. */
	:global(html:not([data-parasol-layout])) .notion-box.foot {
		width: auto;
		margin-block-start: var(--parasol-sidebar-pad);
		margin-inline: calc(-1 * var(--parasol-sidebar-pad));
		padding: var(--parasol-sidebar-pad) var(--parasol-sidebar-pad) 0;
		border-block-start: 1px solid var(--border);
	}
	.notion-box :global(.notion-trigger) {
		min-width: 0;
		max-width: 100%;
		justify-content: flex-start;
		gap: var(--parasol-space-2);
		padding-inline: var(--parasol-space-2);
		border: 0;
		font-size: inherit;
		font-weight: var(--parasol-font-weight-semibold);
		color: var(--foreground-strong);
	}
	.notion-box.foot :global(.notion-trigger) {
		flex: 1;
		height: var(--parasol-row-h);
		/* The icon and the name in line with those of the rows above (sidebar-rows.css). */
		gap: var(--parasol-space-3);
		padding-inline-start: var(--parasol-space-3);
	}
	.name {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	/* A rail: the icons alone, one over the other. */
	@container (width < 4rem) {
		.name {
			display: none;
		}
		.notion-box.foot {
			flex-direction: column-reverse;
		}
		.notion-box.foot :global(.notion-trigger) {
			flex: none;
			justify-content: center;
			width: 100%;
			padding-inline: 0;
		}
	}
</style>
