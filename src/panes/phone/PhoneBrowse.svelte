<!--
  A phone's list of folders or of tags, each with how many notes it has: the screen between Home
  and one folder's (or tag's) notes. Folders has a + for a new one, named in place.
-->
<script lang="ts">
	import { tick } from 'svelte'
	import { Button } from '@parasolui/ui/button'
	import { Input } from '@parasolui/ui/input'
	import { ParasolIcon } from '@parasolui/ui/icon'
	import { Icon } from '@parasolui/ui/icon-picker'
	import { iconOf } from '@parasolui/ui/icon-value'
	import { listFade } from '@parasolui/ui/list'
	import { EmptyState, shellTooltip } from '@parasolui/ui/desktop'
	import { TAG, blockTree } from '../../lib/blocks/block-tree.svelte'
	import { phoneHome } from '../../lib/phone/capture.svelte'
	import PhoneBack from './PhoneBack.svelte'

	let { kind, onback, onpick }: { kind: 'folders' | 'tags'; onback: () => void; /** A folder's id, or a tag's list (`tag:<name>`). */ onpick: (list: string) => void } = $props()

	const folders = $derived(blockTree.folders().map((f) => ({ id: f.id, label: blockTree.folderPath(f.id), icon: iconOf(f.icon) ?? (f.title?.trim().toLowerCase() === 'inbox' ? 'lucide:inbox' : 'lucide:folder'), count: phoneHome.folderCount(f.id) })))
	const tags = $derived(blockTree.tags().map((t) => ({ id: TAG + t.id, label: t.label, icon: blockTree.tagIcon(t.id), count: t.count as number | undefined })))
	const rows = $derived(kind === 'folders' ? folders : tags)

	let naming = $state(false)
	let name = $state('')
	let field = $state<HTMLInputElement | null>(null)
	async function startNew() {
		naming = true
		name = ''
		await tick()
		field?.focus()
	}
	function make() {
		// Return and the blur that follows it both end up here: once.
		if (!naming) return
		const title = name.trim()
		naming = false
		if (title) blockTree.newFolder(title)
	}
</script>

<section class="pw-browse" aria-label={kind === 'folders' ? 'Folders' : 'Tags'} data-testid="phone-browse" data-kind={kind}>
	<header class="pw-browse-top">
		<PhoneBack to="Home" onclick={onback} />
		<span class="flex-1"></span>
		{#if kind === 'folders'}
			<Button variant="ghost" size="icon-sm" aria-label="New Folder" onclick={startNew} data-testid="browse-new-folder" {@attach shellTooltip('New Folder')}><ParasolIcon name="lucide:plus" class="size-5" /></Button>
		{/if}
	</header>
	<h1 class="pw-browse-title">{kind === 'folders' ? 'Folders' : 'Tags'}</h1>
	<div class="pw-browse-rows" {@attach listFade()}>
		{#each rows as row (row.id)}
			<!-- button-ok: a list's row is the whole tap target, with its count and chevron at the end -->
			<button type="button" class="pw-browse-row parasol-focus-inset" onclick={() => onpick(row.id)} data-testid="browse-row">
				<span class="pw-browse-icon"><Icon value={row.icon} size="1.125rem" /></span>
				<span class="pw-browse-name">{row.label}</span>
				{#if row.count !== undefined}<span class="pw-browse-count">{row.count}</span>{/if}
				<ParasolIcon name="lucide:chevron-right" class="size-4 pw-browse-go" />
			</button>
		{/each}
		{#if naming}
			<form class="pw-browse-row" onsubmit={(e) => (e.preventDefault(), make())}>
				<span class="pw-browse-icon"><ParasolIcon name="lucide:folder" class="size-4.5" /></span>
				<Input bind:ref={field} bind:value={name} placeholder="Folder name" aria-label="Folder name" enterkeyhint="done" onblur={make} data-testid="browse-folder-name" />
			</form>
		{/if}
		{#if !rows.length && !naming}
			<EmptyState icon={kind === 'folders' ? 'lucide:folder' : 'lucide:tag'} title={kind === 'folders' ? 'No folders yet' : 'No tags yet'} description={kind === 'folders' ? 'Tap + to make one.' : 'Add a tag to a note in its Info, and it shows here.'} />
		{/if}
	</div>
</section>

<style>
	.pw-browse {
		display: flex;
		flex: 1;
		flex-direction: column;
		min-width: 0;
		min-height: 0;
		background: var(--background);
	}
	.pw-browse-top {
		display: flex;
		align-items: center;
		min-width: 0;
		padding: var(--parasol-space-1) var(--parasol-space-2) 0;
	}
	.pw-browse-title {
		margin: 0;
		padding: var(--parasol-space-1) var(--parasol-space-5) var(--parasol-space-2);
		color: var(--foreground-strong);
		font-size: var(--parasol-type-page-h1);
		font-weight: var(--parasol-font-weight-bold);
	}
	.pw-browse-rows {
		flex: 1;
		min-height: 0;
		overflow-y: auto;
		overscroll-behavior: contain;
		padding: 0 var(--parasol-space-2) var(--pw-under-bar);
	}
	.pw-browse-row {
		display: flex;
		align-items: center;
		gap: var(--parasol-space-3);
		width: 100%;
		min-height: var(--parasol-space-12);
		padding: 0 var(--parasol-space-3);
		border-radius: var(--parasol-radius-8);
		color: var(--foreground-strong);
		font-size: var(--parasol-type-body);
		text-align: left;
	}
	button.pw-browse-row:active {
		background: var(--parasol-tint-hover);
	}
	.pw-browse-icon {
		display: grid;
		flex: none;
		place-items: center;
		color: var(--muted-foreground);
	}
	.pw-browse-name {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.pw-browse-count {
		flex: none;
		color: var(--muted-foreground);
		font-variant-numeric: tabular-nums;
	}
	.pw-browse-row :global(.pw-browse-go) {
		flex: none;
		color: var(--subtle-foreground);
	}
</style>
