<!--
  Compare: one of a note's earlier versions beside the note now, line by line, in the note's pane.
  The bar names both sides, the version's in red and the current one's in green: ‹ and › step to
  an older or newer version (or pick one from the list), Restore puts the version back (the note
  as it was is kept as a snapshot first, so nothing is lost), and Close (or Escape) goes back to
  the note. Unchanged stretches fold; a click unfolds one.
  Preview shows either side in the real editor (the version read only) under its half of the bar,
  with Compare to come back to the two side by side; the host draws the page then (`mode`).
-->
<script lang="ts">
	import { Button } from '@parasolui/ui/button'
	import { ParasolIcon } from '@parasolui/ui/icon'
	import * as DropdownMenu from '@parasolui/ui/dropdown-menu'
	import { shellTooltip } from '@parasolui/ui/desktop'
	import type { AppHistory } from '../lib/history/app-history.svelte'
	import type { Revision } from '../lib/history/revisions'
	import { diffCounts, diffLines, sideBySide, type Part, type SideRow } from '../lib/history/diff'
	import { versionName } from '../lib/history/version-name'
	import type { CompareMode } from './compare-mode'

	let {
		history,
		id,
		text,
		name = $bindable(),
		mode = $bindable('diff'),
		old = $bindable(null),
		onrestore,
		onclose,
	}: {
		history: AppHistory
		/** The note's id. */
		id: string
		/** The note's text now. */
		text: string
		/** The version shown: its file's name. */
		name: string
		/** Both side by side, or one of them in the editor (the version's or the current one). */
		mode?: CompareMode
		/** The version's text, once read (for the host's preview of it). */
		old?: string | null
		onrestore: (name: string) => void
		onclose: () => void
	} = $props()

	let versions = $state<Revision[]>([])
	$effect(() => {
		const note = id
		void text
		void history.revisionsKept
		void history.revisions(note).then((r) => {
			if (id === note) versions = r
		})
	})
	$effect(() => {
		const want = name
		old = null
		void history.revisionText(id, want).then((t) => {
			if (name === want) old = t
		})
	})
	const at = $derived(versions.findIndex((v) => v.name === name))
	const version = $derived(versions[at])
	const lines = $derived(old === null ? null : diffLines(old, text))
	const counts = $derived(lines ? diffCounts(lines) : null)
	let rows = $state<SideRow[]>([])
	$effect(() => {
		rows = lines ? sideBySide(lines) : []
	})
	function unfold(i: number) {
		const r = rows[i]
		if (r?.kind === 'folded') rows = [...rows.slice(0, i), ...r.rows, ...rows.slice(i + 1)]
	}
	const step = (by: number) => {
		const v = versions[at + by]
		if (v) name = v.name
	}
	// Escape closes it from anywhere (the version was picked in the side pane), unless a menu or a field took it.
	function keys(e: KeyboardEvent) {
		const t = e.target as HTMLElement | null
		if (t?.closest('input, textarea, [contenteditable="true"], [role="menu"], [role="dialog"]')) return
		if (e.key === 'Escape' && !e.defaultPrevented) {
			e.preventDefault()
			onclose()
		}
	}
</script>

{#snippet parts(ps: Part[] | null)}
	{#if ps}{#each ps as p, i (i)}{#if p.changed}<mark>{p.text}</mark>{:else}{p.text}{/if}{/each}{/if}
{/snippet}

<svelte:window onkeydown={keys} />

<section class="pw-cmp" class:pw-cmp-preview={mode !== 'diff'} aria-label="Compare versions" data-testid="compare" data-mode={mode}>
	<header class="pw-cmp-bar">
		{#if mode !== 'now'}
		<div class="pw-cmp-side pw-cmp-old">
			<Button variant="ghost" size="icon-sm" aria-label="Older version" disabled={at < 0 || at >= versions.length - 1} onclick={() => step(1)} data-testid="compare-older" {@attach shellTooltip('Older version')}>
				<ParasolIcon name="lucide:chevron-left" class="size-4" />
			</Button>
			<DropdownMenu.Root>
				<DropdownMenu.Trigger>
					{#snippet child({ props })}
						<Button {...props} variant="ghost" size="sm" class="pw-cmp-pick" data-testid="compare-version">
							<ParasolIcon name={version?.snapshot ? 'lucide:camera' : 'lucide:clock'} />
							<span class="pw-cmp-kind">Version</span>
							<span class="truncate">{version ? versionName(version) : ''}</span>
							<ParasolIcon name="lucide:chevron-down" class="size-3.5" />
						</Button>
					{/snippet}
				</DropdownMenu.Trigger>
				<DropdownMenu.Content align="start" class="max-h-96 min-w-60">
					<DropdownMenu.RadioGroup bind:value={name}>
						{#each versions as v (v.name)}
							<DropdownMenu.RadioItem value={v.name}><ParasolIcon name={v.snapshot ? 'lucide:camera' : 'lucide:clock'} /><DropdownMenu.ItemText text={versionName(v)} /></DropdownMenu.RadioItem>
						{/each}
					</DropdownMenu.RadioGroup>
				</DropdownMenu.Content>
			</DropdownMenu.Root>
			<Button variant="ghost" size="icon-sm" aria-label="Newer version" disabled={at <= 0} onclick={() => step(-1)} data-testid="compare-newer" {@attach shellTooltip('Newer version')}>
				<ParasolIcon name="lucide:chevron-right" class="size-4" />
			</Button>
			<span class="pw-cmp-grow"></span>
			{@render switcher('old')}
			<Button size="sm" disabled={!counts || (!counts.added && !counts.removed)} onclick={() => onrestore(name)} aria-label="Restore" data-testid="compare-restore" {@attach shellTooltip('Make this version the current one. The current text is kept as a snapshot.')}>
				<ParasolIcon name="lucide:rotate-ccw" /><span class="pw-cmp-word">Restore</span>
			</Button>
			{#if mode === 'old'}{@render close()}{/if}
		</div>
		{/if}
		{#if mode !== 'old'}
		<div class="pw-cmp-side pw-cmp-now">
			<ParasolIcon name="lucide:file-text" class="size-4" />
			<span class="pw-cmp-label">Current Version</span>
			{#if counts}
				<span class="pw-cmp-counts" data-testid="compare-counts">
					{#if counts.added || counts.removed}<span class="pw-cmp-plus">+{counts.added}</span> <span class="pw-cmp-minus">−{counts.removed}</span> lines{:else}No changes{/if}
				</span>
			{/if}
			<span class="pw-cmp-grow"></span>
			{@render switcher('now')}
			{@render close()}
		</div>
		{/if}
	</header>
	{#if mode === 'diff'}
	<div class="pw-cmp-scroll">
		{#if lines && !counts?.added && !counts?.removed}
			<p class="pw-cmp-same">This version is the same as the current one.</p>
		{/if}
		<div class="pw-cmp-rows" role="table" aria-label="Changes">
			{#each rows as r, i (i)}
				{#if r.kind === 'folded'}
					<Button variant="ghost" size="xs" class="pw-cmp-fold" onclick={() => unfold(i)} data-testid="compare-fold"><ParasolIcon name="lucide:chevrons-up-down" />{r.count} unchanged {r.count === 1 ? 'line' : 'lines'}</Button>
				{:else if r.kind === 'same'}
					<div class="pw-cmp-row" role="row"><div class="pw-cmp-cell" role="cell">{r.left || ' '}</div><div class="pw-cmp-cell" role="cell">{r.right || ' '}</div></div>
				{:else}
					<div class="pw-cmp-row" role="row">
						<div class="pw-cmp-cell" class:pw-cmp-removed={r.left} class:pw-cmp-empty={!r.left} role="cell" data-testid={r.left ? 'compare-removed' : undefined}>{@render parts(r.left)}</div>
						<div class="pw-cmp-cell" class:pw-cmp-added={r.right} class:pw-cmp-empty={!r.right} role="cell" data-testid={r.right ? 'compare-added' : undefined}>{@render parts(r.right)}</div>
					</div>
				{/if}
			{/each}
		</div>
	</div>
	{/if}
</section>

{#snippet switcher(side: 'old' | 'now')}
	{#if mode === 'diff'}
		<Button variant="ghost" size="sm" onclick={() => (mode = side)} aria-label="Preview" data-testid="compare-preview-{side}" {@attach shellTooltip(side === 'old' ? 'See this version in the editor' : 'See the current version in the editor')}>
			<ParasolIcon name="lucide:eye" /><span class="pw-cmp-word pw-cmp-word-preview">Preview</span>
		</Button>
	{:else}
		<Button variant="ghost" size="sm" onclick={() => (mode = 'diff')} data-testid="compare-diff" {@attach shellTooltip('Back to the two versions side by side')}>
			<ParasolIcon name="lucide:columns-2" />Compare
		</Button>
	{/if}
{/snippet}

{#snippet close()}
	<Button variant="ghost" size="icon-sm" aria-label="Close" onclick={onclose} data-testid="compare-close" {@attach shellTooltip({ text: 'Close', keys: 'Escape' })}>
		<ParasolIcon name="lucide:x" class="size-4" />
	</Button>
{/snippet}

<style>
	.pw-cmp {
		display: flex;
		flex: 1;
		flex-direction: column;
		min-width: 0;
		min-height: 0;
		background: var(--background);
	}
	/* Previewing, it's only the bar: the page shows under it. */
	.pw-cmp-preview {
		flex: none;
	}
	.pw-cmp-bar {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(0, 1fr));
		flex: none;
		border-bottom: 1px solid var(--border);
	}
	.pw-cmp-side {
		display: flex;
		align-items: center;
		gap: var(--parasol-space-1);
		min-width: 0;
		min-height: var(--parasol-space-12);
		padding: var(--parasol-space-2) var(--parasol-space-3);
		container: cmp-side / inline-size;
		border-top: var(--parasol-space-1) solid;
	}
	.pw-cmp-old {
		border-top-color: var(--parasol-delta-down);
		background: color-mix(in oklab, var(--parasol-delta-down) 24%, var(--background));
	}
	.pw-cmp-now {
		border-top-color: var(--parasol-delta-up);
		background: color-mix(in oklab, var(--parasol-delta-up) 24%, var(--background));
	}
	.pw-cmp-old + .pw-cmp-now {
		border-left: 1px solid var(--border);
	}
	.pw-cmp-now > :global(.parasol-icon) {
		margin-inline-start: var(--parasol-space-2);
	}
	/* One line, always: with little room Preview, then Restore are their icons, and the names end in "…". */
	.pw-cmp-side > :global(*) {
		flex-shrink: 0;
	}
	.pw-cmp-label,
	.pw-cmp-counts {
		white-space: nowrap;
	}
	.pw-cmp-side > .pw-cmp-label {
		flex-shrink: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	@container cmp-side (max-width: 27rem) {
		.pw-cmp-word-preview,
		.pw-cmp-kind {
			display: none;
		}
	}
	@container cmp-side (max-width: 21rem) {
		.pw-cmp-word {
			display: none;
		}
	}
	.pw-cmp-label {
		font-weight: var(--parasol-font-weight-semibold);
		color: var(--foreground-strong);
	}
	.pw-cmp-old > :global(.pw-cmp-pick) {
		flex-shrink: 1;
		min-width: 0;
		font-weight: var(--parasol-font-weight-semibold);
		color: var(--foreground-strong);
	}
	.pw-cmp-kind {
		font-weight: var(--parasol-font-weight-regular);
		color: var(--muted-foreground);
	}
	.pw-cmp-counts {
		font-size: var(--parasol-type-caption);
		color: var(--muted-foreground);
	}
	.pw-cmp-plus {
		color: var(--parasol-delta-up);
	}
	.pw-cmp-minus {
		color: var(--parasol-delta-down);
	}
	.pw-cmp-grow {
		flex: 1;
	}
	.pw-cmp-scroll {
		flex: 1;
		min-height: 0;
		overflow: auto;
	}
	.pw-cmp-same {
		margin: 0;
		padding: var(--parasol-space-3) var(--parasol-space-4);
		color: var(--muted-foreground);
	}
	.pw-cmp-rows {
		display: flex;
		flex-direction: column;
		padding-block: var(--parasol-space-2);
		line-height: var(--parasol-leading-body);
	}
	.pw-cmp-row {
		display: grid;
		grid-template-columns: 1fr 1fr;
	}
	.pw-cmp-cell {
		min-width: 0;
		padding: 0 var(--parasol-space-4);
		white-space: pre-wrap;
		overflow-wrap: anywhere;
		color: var(--muted-foreground);
	}
	.pw-cmp-cell + .pw-cmp-cell {
		border-left: 1px solid var(--border);
	}
	.pw-cmp-removed {
		background: var(--parasol-delta-down-tint);
		box-shadow: inset var(--parasol-space-1) 0 var(--parasol-delta-down);
		color: var(--foreground);
	}
	.pw-cmp-added {
		background: var(--parasol-delta-up-tint);
		box-shadow: inset var(--parasol-space-1) 0 var(--parasol-delta-up);
		color: var(--foreground);
	}
	.pw-cmp-empty {
		background: var(--muted);
	}
	.pw-cmp-removed mark,
	.pw-cmp-added mark {
		border-radius: var(--parasol-radius-2);
		color: var(--foreground-strong);
	}
	.pw-cmp-removed mark {
		background: color-mix(in oklab, var(--parasol-delta-down) 30%, transparent);
	}
	.pw-cmp-added mark {
		background: color-mix(in oklab, var(--parasol-delta-up) 30%, transparent);
	}
	.pw-cmp-rows :global(.pw-cmp-fold) {
		align-self: flex-start;
		margin: var(--parasol-space-1) var(--parasol-space-2);
		color: var(--subtle-foreground);
	}
</style>
