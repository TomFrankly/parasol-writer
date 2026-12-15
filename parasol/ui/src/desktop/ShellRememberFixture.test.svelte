<script lang="ts">
	import DesktopShell from './DesktopShell.svelte'
	import DockPane from './DockPane.svelte'
	import Sidebar from './Sidebar.svelte'

	let { embedded = false, remember }: { embedded?: boolean; remember?: boolean } = $props()
</script>

<DesktopShell {embedded} {remember}>
	{#snippet sidebar()}<Sidebar id="fixture" title="App" width={240}></Sidebar>{/snippet}
	<DockPane id="fixture" side="end" label="Inspector width"><p>inspector</p></DockPane>
</DesktopShell>
