<script lang="ts">
	import Sidebar from './Sidebar.svelte'
	import SidebarItem from './SidebarItem.svelte'
	import SidebarSection from './SidebarSection.svelte'

	let { open = $bindable(true) }: { open?: boolean } = $props()
</script>

<Sidebar title="Notes">
	<SidebarSection label="Folders" collapsible bind:open>
		<SidebarItem icon="lucide:folder" label="Work" />
		<SidebarItem icon="lucide:folder" label="Home" />
	</SidebarSection>
	<SidebarSection label="Tags">
		<SidebarItem icon="lucide:tag" label="Ideas" />
	</SidebarSection>
</Sidebar>
