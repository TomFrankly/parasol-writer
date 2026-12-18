<!--
  Settings › Workspace: the current workspace's name, its icon (an emoji, an icon, or a picture of
  your own; shown in the workspace switcher) and its type, which is set when it's made.
-->
<script lang="ts">
	import { SettingRow } from '@parasolui/ui/desktop'
	import { Input } from '@parasolui/ui/input'
	import { Button } from '@parasolui/ui/button'
	import { ParasolIcon } from '@parasolui/ui/icon'
	import { EditableIcon } from '@parasolui/ui/icon-picker'
	import { workspaces } from '../lib/workspace/workspaces.svelte'
	import { smallIcon, workspaceKind } from '../lib/workspace/kinds'
	import { toaster } from '../toaster'
	import WorkspaceMark from './WorkspaceMark.svelte'

	const space = $derived(workspaces.info)
	const kind = $derived(workspaceKind(space.kind))
	let picking = $state(false)
	let anchor = $state<HTMLElement | null>(null)
	async function upload(file: File) {
		try {
			workspaces.setIcon(space.id, { type: 'picture', src: await smallIcon(file), title: file.name })
			picking = false
		} catch {
			toaster.error('That image couldn’t be read.')
		}
	}
</script>

<section class="pw-settings-section" aria-labelledby="pw-settings-workspace">
	<h2 class="pw-settings-heading" id="pw-settings-workspace">Workspace</h2>
	<SettingRow label="Name">
		<Input class="w-56" value={space.name} aria-label="Workspace name" onchange={(e) => workspaces.rename(space.id, e.currentTarget.value)} data-testid="settings-workspace-name" />
	</SettingRow>
	<SettingRow label="Icon" description="Shown beside the workspace’s name in the switcher. An emoji, an icon, or an image of your own.">
		<span class="pw-ws-icon">
			<WorkspaceMark {space} large />
			<span bind:this={anchor}>
				<Button variant="outline" size="sm" onclick={() => (picking = true)} data-testid="settings-workspace-icon">{space.icon ? 'Change…' : 'Choose…'}</Button>
			</span>
			{#if space.icon}<Button variant="ghost" size="sm" onclick={() => workspaces.setIcon(space.id, null)} data-testid="settings-workspace-icon-remove">Remove</Button>{/if}
			<EditableIcon value={null} bind:open={picking} {anchor} label="Workspace icon" onchange={(icon) => workspaces.setIcon(space.id, icon)} onupload={(f) => void upload(f)} />
		</span>
	</SettingRow>
	<SettingRow label="Workspace type" description={kind.text}>
		<span class="pw-ws-kind" data-testid="settings-workspace-type"><ParasolIcon name={kind.icon} class="size-4 text-muted-foreground" />{kind.title}</span>
	</SettingRow>
</section>

<style>
	.pw-ws-icon,
	.pw-ws-kind {
		display: flex;
		align-items: center;
		gap: var(--parasol-space-2);
	}
	.pw-ws-kind {
		font-weight: var(--parasol-font-weight-medium);
	}
</style>
