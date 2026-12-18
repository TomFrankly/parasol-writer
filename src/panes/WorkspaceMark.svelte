<!-- A workspace's mark: its icon (an emoji, an icon or a picture of your own), else its name's first letter on a tile. -->
<script lang="ts">
	import { Icon } from '@parasolui/ui/icon-picker'
	import type { WorkspaceInfo } from '../lib/workspace/workspaces.svelte'

	let { space, large = false, menu = false }: { space: Pick<WorkspaceInfo, 'name' | 'icon'>; large?: boolean; /** In a menu row: no wider than the row's icon column lets it be. */ menu?: boolean } = $props()
	const initial = $derived([...space.name.trim()][0]?.toUpperCase() ?? '?')
</script>

<span class="pw-ws-mark" class:large class:menu class:plain={!!space.icon} class:picture={space.icon?.type === 'picture'} aria-hidden="true" data-testid="workspace-mark">
	{#if space.icon}<Icon value={space.icon} size={space.icon.type === 'picture' ? '100%' : large ? '1.5rem' : '1rem'} />{:else}{initial}{/if}
</span>

<style>
	.pw-ws-mark {
		display: grid;
		flex: none;
		place-items: center;
		overflow: hidden;
		width: var(--parasol-control-h-xs);
		height: var(--parasol-control-h-xs);
		border-radius: var(--radius-sm);
		background: var(--primary);
		color: var(--primary-foreground);
		font-size: var(--parasol-type-caption);
		font-weight: var(--parasol-font-weight-bold);
		line-height: var(--parasol-leading-caption);
	}
	.pw-ws-mark.large {
		width: var(--parasol-control-h-lg);
		height: var(--parasol-control-h-lg);
		border-radius: var(--radius-md);
		font-size: var(--parasol-type-body);
	}
	.pw-ws-mark.menu {
		width: var(--parasol-space-5);
		height: var(--parasol-space-5);
	}
	/* An icon of its own stands without the tile; a picture fills it. */
	.pw-ws-mark.plain {
		background: none;
		color: inherit;
	}
	.pw-ws-mark.picture :global(img) {
		width: 100%;
		height: 100%;
		object-fit: cover;
	}
</style>
