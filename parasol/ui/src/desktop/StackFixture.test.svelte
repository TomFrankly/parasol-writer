<!-- A DesktopShell with `stack`, for stack.test.ts: two rows that go somewhere, one that acts in place, a tab bar and home's search. -->
<script lang="ts">
	import DesktopShell from './DesktopShell.svelte'
	import PageHeader from './PageHeader.svelte'
	import Sidebar from './Sidebar.svelte'
	import SidebarItem from './SidebarItem.svelte'
	import SidebarSection from './SidebarSection.svelte'
	import TabBar from './TabBar.svelte'
	import StackProbe from './StackProbe.test.svelte'

	let { embedded = true, fill = 'parent', searched = [] }: { embedded?: boolean; fill?: 'parent' | 'window'; searched?: string[] } = $props()
	let pushed = $state(false)
	let narrow = $state(false)
	let page = $state('mail')
	let tab = $state('home')
</script>

<DesktopShell stack {embedded} {fill} bind:pushed bind:narrow onsearch={() => searched.push('home')}>
	{#snippet sidebar()}
		<Sidebar title="Acme">
			<SidebarSection>
				<SidebarItem icon="lucide:mail" label="Mail" active={page === 'mail'} onclick={() => (page = 'mail')} />
				<SidebarItem icon="lucide:folder" label="Files" active={page === 'files'} onclick={() => (page = 'files')} />
				<SidebarItem icon="lucide:search" label="Find" push={false} onclick={() => searched.push('row')} />
			</SidebarSection>
		</Sidebar>
	{/snippet}
	{#snippet tabBar()}
		<TabBar items={[{ id: 'home', label: 'Home', icon: 'lucide:house' }, { id: 'new', label: 'New', icon: 'lucide:plus', onclick: () => (pushed = true) }]} bind:value={tab} />
	{/snippet}
	<PageHeader title={page} sidebarToggle />
	<StackProbe />
</DesktopShell>
<p data-testid="state">{pushed ? 'page' : 'home'} {narrow ? 'narrow' : 'wide'}</p>
