<script lang="ts">
	import Sidebar from './Sidebar.svelte'
	import type { SidebarButton } from './sidebar'

	let { mode = 'open', buttons }: { mode?: 'open' | 'rail'; buttons: SidebarButton[] } = $props()
</script>

<Sidebar title="Workspace" {mode} {buttons}>
	<div>Body</div>
</Sidebar>
