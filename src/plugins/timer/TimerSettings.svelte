<!-- The Writing Timer's rows on Settings › Timer: its sounds, where it shows, and what a session does when the app closes. -->
<script lang="ts">
	import { SettingRow } from '@parasolui/ui/desktop'
	import { Switch } from '@parasolui/ui/switch'
	import * as Select from '@parasolui/ui/select'
	import type { PluginApp } from '../../lib/plugins/plugin.svelte'
	import { timerSetting } from './timer'

	let { app }: { app: PluginApp } = $props()
	const CLOSES = [
		{ value: 'pause', label: 'Pause', description: 'Asks to pick up where you left off' },
		{ value: 'stop', label: 'Stop', description: 'Ends the session' },
	] as const
</script>

<SettingRow label="Play sounds" description="A sound when a session starts, and one that ends on zero.">
	<Switch checked={app.timer.sound} onCheckedChange={(v) => app.timer.setSound(v)} aria-label="Play sounds" data-testid="timer-setting-sound" />
</SettingRow>
<SettingRow label="Show in status bar" description="The timer at the end of the line under the page.">
	<Switch bind:checked={timerSetting.current.statusBar} aria-label="Show in status bar" data-testid="timer-setting-status" />
</SettingRow>
<SettingRow label="When the app closes" description="A session running when you close or reload the app. Applies the next time it opens.">
	<Select.Root type="single" value={timerSetting.current.onReload} onValueChange={(v) => v && (timerSetting.current.onReload = v as 'pause' | 'stop')}>
		<Select.Trigger size="sm" aria-label="When the app closes" data-testid="timer-setting-close">{CLOSES.find((c) => c.value === timerSetting.current.onReload)?.label}</Select.Trigger>
		<Select.Content align="end">
			{#each CLOSES as c (c.value)}<Select.Item value={c.value} label={c.label} description={c.description} />{/each}
		</Select.Content>
	</Select.Root>
</SettingRow>
