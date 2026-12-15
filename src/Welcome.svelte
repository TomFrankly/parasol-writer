<!--
  The first screen, before any folder is open: open a folder of Markdown files, or keep notes in
  this browser's private storage.
-->
<script lang="ts">
	import { EmptyState } from '@parasolui/ui/desktop'
	import { Button } from '@parasolui/ui/button'
	import { ParasolIcon } from '@parasolui/ui/icon'
	import { canPickFolders } from './lib/fs/handle-fs'

	let { onfolder, onprivate }: { onfolder: () => void; onprivate: () => void } = $props()
	const canPick = canPickFolders()
</script>

<div class="pw-welcome" data-testid="welcome">
	<EmptyState icon="lucide:file-text" title="Parasol Writer">
		{#if canPick}
			Open a folder of Markdown notes, or start with a new one. Your notes stay plain .md files you can open in any app.
		{:else}
			This browser can’t open folders on your computer. Use Chrome or Edge for that; here your notes are kept in the browser’s own storage.
		{/if}
		{#snippet actions()}
			{#if canPick}
				<Button onclick={onfolder} data-testid="welcome-open-folder"><ParasolIcon name="lucide:folder-open" class="size-4" />Open Folder…</Button>
			{/if}
			<Button variant={canPick ? 'outline' : 'default'} onclick={onprivate} data-testid="welcome-private"><ParasolIcon name="lucide:database" class="size-4" />Keep Notes in This Browser</Button>
		{/snippet}
	</EmptyState>
</div>

<style>
	.pw-welcome {
		display: flex;
		flex: 1;
		min-height: 0;
		align-items: center;
		justify-content: center;
		padding: var(--parasol-space-8);
	}
</style>
