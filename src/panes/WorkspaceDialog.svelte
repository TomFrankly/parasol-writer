<!--
  New Workspace, and Rename Workspace. A new one is named and built on one kind of vault, picked
  from a card each: Markdown Files (a folder on this device or this browser's storage, as a VS Code
  workspace, no sync), Notes (Markdown notes in one database in this browser) or Block Tree (pages
  inside pages, as Notion's, in one database in this browser). Where a Markdown workspace's notes
  live is picked on its first screen, from a click, since the folder picker needs one.
-->
<script lang="ts">
	import * as Dialog from '@parasolui/ui/dialog'
	import { Button } from '@parasolui/ui/button'
	import { Input } from '@parasolui/ui/input'
	import { Label } from '@parasolui/ui/label'
	import { Badge } from '@parasolui/ui/badge'
	import { ParasolIcon } from '@parasolui/ui/icon'
	import type { WorkspaceKind } from '../lib/workspace/workspaces.svelte'

	export type WorkspaceAsk = { mode: 'new' } | { mode: 'rename'; id: string; name: string }

	let {
		ask = $bindable(null),
		suggest,
		oncreate,
		onrename,
	}: {
		ask?: WorkspaceAsk | null
		/** A free name for a new one. */
		suggest: () => string
		oncreate: (name: string, kind: WorkspaceKind) => void
		onrename: (id: string, name: string) => void
	} = $props()

	type Kind = { kind: WorkspaceKind; icon: string; title: string; text: string; soon?: boolean }
	const KINDS: Kind[] = [
		{ kind: 'markdown', icon: 'lucide:file-text', title: 'Markdown Files', text: 'Plain .md files in folders on this device or in this browser. Open them in Obsidian or any app. Several folders can sit side by side.' },
		{ kind: 'database', icon: 'lucide:notebook-pen', title: 'Notes', text: 'Markdown notes in folders, kept in a database in this browser. No account needed; sync comes later.' },
		{ kind: 'blocks', icon: 'lucide:list-tree', title: 'Block Tree', text: 'Pages inside pages, made of blocks, as in Notion. Kept in a database in this browser.' },
	]

	let name = $state('')
	let kind = $state<WorkspaceKind>('markdown')
	$effect(() => {
		if (!ask) return
		name = ask.mode === 'rename' ? ask.name : suggest()
		kind = 'markdown'
	})
	const picked = $derived(KINDS.find((k) => k.kind === kind)!)
	const can = $derived(!!name.trim())

	function done() {
		const a = ask
		if (!a || !name.trim()) return
		if (a.mode === 'rename') onrename(a.id, name)
		else if (!picked.soon) oncreate(name, kind)
		else return
		ask = null
	}
	/** ← → ↑ ↓ move between the cards, as a radio group's do. */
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

<Dialog.Root bind:open={() => !!ask, (v) => !v && (ask = null)}>
	<Dialog.Content look="surface" size={ask?.mode === 'new' ? 'lg' : 'sm'} growCard={false} data-testid="workspace-dialog">
		<Dialog.Header>
			<Dialog.Title>{ask?.mode === 'rename' ? 'Rename Workspace' : 'New Workspace'}</Dialog.Title>
			{#if ask?.mode === 'new'}
				<Dialog.Description>A workspace keeps its own folders, notes and tabs. Switch workspaces from the bottom of the sidebar.</Dialog.Description>
			{/if}
		</Dialog.Header>
		<Dialog.Body>
		<form
			id="pw-ws-form"
			class="pw-ws-form"
			onsubmit={(e) => {
				e.preventDefault()
				done()
			}}
		>
			<div class="pw-ws-field">
				<Label for="pw-ws-name">Name</Label>
				<Input id="pw-ws-name" bind:value={name} autocomplete="off" data-testid="workspace-name" />
			</div>
			{#if ask?.mode === 'new'}
				<div class="pw-ws-field">
					<span class="pw-ws-label" id="pw-ws-kind">Built On</span>
					<div class="pw-ws-cards" role="radiogroup" aria-labelledby="pw-ws-kind">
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
				</div>
			{/if}
		</form>
		</Dialog.Body>
		<Dialog.Footer>
			<Button variant="outline" type="button" onclick={() => (ask = null)}>Cancel</Button>
			<Button type="submit" form="pw-ws-form" disabled={!can} data-testid="workspace-done">{ask?.mode === 'rename' ? 'Rename' : 'Create Workspace'}</Button>
		</Dialog.Footer>
	</Dialog.Content>
</Dialog.Root>

<style>
	.pw-ws-form {
		display: flex;
		flex-direction: column;
		gap: var(--parasol-space-5);
	}
	.pw-ws-field {
		display: flex;
		flex-direction: column;
		gap: var(--parasol-space-2);
	}
	.pw-ws-label {
		font-size: var(--parasol-type-label);
		font-weight: var(--parasol-font-weight-medium);
		color: var(--foreground);
	}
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
