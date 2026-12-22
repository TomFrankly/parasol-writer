<!--
  Page History, for a Block Tree and a Notes workspace: the earlier versions of the page in front
  (the open page, a peeked page while it has focus, or the open note or database row). The app keeps one before the first change to a page and then at
  most every 10 minutes; Save Snapshot keeps the page as it is now, named if you like, until it's
  deleted. A click on a version shows it, read-only, with Restore: the page as it is now is kept as
  a version first, so a restore can be taken back.
-->
<script lang="ts">
	import { Button } from '@parasolui/ui/button'
	import { ParasolIcon } from '@parasolui/ui/icon'
	import { EmptyState, shellTooltip } from '@parasolui/ui/desktop'
	import * as Popover from '@parasolui/ui/popover'
	import * as Dialog from '@parasolui/ui/dialog'
	import { Input } from '@parasolui/ui/input'
	import PageEditor from '@parasolui/editor/page-editor'
	import type { PluginApp } from '../../lib/plugins/plugin.svelte'
	import type { PageVersion } from '../../lib/blocks/page-store'
	import { blockTree, rowOf } from '../../lib/blocks/block-tree.svelte'
	import { databaseBlocks } from '@parasolui/views/embed'
	import { databaseHost } from '../../lib/blocks/db-host'
	import { pageAudioShown, rowEditors } from '../../lib/blocks/page-editing'
	import { versionTime } from '../../lib/history/version-name'

	let { app: _app }: { app: PluginApp } = $props()
	/** The page in front, or the open row's page (a Notes workspace's note), by its row key. */
	const id = $derived(blockTree.active && !blockTree.isDatabase(blockTree.active) ? blockTree.active : rowOf(blockTree.current) ? blockTree.current : null)

	let versions = $state<PageVersion[]>([])
	$effect(() => {
		const page = id
		void blockTree.versionsRev
		if (!page) return void (versions = [])
		void blockTree.versions(page).then((v) => id === page && (versions = v))
	})

	let naming = $state(false)
	let name = $state('')
	async function snapshot(e: SubmitEvent) {
		e.preventDefault()
		naming = false
		if (id) await blockTree.snapshot(id, name)
		name = ''
	}

	/** The version being looked at, with its text. */
	let shown = $state<{ page: string; version: PageVersion; doc: unknown } | null>(null)
	async function show(v: PageVersion) {
		const page = id
		if (!page) return
		const doc = await blockTree.version(page, v.at)
		if (doc) shown = { page, version: v, doc }
	}
	async function restore() {
		if (!shown) return
		const { page, version } = shown
		shown = null
		// What was typed a moment ago goes into the version kept of the page as it is now.
		rowEditors.get(page)?.flush()
		await blockTree.restoreVersion(page, version.at)
	}
	const nameOf = (v: PageVersion) => (v.label ? `${v.label} · ${versionTime(v.at)}` : versionTime(v.at))
</script>

{#if id}
	<section class="pw-page-history" aria-label="Versions of this page" data-testid="page-history">
		<div class="pw-ph-head">
			<h3>Versions</h3>
			<Popover.Root bind:open={naming}>
				<Popover.Trigger>
					{#snippet child({ props })}
						<Button {...props} variant="ghost" size="xs" data-testid="page-snapshot-save"><ParasolIcon name="lucide:camera" />Save Snapshot</Button>
					{/snippet}
				</Popover.Trigger>
				<Popover.Content side="bottom" align="end" class="w-64" aria-label="Save Snapshot">
					<form class="pw-ph-form" onsubmit={(e) => void snapshot(e)}>
						<Input bind:value={name} placeholder="Name (optional)" aria-label="Snapshot name" data-testid="page-snapshot-name" />
						<Button type="submit" size="sm" data-testid="page-snapshot-go">Save</Button>
					</form>
				</Popover.Content>
			</Popover.Root>
		</div>
		{#if versions.length}
			<ul>
				{#each versions as v (v.at)}
					<li>
						<Button variant="ghost" size="sm" class="pw-ph-version" onclick={() => void show(v)} data-testid="page-version">
							<ParasolIcon name={v.label !== undefined ? 'lucide:camera' : 'lucide:clock'} />
							{#if v.label}<span class="pw-ph-name">{v.label}</span>{/if}
							<span class="pw-ph-time">{versionTime(v.at)}</span>
						</Button>
						{#if v.label !== undefined}
							<Button variant="ghost" size="icon-xs" class="text-muted-foreground" aria-label="Delete snapshot {nameOf(v)}" onclick={() => void blockTree.dropVersion(id, v.at)} data-testid="page-version-delete" {@attach shellTooltip('Delete Snapshot')}><ParasolIcon name="lucide:trash-2" /></Button>
						{/if}
					</li>
				{/each}
			</ul>
		{:else}
			<p class="pw-ph-none">Earlier versions show here as you write, one every 10 minutes at most. Save Snapshot keeps one now.</p>
		{/if}
	</section>
{:else}
	<EmptyState icon="lucide:history" title="No page open" />
{/if}

{#if shown}
	<Dialog.Root open onOpenChange={(o) => !o && (shown = null)}>
		<Dialog.Content look="surface" size="lg" class="pw-ph-dialog" data-testid="page-version-dialog">
			<Dialog.Header>
				<Dialog.Title>{shown.version.title || 'Untitled'}</Dialog.Title>
				<Dialog.Description>As it was: {nameOf(shown.version)}</Dialog.Description>
			</Dialog.Header>
			<div class="pw-ph-doc">
				{#key shown.version.at}
					<PageEditor id="version:{shown.page}:{shown.version.at}" initialDoc={shown.doc} label="Version from {nameOf(shown.version)}" readOnly footnotes toggleHeadings extensions={[databaseBlocks(databaseHost), ...pageAudioShown]} onchange={() => {}} />
				{/key}
			</div>
			<Dialog.Footer>
				<Button variant="outline" onclick={() => (shown = null)}>Close</Button>
				<Button onclick={() => void restore()} data-testid="page-version-restore">Restore</Button>
			</Dialog.Footer>
		</Dialog.Content>
	</Dialog.Root>
{/if}

<style>
	.pw-page-history {
		padding: var(--parasol-space-3) var(--parasol-space-2);
	}
	.pw-ph-head,
	.pw-ph-none {
		padding-inline-start: var(--parasol-space-2);
	}
	.pw-ph-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--parasol-space-2);
		margin: 0 0 var(--parasol-space-1);
	}
	h3 {
		margin: 0;
		font-size: var(--parasol-type-caption);
		font-weight: var(--parasol-font-weight-semibold);
		color: var(--subtle-foreground);
	}
	ul {
		display: flex;
		flex-direction: column;
		gap: 1px;
		margin: 0;
		padding: 0;
		list-style: none;
	}
	li {
		display: flex;
		align-items: center;
		gap: var(--parasol-space-1);
	}
	li :global(.pw-ph-version) {
		flex: 1;
		min-width: 0;
		justify-content: flex-start;
	}
	.pw-ph-name {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		font-weight: var(--parasol-font-weight-medium);
		color: var(--foreground-strong);
	}
	.pw-ph-time {
		color: var(--muted-foreground);
	}
	.pw-ph-form {
		display: flex;
		gap: var(--parasol-space-2);
	}
	.pw-ph-none {
		margin: 0;
		font-size: var(--parasol-type-caption);
		color: var(--muted-foreground);
	}
	/* The version's text scrolls inside the dialog, between its heading and its buttons. */
	.pw-ph-doc {
		min-height: 0;
		max-height: 60vh;
		overflow-y: auto;
	}
</style>
