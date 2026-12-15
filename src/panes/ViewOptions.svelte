<!--
  The notes list's View Options (list-look.svelte.ts): Date, Wrap Titles, Preview, Empty Properties.
  The names are Mail's and Notion's (Mail's List Preview, Notion's Wrap and Empty properties).
-->
<script lang="ts">
	import { SettingRow } from '@parasolui/ui/desktop'
	import { Switch } from '@parasolui/ui/switch'
	import * as Select from '@parasolui/ui/select'
	import { listLook, setListLook, type ListLook } from '../lib/workspace/list-look.svelte'

	const DATES = [
		{ value: 'beside', label: 'Beside Title' },
		{ value: 'above', label: 'Above Title' },
	]
	const PREVIEWS = [
		{ value: '0', label: 'None' },
		{ value: '1', label: '1 Line' },
		{ value: '2', label: '2 Lines' },
		{ value: '3', label: '3 Lines' },
	]
	const look = $derived(listLook.current)
</script>

<div class="pw-view-options" data-testid="view-options-panel">
	<SettingRow label="Date" size="sm">
		<Select.Root type="single" value={look.dateAbove ? 'above' : 'beside'} onValueChange={(v) => v && setListLook({ dateAbove: v === 'above' })}>
			<Select.Trigger size="sm" aria-label="Date" data-testid="view-date">{look.dateAbove ? 'Above Title' : 'Beside Title'}</Select.Trigger>
			<Select.Content align="end">
				{#each DATES as d (d.value)}<Select.Item value={d.value} label={d.label} />{/each}
			</Select.Content>
		</Select.Root>
	</SettingRow>
	<SettingRow label="Wrap Titles" size="sm">
		<Switch checked={look.wrapTitles} onCheckedChange={(v) => setListLook({ wrapTitles: v })} aria-label="Wrap Titles" data-testid="view-wrap" />
	</SettingRow>
	<SettingRow label="Preview" size="sm">
		<Select.Root type="single" value={String(look.preview)} onValueChange={(v) => v && setListLook({ preview: Number(v) as ListLook['preview'] })}>
			<Select.Trigger size="sm" aria-label="Preview" data-testid="view-preview">{PREVIEWS[look.preview].label}</Select.Trigger>
			<Select.Content align="end">
				{#each PREVIEWS as p (p.value)}<Select.Item value={p.value} label={p.label} />{/each}
			</Select.Content>
		</Select.Root>
	</SettingRow>
	<SettingRow label="Empty Properties" size="sm" disabled={look.preview > 0} reason="Needs Preview set to None">
		<Switch checked={look.empty && look.preview === 0} disabled={look.preview > 0} onCheckedChange={(v) => setListLook({ empty: v })} aria-label="Empty Properties" data-testid="view-empty" />
	</SettingRow>
</div>

<style>
	.pw-view-options {
		display: flex;
		flex-direction: column;
		padding: var(--parasol-space-2) var(--parasol-space-3);
	}
</style>
