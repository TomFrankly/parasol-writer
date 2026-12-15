<!-- The database app in packages/views/README.md: a page per collection in the sidebar, one ViewHost for the page shown. -->
<script lang="ts">
	import { DesktopShell, Sidebar, SidebarDrawer, SidebarItem, SidebarSection, SyncStatus } from '@parasolui/ui/desktop'
	import { ActionRegistry } from '@parasolui/ui/actions'
	import { viewport } from '@parasolui/ui/viewport'
	import { ViewHost } from '@parasolui/views'
	import { tick } from 'svelte'
	import { PAGES, loans, sync, type Page } from './library.svelte'

	// #region sidebar
	// The page shown is the address's first word: `#/authors/all-authors/2` is Authors.
	const slugOf = () => location.hash.replace(/^#\/?/, '').split(/[/?]/)[0]
	let slug = $state(slugOf())
	const page = $derived(PAGES.find((p) => p.slug === slug) ?? PAGES[0])
	$effect(() => {
		const follow = () => (slug = slugOf())
		addEventListener('hashchange', follow)
		return () => removeEventListener('hashchange', follow)
	})

	let host = $state<ReturnType<typeof ViewHost>>()
	/** Shows a page at the view it was left on, with the keys in its view. */
	async function go(to: Page, after?: () => void) {
		after?.()
		location.hash = to.address.hrefOf(to.views.current)
		slug = to.slug
		await tick()
		host?.focus()
	}
	// #endregion

	// #region late-page
	// The loans are fetched the first time their page shows.
	$effect(() => {
		if (page.source === loans.source) void loans.load()
	})
	// #endregion

	// #region drawer
	const phone = $derived(viewport.size === 'phone')
	let drawerOpen = $state(false)
	// #endregion

	// #region steps
	// Previous and next row while a row's page is open; the page's own ‹ › buttons step too.
	const actions = new ActionRegistry().register(
		{ id: 'row.next', label: 'Next row', group: 'Row', keys: ['J'], enabled: () => !!host?.canStep(1), run: () => host?.step(1) },
		{ id: 'row.previous', label: 'Previous row', group: 'Row', keys: ['K'], enabled: () => !!host?.canStep(-1), run: () => host?.step(-1) },
	)
	// #endregion
</script>

<svelte:window onkeydown={(e) => actions.handleKey(e)} />

<!-- #region nav -->
{#snippet nav(after?: () => void)}
	<SidebarSection label="Library">
		{#each PAGES as p (p.slug)}
			{@const waiting = p.source === loans.source && !loans.ready}
			<SidebarItem icon={p.icon} label={p.label} count={waiting ? undefined : p.source.rows.length.toLocaleString()} active={p === page} onclick={() => go(p, after)} />
		{/each}
	</SidebarSection>
{/snippet}

<DesktopShell fill="window">
	{#snippet sidebar()}
		{#if phone}
			<SidebarDrawer bind:open={drawerOpen} title="Library">{@render nav(() => (drawerOpen = false))}</SidebarDrawer>
		{:else}
			<Sidebar title="Library">{@render nav()}</Sidebar>
		{/if}
	{/snippet}
	<main class="flex min-h-0 min-w-0 flex-1 flex-col">
		{#key page.slug}
			<ViewHost
				bind:this={host}
				source={page.source}
				view={page.views.view}
				views={page.views}
				address={page.address.address}
				loading={page.source === loans.source && !loans.ready}
				error={page.source === loans.source ? loans.failed : null}
				onretry={() => loans.load()}
				onmenu={phone ? () => (drawerOpen = true) : undefined}
			>
				{#snippet end()}<SyncStatus {sync} />{/snippet}
			</ViewHost>
		{/key}
	</main>
</DesktopShell>
<!-- #endregion -->
