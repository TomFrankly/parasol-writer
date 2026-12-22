<script lang="ts">
	import { DesktopShell, Sidebar, SidebarItem } from '@parasolui/ui/desktop'
	import ViewHost from './ViewHost.svelte'
	import { MemorySource } from './sources/memory.svelte'
	import { makeView, type Field } from './core'

	let { sidebarToggle = true }: { sidebarToggle?: boolean } = $props()
	const FIELDS: Field[] = [{ id: 'name', name: 'Name', type: 'text', primary: true }]
	const source = new MemorySource(FIELDS, [{ id: 'r1', values: { name: 'One' } }])
	const view = $state(makeView(FIELDS, { kind: 'list' }))
</script>

<DesktopShell>
	{#snippet sidebar()}
		<Sidebar title="Notes" collapse="hidden" mode="hidden">
			<SidebarItem icon="lucide:folder" label="All notes" />
		</Sidebar>
	{/snippet}
	<ViewHost {source} {view} {sidebarToggle} />
</DesktopShell>
