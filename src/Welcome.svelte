<!--
  The first screen, before any folder is open: open a folder of Markdown files, or keep notes in
  this browser's private storage. A browser with no folder picker (every phone, Safari, Firefox)
  keeps notes in the browser, and brings them in and out with Import and Export. A private window
  that refuses the browser's storage says so, and offers notes for this window only.

  A first visit (`onkind`) starts one step earlier: what the workspace is built on, picked from the
  cards New Workspace has. Markdown Files is picked to start, with this screen's two buttons under
  it; Notes and Block Tree are made in this browser, so they have one button.
-->
<script lang="ts">
	import { onMount, type Snippet } from 'svelte'
	import { EmptyState } from '@parasolui/ui/desktop'
	import { Button } from '@parasolui/ui/button'
	import { ParasolIcon } from '@parasolui/ui/icon'
	import { canPickFolders } from './lib/fs/handle-fs'
	import { canKeepNotes } from './lib/workspace/storage.svelte'
	import WorkspaceKindCards from './panes/WorkspaceKindCards.svelte'
	import type { WorkspaceKind } from './lib/workspace/workspaces.svelte'
	import { keptHere } from './lib/place'

	let {
		onfolder,
		onprivate,
		onsession,
		title = 'Parasol Writer',
		top,
		onkind,
	}: {
		/** A first visit: the workspace's type is picked here too. Called with Notes or Block Tree; Markdown Files goes on with the buttons. */
		onkind?: (kind: WorkspaceKind) => void
		onfolder: () => void
		onprivate: () => Promise<unknown>
		onsession: () => void
		/** A new workspace's first screen shows its name. */
		title?: string
		/** At the top left: the workspace switcher, when there are others to go back to. */
		top?: Snippet
	} = $props()
	const canPick = canPickFolders()
	let kind = $state<WorkspaceKind>('markdown')
	/** The browser refused its storage (a private window): known before a click when the check says so. */
	let refused = $state(false)
	onMount(() => {
		void canKeepNotes().then((ok) => (refused = !ok))
	})
	async function keep() {
		try {
			await onprivate()
		} catch {
			refused = true
		}
	}
</script>

<div class="pw-welcome" data-testid="welcome">
	{#if top}<div class="pw-welcome-top">{@render top()}</div>{/if}
	{#if refused}
		<EmptyState icon="lucide:eye-off" title="Notes can’t be kept here">
			<span data-testid="welcome-private-window">This browser can’t keep notes in a private window. Open Parasol Writer in a regular window to keep them, or try it here without saving.</span>
			{#snippet actions()}
				{#if canPick}
					<Button onclick={onfolder} data-testid="welcome-open-folder"><ParasolIcon name="lucide:folder-open" class="size-4" />Open Folder…</Button>
				{/if}
				<Button variant={canPick ? 'outline' : 'default'} onclick={onsession} data-testid="welcome-session"><ParasolIcon name="lucide:file-clock" class="size-4" />Try Without Saving</Button>
			{/snippet}
		</EmptyState>
	{:else if onkind}
		<div class="pw-welcome-first" data-testid="welcome-first">
			<div class="pw-welcome-head">
				<h1 class="pw-welcome-title">Welcome to {title}</h1>
				<p class="pw-welcome-text">Choose what to build your first workspace on. Everything stays on this device, and you can add other workspaces later.</p>
			</div>
			<WorkspaceKindCards bind:kind label="Workspace type" />
			<div class="pw-welcome-actions">
				{#if kind === 'markdown'}
					{#if canPick}
						<Button onclick={onfolder} data-testid="welcome-open-folder"><ParasolIcon name="lucide:folder-open" class="size-4" />Open Folder…</Button>
					{/if}
					<Button variant={canPick ? 'outline' : 'default'} onclick={() => void keep()} data-testid="welcome-private"><ParasolIcon name="lucide:database" class="size-4" />Keep Notes {keptHere(true)}</Button>
				{:else}
					<Button onclick={() => onkind(kind)} data-testid="welcome-create">Create Workspace</Button>
				{/if}
			</div>
		</div>
	{:else}
		<EmptyState icon="lucide:file-text" {title}>
			{#if canPick}
				Open a folder of Markdown notes, or start with a new one. Your notes stay plain .md files you can open in any app.
			{:else}
				Your notes are kept on this device, as plain Markdown files. Bring notes in with Import and take them out with Export, in Settings.
			{/if}
			{#snippet actions()}
				{#if canPick}
					<Button onclick={onfolder} data-testid="welcome-open-folder"><ParasolIcon name="lucide:folder-open" class="size-4" />Open Folder…</Button>
				{/if}
				<Button variant={canPick ? 'outline' : 'default'} onclick={() => void keep()} data-testid="welcome-private"><ParasolIcon name="lucide:database" class="size-4" />Keep Notes {keptHere(true)}</Button>
			{/snippet}
		</EmptyState>
	{/if}
</div>

<style>
	.pw-welcome-top {
		position: absolute;
		inset-block-start: var(--parasol-space-3);
		inset-inline-start: var(--parasol-space-3);
	}
	.pw-welcome-first {
		display: flex;
		flex-direction: column;
		gap: var(--parasol-space-6);
		width: 100%;
		max-width: var(--parasol-dialog-lg);
	}
	.pw-welcome-head {
		display: flex;
		flex-direction: column;
		gap: var(--parasol-space-2);
		text-align: center;
	}
	.pw-welcome-title {
		font-size: var(--parasol-type-title);
		font-weight: var(--parasol-font-weight-semibold);
		color: var(--foreground-strong);
	}
	.pw-welcome-text {
		color: var(--muted-foreground);
	}
	.pw-welcome-actions {
		display: flex;
		flex-wrap: wrap;
		justify-content: center;
		gap: var(--parasol-space-2);
	}
	.pw-welcome {
		position: relative;
		display: flex;
		flex: 1;
		min-height: 0;
		align-items: center;
		justify-content: center;
		padding: var(--parasol-space-8);
	}
</style>
