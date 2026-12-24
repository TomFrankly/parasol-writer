<!-- The folder a phone's captures go to (new notes, recordings, photos): a sheet of the workspace's folders, as tall as they need. A browser's: the phone app asks on a card of iOS's own (lib/phone/native-cards.ts). -->
<script lang="ts">
	import * as Drawer from '@parasolui/ui/drawer'
	import { ParasolIcon } from '@parasolui/ui/icon'
	import { Icon } from '@parasolui/ui/icon-picker'
	import { iconOf } from '@parasolui/ui/icon-value'
	import { blockTree } from '../../lib/blocks/block-tree.svelte'
	import { phoneHome } from '../../lib/phone/capture.svelte'

	let { open = $bindable(false) }: { open?: boolean } = $props()
	const folders = $derived(open ? blockTree.folders().map((f) => ({ id: f.id, label: blockTree.folderPath(f.id), icon: iconOf(f.icon) ?? (f.title?.trim().toLowerCase() === 'inbox' ? 'lucide:inbox' : 'lucide:folder') })) : [])
	const now = $derived(phoneHome.folder)
</script>

<Drawer.Root bind:open>
	<Drawer.Content expandable={false} class="pw-folder-sheet" data-testid="capture-folders">
		<Drawer.Header>
			<Drawer.Title>Default Folder</Drawer.Title>
			<Drawer.Description>New notes, recordings and photos go here.</Drawer.Description>
		</Drawer.Header>
		<Drawer.Body class="pw-folder-pick">
			{#each folders as f (f.id)}
				<!-- button-ok: a sheet's row is the whole tap target, with its check at the end -->
				<button type="button" class="pw-folder-row parasol-focus-inset" aria-pressed={f.id === now} onclick={() => ((phoneHome.folder = f.id), (open = false))} data-testid="capture-folder-row">
					<Icon value={f.icon} size="1.125rem" class="text-muted-foreground" />
					<span class="pw-folder-name">{f.label}</span>
					{#if f.id === now}<ParasolIcon name="lucide:check" class="size-4.5 text-primary" />{/if}
				</button>
			{/each}
		</Drawer.Body>
	</Drawer.Content>
</Drawer.Root>

<style>
	:global([data-slot='dialog-content'][data-parasol-surface][data-side='bottom'][data-drawer].pw-folder-sheet) {
		height: auto;
	}
	:global(.pw-folder-pick) {
		padding-bottom: calc(env(safe-area-inset-bottom, 0px) + var(--parasol-space-3));
	}
	.pw-folder-row {
		display: flex;
		align-items: center;
		gap: var(--parasol-space-3);
		width: 100%;
		min-height: var(--parasol-space-12);
		padding: 0 var(--parasol-space-2);
		border-radius: var(--parasol-radius-8);
		color: var(--foreground-strong);
		font-size: var(--parasol-type-body);
		text-align: left;
	}
	.pw-folder-row:active {
		background: var(--parasol-tint-hover);
	}
	.pw-folder-name {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
</style>
