<!--
  Settings › Account's sync part: the open workspace's Sync switch and how it's going, and the
  workspaces on the account, each downloaded to this device or deleted from the account.
-->
<script lang="ts">
	import { SettingRow } from '@parasolui/ui/desktop'
	import { Button } from '@parasolui/ui/button'
	import { Switch } from '@parasolui/ui/switch'
	import * as Dialog from '@parasolui/ui/dialog'
	import { relativeText } from '@parasolui/ui/value'
	import { fileSize } from '../lib/workspace/attachments.svelte'
	import { isNotes } from '../lib/workspace/roots'
	import { workspaces } from '../lib/workspace/workspaces.svelte'
	import { sync } from '../lib/sync/sync.svelte'
	import { SyncProblem } from '../lib/sync/transport'
	import { syncText } from '../lib/sync/words'
	import type { AccountWorkspace, WorkspaceInfo } from '../lib/sync/protocol'
	import { toaster } from '../toaster'

	let {
		onopen,
		onsignedout,
	}: {
		/** Switches the window to a workspace here. */
		onopen: (id: string) => void
		/** The sign-in has ended, with what to say about it. */
		onsignedout: (message: string) => void
	} = $props()

	const space = $derived(workspaces.info)
	let busy = $state(false)
	let problem = $state<string | null>(null)
	let list = $state.raw<AccountWorkspace[] | null>(null)
	let info = $state.raw<WorkspaceInfo | null>(null)
	/** The workspace being downloaded, and how far it is. */
	let coming = $state<{ id: string; done: number } | null>(null)
	let deleting = $state<AccountWorkspace | null>(null)
	const now = $derived(syncText(sync.status))

	const read = async () => {
		const api = await sync.reach()
		list = await api.workspaces()
	}
	function failed(e: unknown) {
		if (e instanceof SyncProblem && e.why === 'signin') onsignedout(e.message)
		else problem = (e as Error).message
	}
	$effect(() => void read().catch(failed))
	// Its size, read again each time it has caught up.
	const id = $derived(sync.on ? space.sync?.id : undefined)
	$effect(() => {
		void sync.status.at
		if (!id) return void (info = null)
		if (sync.status.state !== 'on') return
		void sync.reach().then((api) => api.workspace(id)).then((w) => (info = w), () => {})
	})
	async function act(go: () => Promise<unknown>) {
		busy = true
		problem = null
		try {
			await go()
			await read()
		} catch (e) {
			failed(e)
		} finally {
			busy = false
		}
	}
	async function download(w: AccountWorkspace) {
		coming = { id: w.id, done: 0 }
		await act(async () => {
			const here = await sync.download(w, (done) => (coming = { id: w.id, done }))
			toaster.success(`“${w.name}” is ${workspaces.kept()}`, { action: { label: 'Open', onClick: () => onopen(here) } })
		})
		coming = null
	}
	const localOf = (w: AccountWorkspace) => workspaces.list.find((x) => x.sync?.id === w.id)
	const files = (n: number) => `${n} ${n === 1 ? 'file' : 'files'}`
	async function copyId() {
		await navigator.clipboard.writeText(info!.object)
		toaster.success('Durable Object ID copied')
	}
</script>

<section class="pw-settings-section pw-settings-after" aria-labelledby="pw-settings-sync">
	<h2 class="pw-settings-heading" id="pw-settings-sync">Sync</h2>
	{#if !isNotes()}
		<p class="pw-sync-note">Only Notes workspaces sync for now.</p>
	{:else}
		<SettingRow label="Sync “{space.name}”" description={sync.on ? 'Turning this off keeps the notes here and on your account.' : 'Keeps this workspace the same on every device you turn it on for. Its notes, images and recordings are uploaded to your private copy.'}>
			<Switch checked={sync.on} disabled={busy} aria-label="Sync this workspace" onCheckedChange={(on) => void act(() => (on ? sync.turnOn() : sync.turnOff()))} data-testid="sync-switch" />
		</SettingRow>
		{#if sync.on}
			<SettingRow label={now.title} description={now.text ?? (sync.status.at ? `Last synced ${relativeText(sync.status.at).replace(/^./, (c) => c.toLowerCase())}.` : undefined)}>
				<Button variant="outline" size="sm" disabled={sync.status.state === 'syncing'} onclick={() => void sync.now()} data-testid="sync-now">Sync Now</Button>
			</SettingRow>
			{#each sync.status.skipped as s (s.key)}
				<p class="pw-sync-note">{s.why}</p>
			{/each}
			{#if info}
				<SettingRow label="On your account" description="{fileSize(info.size)} of notes{info.media ? ` and ${files(info.media)} (${fileSize(info.mediaSize)})` : ''}. In Cloudflare’s dashboard, this workspace is the Durable Object with this ID.">
					<Button variant="outline" size="sm" onclick={() => void copyId()} data-testid="sync-object">Copy ID</Button>
				</SettingRow>
			{/if}
		{/if}
	{/if}
	{#if problem}<p class="pw-sync-problem" role="alert">{problem}</p>{/if}
</section>

{#if list?.length}
	<section class="pw-settings-section pw-settings-after" aria-labelledby="pw-settings-account-workspaces">
		<h2 class="pw-settings-heading" id="pw-settings-account-workspaces">Workspaces on Your Account</h2>
		{#each list as w (w.id)}
			{@const local = localOf(w)}
			<SettingRow label={w.name} description={coming?.id === w.id ? `Downloading… ${Math.round(coming.done * 100)}%` : local ? (local.id === space.id ? 'Open now.' : `Also ${workspaces.kept()}.`) : `Not ${workspaces.kept()}.`}>
				<div class="pw-sync-actions">
					{#if !local}
						<Button variant="outline" size="sm" disabled={busy} onclick={() => void download(w)} data-testid="account-download">Download</Button>
					{:else if local.id !== space.id}
						<Button variant="outline" size="sm" disabled={busy} onclick={() => onopen(local.id)} data-testid="account-open">Open</Button>
					{/if}
					<Button variant="ghost" size="sm" disabled={busy} onclick={() => (deleting = w)} data-testid="account-delete">Delete…</Button>
				</div>
			</SettingRow>
		{/each}
	</section>
{/if}

<Dialog.Root bind:open={() => !!deleting, (v) => !v && (deleting = null)}>
	<Dialog.Content placement="card" variant="confirm" showCloseButton={false} growCard={false} data-testid="account-delete-ask">
		<Dialog.Title>Delete “{deleting?.name}” from your account?</Dialog.Title>
		<Dialog.Description>Its notes, images and recordings are deleted from your private copy, and it stops syncing everywhere. Devices that have it keep their own copy. {deleting && !localOf(deleting) ? `It isn’t ${workspaces.kept()}.` : ''}</Dialog.Description>
		<Dialog.Footer>
			<Button variant="outline" onclick={() => (deleting = null)}>Cancel</Button>
			<Dialog.Action destructive onclick={() => {
				const w = deleting!
				deleting = null
				void act(() => sync.remove(w.id))
			}} data-testid="account-delete-go">Delete</Dialog.Action>
		</Dialog.Footer>
	</Dialog.Content>
</Dialog.Root>

<style>
	.pw-sync-actions {
		display: flex;
		align-items: center;
		gap: var(--parasol-space-1);
	}
	.pw-sync-note,
	.pw-sync-problem {
		margin: 0;
		padding-block: var(--parasol-space-2);
		font-size: var(--parasol-type-label);
		color: var(--muted-foreground);
		overflow-wrap: anywhere;
	}
	.pw-sync-problem {
		color: var(--destructive);
	}
</style>
