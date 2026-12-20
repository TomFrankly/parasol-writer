<!--
  Settings › Backups: automatic backups of a Notes or Block Tree workspace to a folder on disk
  (backup/backups.svelte.ts). The folder is chosen once; after that a changed workspace is backed up
  every 15 minutes, and the older backups thin out. Restore brings any backup in the folder back as
  a new workspace. A browser that can't write to a folder gets Download Backup instead.
-->
<script lang="ts">
	import { SettingRow } from '@parasolui/ui/desktop'
	import { Button } from '@parasolui/ui/button'
	import * as Select from '@parasolui/ui/select'
	import { relativeText } from '@parasolui/ui/value'
	import { backups, type SavedBackup } from '../lib/backup/backups.svelte'
	import { inVault } from '../lib/workspace/roots'
	import { isNativeApp } from '../lib/native'
	import { toaster } from '../toaster'

	let {
		ondownload,
		onrestored,
	}: {
		/** Download Backup: the workspace as one file. */
		ondownload: () => void
		/** A backup came back as a new workspace: the window switches to it. */
		onrestored: (workspace: string) => void
	} = $props()

	const vault = inVault()
	let picked = $state('')
	let restoring = $state(false)
	const keyOf = (b: SavedBackup) => `${b.dir}/${b.name}`
	const when = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' })
	const labelOf = (b: SavedBackup) => `${b.workspace} · ${when.format(b.at)}${b.manual ? ' · Manual' : ''}`
	const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1)
	const chosen = $derived(backups.saved.find((b) => keyOf(b) === picked))
	$effect(() => {
		void backups.refresh().catch(() => {})
	})
	const lastText = $derived(backups.busy ? 'Backing up…' : backups.last ? `Last backup: ${lower(relativeText(backups.last))}.` : 'Not backed up yet.')

	async function backUpNow() {
		try {
			if ((await backups.run(true)) === 'saved') toaster.success('Backup saved', { description: backups.folder ?? undefined })
		} catch (e) {
			toaster.error((e as Error).message)
		}
	}
	async function restore() {
		if (!chosen) return
		restoring = true
		try {
			let missing = 0
			const id = await backups.restore(chosen, (n) => (missing = n))
			if (missing) toaster.show({ status: 'info', title: `${missing} ${missing === 1 ? 'file wasn’t' : 'files weren’t'} in the backup folder`, description: 'The rest of the workspace was restored.' })
			onrestored(id)
		} catch (e) {
			toaster.error((e as Error).message)
		} finally {
			restoring = false
		}
	}
</script>

<section class="pw-settings-section" aria-labelledby="pw-settings-backups">
	<h2 class="pw-settings-heading" id="pw-settings-backups">Automatic Backups</h2>
	{#if !backups.can}
		<SettingRow label="Backup folder" description={isNativeApp() ? 'The phone app can’t back up to a folder yet. Download a backup now and then to keep a copy.' : 'This browser can’t save to a folder on its own. Download a backup now and then to keep a copy; Chrome and Edge can back up automatically.'}>
			{#if vault}<Button variant="outline" size="sm" onclick={ondownload} data-testid="backups-download">Download Backup</Button>{/if}
		</SettingRow>
	{:else}
		<SettingRow
			label="Backup folder"
			description={backups.folder
				? 'Notes and Block Tree workspaces are backed up here every 15 minutes while they change. Older backups thin out: one an hour for a day, one a day for a month, one a week for a year, then one a year.'
				: 'Notes and Block Tree workspaces are kept in this browser, which can clear them. Choose a folder on this computer and they’re backed up to it every 15 minutes while they change.'}
		>
			<div class="pw-backup-actions">
				{#if backups.folder}<span class="pw-backup-folder" data-testid="backups-folder">{backups.folder}</span>{/if}
				<Button variant="outline" size="sm" onclick={() => void backups.choose()} data-testid="backups-choose">{backups.folder ? 'Change…' : 'Choose Folder…'}</Button>
				{#if backups.folder}<Button variant="ghost" size="sm" onclick={() => void backups.turnOff()} data-testid="backups-off">Turn Off</Button>{/if}
			</div>
		</SettingRow>
		{#if backups.access === 'ask'}
			<SettingRow label="Backups are paused" description="The browser needs your permission again before it can save to the folder.">
				<Button size="sm" onclick={() => void backups.allow()} data-testid="backups-allow">Allow</Button>
			</SettingRow>
		{:else if backups.folder && vault}
			<SettingRow label="This workspace" description={backups.error ?? lastText}>
				<Button variant="outline" size="sm" disabled={backups.busy} onclick={() => void backUpNow()} data-testid="backups-now">Back Up Now</Button>
			</SettingRow>
		{/if}
		{#if backups.folder && !vault}
			<p class="pw-backup-note">This workspace is Markdown files in your own folders, so it isn’t backed up here.</p>
		{/if}
	{/if}
</section>

{#if backups.can && backups.access === 'ok' && backups.saved.length}
	<section class="pw-settings-section pw-settings-after" aria-labelledby="pw-settings-restore">
		<h2 class="pw-settings-heading" id="pw-settings-restore">Restore</h2>
		<SettingRow label="Restore a backup" description="The backup opens as a new workspace beside the ones you have. Nothing is replaced.">
			<div class="pw-backup-actions">
				<Select.Root type="single" bind:value={picked}>
					<Select.Trigger size="sm" aria-label="Backup to restore" data-testid="backups-pick">{chosen ? labelOf(chosen) : 'Choose…'}</Select.Trigger>
					<Select.Content align="end">
						{#each backups.saved as b (keyOf(b))}<Select.Item value={keyOf(b)} label={labelOf(b)} />{/each}
					</Select.Content>
				</Select.Root>
				<Button variant="outline" size="sm" disabled={!chosen || restoring} onclick={() => void restore()} data-testid="backups-restore">Restore</Button>
			</div>
		</SettingRow>
	</section>
{/if}

<style>
	.pw-backup-actions {
		display: flex;
		align-items: center;
		gap: var(--parasol-space-2);
	}
	.pw-backup-folder,
	.pw-backup-note {
		font-size: var(--parasol-type-label);
		color: var(--muted-foreground);
	}
	.pw-backup-note {
		margin: 0;
	}
</style>
