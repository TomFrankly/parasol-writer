<!--
  New Workspace, and Rename Workspace. A new one is named and built on one kind of vault, picked
  from a card each: Markdown Files (a folder on this device or this browser's storage, as a VS Code
  workspace, no sync), Notes (Markdown notes in one database in this browser) or Block Tree (pages
  inside pages, as Notion's, in one database in this browser). Where a Markdown workspace's notes
  live is picked on its first screen, from a click, since the folder picker needs one.
-->
<script lang="ts">
	import { WORKSPACE_KINDS } from '../lib/workspace/kinds'
	import * as Dialog from '@parasolui/ui/dialog'
	import { Button } from '@parasolui/ui/button'
	import { Input } from '@parasolui/ui/input'
	import { Label } from '@parasolui/ui/label'
	import WorkspaceKindCards from './WorkspaceKindCards.svelte'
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

	const KINDS = WORKSPACE_KINDS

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
					<WorkspaceKindCards bind:kind labelledby="pw-ws-kind" />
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
</style>
