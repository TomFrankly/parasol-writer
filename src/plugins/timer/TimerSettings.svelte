<!-- The Writing Timer's rows on Settings › Plugins: its sounds, and whether it shows in the status bar. -->
<script lang="ts">
	import { SettingRow } from '@parasolui/ui/desktop'
	import { Switch } from '@parasolui/ui/switch'
	import type { PluginApp } from '../../lib/plugins/plugin.svelte'
	import { timerSetting } from './timer'

	let { app }: { app: PluginApp } = $props()
</script>

<SettingRow label="Play sounds" description="A sound when a session starts, and one that ends on zero.">
	<Switch checked={app.timer.sound} onCheckedChange={(v) => app.timer.setSound(v)} aria-label="Play sounds" data-testid="timer-setting-sound" />
</SettingRow>
<SettingRow label="Show in status bar" description="The timer at the end of the line under the page.">
	<Switch bind:checked={timerSetting.current.statusBar} aria-label="Show in status bar" data-testid="timer-setting-status" />
</SettingRow>
