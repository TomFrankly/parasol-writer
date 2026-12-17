<!-- The Code Files plugin's rows on Settings › Plugins: word wrap and more file extensions (line numbers, the minimap, margins and the title are Plain Text Mode's). -->
<script lang="ts">
	import { SettingRow } from '@parasolui/ui/desktop'
	import { Switch } from '@parasolui/ui/switch'
	import { Input } from '@parasolui/ui/input'
	import { CODE_EXTENSIONS, parseExtensions } from '../../lib/code/code-file'
	import type { PluginApp } from '../../lib/plugins/plugin.svelte'
	import { codeSettings } from './settings'

	// The rows read their own settings, not the app's.
	let {}: { app: PluginApp } = $props()

	const s = $derived(codeSettings.current)
</script>

<SettingRow label="Word wrap" description="Long lines wrap to the page instead of running off it.">
	<Switch bind:checked={s.wrap} aria-label="Word wrap" data-testid="code-setting-wrap" />
</SettingRow>
<SettingRow label="Additional file extensions" description="Open these as code too, separated by commas. Already included: {CODE_EXTENSIONS.join(', ')}.">
	<Input class="pw-code-extra" value={s.extra} placeholder="astro, gql" aria-label="Additional file extensions" onchange={(e) => (s.extra = parseExtensions(e.currentTarget.value).join(', '))} data-testid="code-setting-extra" />
</SettingRow>

<style>
	:global(.pw-code-extra) {
		width: calc(var(--parasol-space-16) * 3);
	}
</style>
