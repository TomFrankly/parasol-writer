<!--
  Edit History: everything done in the app, most recent at the top (the kit's HistoryPanel; click a
  row to go back to just after it; ⌘Z and ⇧⌘Z undo and redo). Under it,
  the open note's earlier versions: pick one to compare it with the note now, line by line, and
  Restore it (an entry on the history, so Undo takes it back).
-->
<script lang="ts">
	import { Button } from '@parasolui/ui/button'
	import { ParasolIcon } from '@parasolui/ui/icon'
	import { HistoryPanel } from '@parasolui/ui/desktop'
	import type { PluginApp } from '../../lib/plugins/plugin.svelte'
	import type { Revision } from '../../lib/history/revisions'
	import { diffCounts, diffLines, foldSame } from '../../lib/history/diff'
	import { shortDate } from '../../lib/dates'

	let { app }: { app: PluginApp } = $props()
	const history = $derived(app.history)

	// The open note's versions, read again after each save.
	let versions = $state<Revision[]>([])
	let picked = $state<string | null>(null)
	let pickedText = $state<string | null>(null)
	const id = $derived(app.session?.id ?? null)
	$effect(() => {
		const note = id
		void app.session?.modified
		if (!note) {
			versions = []
			return
		}
		void history.revisions(note).then((r) => {
			if (id === note) versions = r
		})
	})
	$effect(() => {
		void id
		picked = null
	})
	$effect(() => {
		const name = picked
		const note = id
		pickedText = null
		if (!name || !note) return
		void history.revisionText(note, name).then((t) => {
			if (picked === name) pickedText = t
		})
	})
	const diff = $derived(pickedText !== null && app.session ? diffLines(pickedText, app.session.text) : null)
	const counts = $derived(diff ? diffCounts(diff) : null)
	const shown = $derived(diff ? foldSame(diff) : [])
	const when = (at: number) => `${shortDate(at)}${new Date(at).toDateString() === new Date().toDateString() ? '' : `, ${new Date(at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}`}`

	async function restore() {
		if (!picked) return
		await history.restore(picked)
		picked = null
	}
</script>

<div class="pw-history" data-testid="edit-history">
	<div data-testid="history-list">
		<HistoryPanel stack={history.stack} label="Edit History" newestFirst />
	</div>

	{#if app.session}
		<section class="pw-versions" aria-label="Versions of this note">
			<h3>Versions of this note</h3>
			{#if versions.length}
				<ul>
					{#each versions as v (v.name)}
						<li>
							<Button variant="ghost" size="sm" class="pw-version" aria-pressed={picked === v.name} onclick={() => (picked = picked === v.name ? null : v.name)} data-testid="version">
								<ParasolIcon name="lucide:clock" />
								<span>{when(v.at)}</span>
							</Button>
						</li>
					{/each}
				</ul>
			{:else}
				<p class="pw-versions-none">Earlier versions show here as you write, one every 10 minutes at most.</p>
			{/if}
		</section>

		{#if picked && diff && counts}
			<section class="pw-compare" aria-label="Changes since this version" data-testid="compare">
				<div class="pw-compare-bar">
					<span class="pw-compare-counts">
						{#if counts.added || counts.removed}
							<span class="pw-added">+{counts.added}</span> <span class="pw-removed">−{counts.removed}</span> lines since
						{:else}
							Same as now
						{/if}
					</span>
					<Button size="sm" disabled={!counts.added && !counts.removed} onclick={() => void restore()} data-testid="version-restore">Restore</Button>
				</div>
				<ol class="pw-diff">
					{#each shown as line, i (i)}
						{#if line.kind === 'folded'}
							<li class="pw-diff-folded">{line.count} unchanged {line.count === 1 ? 'line' : 'lines'}</li>
						{:else}
							<li class="pw-diff-{line.kind}"><span class="pw-diff-sign" aria-hidden="true">{line.kind === 'added' ? '+' : line.kind === 'removed' ? '−' : ' '}</span>{line.text || ' '}</li>
						{/if}
					{/each}
				</ol>
			</section>
		{/if}
	{/if}
</div>

<style>
	.pw-history {
		display: flex;
		flex-direction: column;
		gap: var(--parasol-space-3);
		padding: var(--parasol-space-3) var(--parasol-space-2);
	}
	.pw-compare-bar {
		display: flex;
		align-items: center;
		gap: var(--parasol-space-2);
	}
	/* Its heading and note start where the versions' times do (a ghost button's text). */
	.pw-versions h3,
	.pw-versions-none {
		padding-inline: var(--parasol-space-2);
	}
	.pw-versions h3 {
		margin: 0 0 var(--parasol-space-1);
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
	.pw-versions :global(.pw-version[aria-pressed='true']) {
		background: var(--parasol-tint-active);
		color: var(--foreground-strong);
	}
	.pw-versions-none {
		margin: 0;
		font-size: var(--parasol-type-caption);
		color: var(--muted-foreground);
	}
	.pw-compare {
		display: flex;
		flex-direction: column;
		gap: var(--parasol-space-2);
	}
	.pw-compare-counts {
		flex: 1;
		font-size: var(--parasol-type-caption);
		color: var(--muted-foreground);
	}
	.pw-added {
		color: var(--parasol-delta-up);
	}
	.pw-removed {
		color: var(--parasol-delta-down);
	}
	.pw-diff {
		margin: 0;
		padding: var(--parasol-space-2) 0;
		border: 1px solid var(--border);
		border-radius: var(--parasol-radius-6);
		list-style: none;
		font-family: var(--parasol-font-mono);
		font-size: var(--parasol-type-caption);
		line-height: var(--parasol-leading-caption);
		overflow-x: auto;
	}
	.pw-diff li {
		padding: 0 var(--parasol-space-2);
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}
	.pw-diff-sign {
		display: inline-block;
		width: 1.25em;
		color: var(--subtle-foreground);
	}
	.pw-diff-folded {
		color: var(--subtle-foreground);
		font-style: italic;
	}
	.pw-diff-same {
		color: var(--muted-foreground);
	}
	.pw-diff-added {
		background: var(--parasol-delta-up-tint);
		color: var(--foreground);
	}
	.pw-diff-removed {
		background: var(--parasol-delta-down-tint);
		color: var(--foreground);
		text-decoration: line-through;
		text-decoration-color: color-mix(in oklab, currentColor 40%, transparent);
	}
</style>
