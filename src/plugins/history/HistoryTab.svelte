<!--
  Edit History: everything done in the app, most recent at the top (the kit's HistoryPanel; click a
  row to go back to just after it; ⌘Z and ⇧⌘Z undo and redo). Under it, the open note's versions:
  Save Snapshot keeps the note as it is now (named, if you like, and never pruned), and a click on a
  version compares it with the note now, side by side in the note's pane, where it can be restored.
-->
<script lang="ts">
	import { Button } from '@parasolui/ui/button'
	import { ParasolIcon } from '@parasolui/ui/icon'
	import { HistoryPanel } from '@parasolui/ui/desktop'
	import * as Popover from '@parasolui/ui/popover'
	import { Input } from '@parasolui/ui/input'
	import type { PluginApp } from '../../lib/plugins/plugin.svelte'
	import type { Revision } from '../../lib/history/revisions'
	import { versionTime } from '../../lib/history/version-name'

	let { app }: { app: PluginApp } = $props()
	const history = $derived(app.history)

	// The open note's versions, read again after each save.
	let versions = $state<Revision[]>([])
	const id = $derived(app.session?.id ?? null)
	$effect(() => {
		const note = id
		void app.session?.modified
		void history.revisionsKept
		if (!note) {
			versions = []
			return
		}
		void history.revisions(note).then((r) => {
			if (id === note) versions = r
		})
	})

	let naming = $state(false)
	let snapshotName = $state('')
	async function snapshot(e?: SubmitEvent) {
		e?.preventDefault()
		naming = false
		await history.snapshot(snapshotName)
		snapshotName = ''
	}
</script>

<div class="pw-history" data-testid="edit-history">
	<div data-testid="history-list">
		<HistoryPanel stack={history.stack} label="Edit History" newestFirst />
	</div>

	{#if app.session}
		<section class="pw-versions" aria-label="Versions of this note">
			<div class="pw-versions-head">
				<h3>Versions</h3>
				<Popover.Root bind:open={naming}>
					<Popover.Trigger>
						{#snippet child({ props })}
							<Button {...props} variant="ghost" size="xs" data-testid="snapshot-save"><ParasolIcon name="lucide:camera" />Save Snapshot</Button>
						{/snippet}
					</Popover.Trigger>
					<Popover.Content side="bottom" align="end" class="w-64" aria-label="Save Snapshot" data-testid="snapshot-popover">
						<form class="pw-snapshot-form" onsubmit={(e) => void snapshot(e)}>
							<Input bind:value={snapshotName} placeholder="Name (optional)" aria-label="Snapshot name" data-testid="snapshot-name" />
							<Button type="submit" size="sm" data-testid="snapshot-go">Save</Button>
						</form>
					</Popover.Content>
				</Popover.Root>
			</div>
			{#if versions.length}
				<ul>
					{#each versions as v (v.name)}
						<li>
							<Button variant="ghost" size="sm" class="pw-version" onclick={() => app.compare(v.name)} data-testid="version">
								<ParasolIcon name={v.snapshot ? 'lucide:camera' : 'lucide:clock'} />
								{#if v.label}<span class="pw-version-name">{v.label}</span>{/if}
								<span class="pw-version-time">{versionTime(v.at)}</span>
							</Button>
						</li>
					{/each}
				</ul>
			{:else}
				<p class="pw-versions-none">Earlier versions show here as you write, one every 10 minutes at most. Save Snapshot keeps one now.</p>
			{/if}
		</section>
	{/if}
</div>

<style>
	.pw-history {
		display: flex;
		flex-direction: column;
		gap: var(--parasol-space-3);
		padding: var(--parasol-space-3) var(--parasol-space-2);
	}
	/* Its heading and note start where the versions' times do (a ghost button's text). */
	.pw-versions-head,
	.pw-versions-none {
		padding-inline-start: var(--parasol-space-2);
	}
	.pw-versions-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--parasol-space-2);
		margin: 0 0 var(--parasol-space-1);
	}
	.pw-versions h3 {
		margin: 0;
		font-size: var(--parasol-type-caption);
		font-weight: var(--parasol-font-weight-semibold);
		color: var(--subtle-foreground);
	}
	.pw-versions ul {
		display: flex;
		flex-direction: column;
		gap: 1px;
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.pw-versions :global(.pw-version) {
		width: 100%;
		justify-content: flex-start;
	}
	.pw-version-name {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		font-weight: var(--parasol-font-weight-medium);
		color: var(--foreground-strong);
	}
	.pw-version-time {
		color: var(--muted-foreground);
	}
	.pw-snapshot-form {
		display: flex;
		gap: var(--parasol-space-2);
	}
	.pw-versions-none {
		margin: 0;
		font-size: var(--parasol-type-caption);
		color: var(--muted-foreground);
	}
</style>
