<script lang="ts">
	import SettingRow from './SettingRow.svelte'
	import { settingRows } from './setting-keys'

	let { sync = $bindable(true), cellular = $bindable(false) }: { sync?: boolean; cellular?: boolean } = $props()
</script>

<div {@attach settingRows()}>
	<SettingRow label="Sync" badge="New"><button type="button" role="switch" aria-checked={sync} onclick={() => (sync = !sync)}>Sync</button></SettingRow>
	<SettingRow label="Sync over cellular" sub disabled={!sync} reason="Turn on Sync first" description="Uses your data plan.">
		<button type="button" role="switch" aria-checked={cellular} onclick={() => (cellular = !cellular)}>Cellular</button>
	</SettingRow>
</div>
