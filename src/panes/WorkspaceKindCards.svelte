<!--
  What a workspace is built on, picked from a card each (New Workspace, and a first visit's screen):
  Markdown Files, Notes or Block Tree. A radio group: ← → ↑ ↓ move between the cards.
-->
<script lang="ts">
	import { WORKSPACE_KINDS } from '../lib/workspace/kinds'
	import { Badge } from '@parasolui/ui/badge'
	import { ParasolIcon } from '@parasolui/ui/icon'
	import type { WorkspaceKind } from '../lib/workspace/workspaces.svelte'

	let { kind = $bindable('markdown'), labelledby, label }: { kind?: WorkspaceKind; labelledby?: string; label?: string } = $props()

	const KINDS = WORKSPACE_KINDS
	function keys(e: KeyboardEvent, i: number) {
		const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0
		if (!step) return
		e.preventDefault()
		const open = KINDS.filter((k) => !k.soon)
		const at = open.findIndex((k) => k.kind === KINDS[i].kind)
		const next = open[(at + step + open.length) % open.length]
		kind = next.kind
		;(e.currentTarget as HTMLElement).parentElement?.querySelector<HTMLElement>(`[data-kind="${next.kind}"]`)?.focus()
	}
</script>

<div class="pw-ws-cards" role="radiogroup" aria-labelledby={labelledby} aria-label={label}>
	{#each KINDS as k, i (k.kind)}
		<button
			type="button"
			role="radio"
			class="pw-ws-card"
			aria-checked={kind === k.kind}
			aria-disabled={k.soon || undefined}
			disabled={k.soon}
			tabindex={kind === k.kind ? 0 : -1}
			data-kind={k.kind}
			data-testid="workspace-kind-{k.kind}"
			onclick={() => (kind = k.kind)}
			onkeydown={(e) => keys(e, i)}
		>
			<span class="pw-ws-card-head">
				<span class="pw-ws-card-icon"><ParasolIcon name={k.icon} class="size-5" /></span>
				<span class="pw-ws-card-title">{k.title}</span>
				{#if k.soon}<Badge variant="secondary">Coming Soon</Badge>{/if}
				<span class="pw-ws-card-check" aria-hidden="true">{#if kind === k.kind}<ParasolIcon name="lucide:check" class="size-4" />{/if}</span>
			</span>
			<span class="pw-ws-card-text">{k.text}</span>
		</button>
	{/each}
</div>

<style>
	.pw-ws-cards {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		gap: var(--parasol-space-3);
	}
	/* A phone or a narrow window: one card under the other. */
	@media (width < 760px) {
		.pw-ws-cards {
			grid-template-columns: 1fr;
		}
	}
	.pw-ws-card {
		display: flex;
		flex-direction: column;
		gap: var(--parasol-space-2);
		padding: var(--parasol-space-4);
		text-align: start;
		border: 1px solid var(--border);
		border-radius: var(--radius-lg);
		background: var(--card);
		color: var(--foreground);
		cursor: pointer;
		transition:
			border-color var(--parasol-motion-fast, 120ms) ease,
			background-color var(--parasol-motion-fast, 120ms) ease;
	}
	.pw-ws-card:disabled {
		cursor: default;
		opacity: 0.7;
	}
	.pw-ws-card[aria-checked='true'] {
		border-color: var(--primary);
		box-shadow: inset 0 0 0 1px var(--primary);
	}
	.pw-ws-card-head {
		display: flex;
		align-items: center;
		gap: var(--parasol-space-2);
	}
	.pw-ws-card-icon {
		display: grid;
		place-items: center;
		width: var(--parasol-control-h-md);
		height: var(--parasol-control-h-md);
		border-radius: var(--radius-md);
		background: var(--muted);
		color: var(--foreground-strong);
	}
	.pw-ws-card-title {
		font-weight: var(--parasol-font-weight-semibold);
		color: var(--foreground-strong);
	}
	.pw-ws-card-check {
		margin-inline-start: auto;
		color: var(--primary-text);
	}
	.pw-ws-card-text {
		font-size: var(--parasol-type-label);
		line-height: var(--parasol-leading-label);
		color: var(--muted-foreground);
	}
</style>
