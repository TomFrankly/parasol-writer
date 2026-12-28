<!--
  A database view block in a page (the editor's `database` node, drawn through `databaseBlocks`):
  the database's name, then ViewHost with the block's tabs (its saved views, the kit's own tab
  strip and toolbar, + to add a view), and the view itself, in the page's flow at a height of its
  own with its own scrolling and row windows.

  - A new block asks which database first (DatabasePicker).
  - A database this person can't open is a quiet "No access" line, never an error.
  - The view mounts once the block comes within a screen or so of being seen, and lets go of its
    rows when it is far off-screen again; the block keeps its height meanwhile, so nothing jumps.
  - A row opened in the view shows where the app shows rows (`host.openRow`), as from the
    database's own page.
  - A linked view (`host.linked`: its database lives elsewhere, not inside this page) shows where its
    rows come from: its name is a source link, ↗ and the database's name, that opens the database
    (`host.openDatabase`; ⌘-click a new tab, a middle-click a tab behind). An inline database's
    name is plain.
  - Presses, keys and drags inside the view are the view's own, never the page editor's; a press
    on the block's name row selects the block, as a click on any atom block does.
-->
<script lang="ts">
	import { ParasolIcon } from '@parasolui/ui/icon'
	import * as ContextMenu from '@parasolui/ui/context-menu'
	import type { IconName } from '@parasolui/ui/icon'
	import type { DatabaseBlockProps } from '@parasolui/editor'
	import { shellTooltip } from '@parasolui/ui/desktop'
	import { appHref } from '@parasolui/ui/value'
	import ViewHost from '../ViewHost.svelte'
	import DatabasePicker from './DatabasePicker.svelte'
	import { BlockViews } from './block-views.svelte'
	import type { DatabaseBlockHost, DatabaseBlockRef, DatabaseHandle } from './host'
	import { blockHeight, scrollParent } from './layout'

	let props: DatabaseBlockProps & {
		/** The app's side (`databaseBlocks(host)`): its databases, a handle on each, and where a row's page opens. */
		host: DatabaseBlockHost
	} = $props()
	const host = $derived(props.host)

	const got = $derived(props.database ? host.database(props.database) : null)
	const handle = $derived<DatabaseHandle | null>(got && got !== 'no-access' ? got : null)
	const noAccess = $derived(got === 'no-access')
	/** A linked view: the database lives elsewhere, so the name is its source link. */
	const linked = $derived(!!props.database && !!host.openDatabase && !!host.linked?.(props.database))
	const sourceHref = $derived(linked ? (appHref(host.databaseHref?.(props.database)) ?? undefined) : undefined)
	function openSource(e: MouseEvent) {
		// ⌘-click, Ctrl-click and a middle-click are the app's new tab, not the browser's.
		if (e.button > 1) return
		e.preventDefault()
		host.openDatabase?.(props.database, e)
	}

	const views = new BlockViews(
		() => props,
		() => handle,
		() => host.tabKey?.(props.blockId) ?? `parasol:database-tab:${props.blockId}`,
	)
	const view = $derived(views.view)

	// Mounted near the screen, let go far from it.
	let el = $state<HTMLElement>()
	let near = $state(false)
	$effect(() => {
		const target = el
		if (!target || typeof IntersectionObserver === 'undefined') {
			near = true
			return
		}
		const root = scrollParent(target)
		const come = new IntersectionObserver((es) => es.some((e) => e.isIntersecting) && (near = true), { root, rootMargin: '800px 0px' })
		const go = new IntersectionObserver((es) => es.every((e) => !e.isIntersecting) && (near = false), { root, rootMargin: '2400px 0px' })
		come.observe(target)
		go.observe(target)
		return () => {
			come.disconnect()
			go.disconnect()
		}
	})

	const height = $derived(blockHeight(view?.kind, handle?.source ?? null))

	// The names the page keeps for its Markdown mirror and search follow the database's, quietly.
	$effect(() => {
		if (props.readOnly || !handle || !near) return
		const title = handle.name
		const names: Record<string, string> = {}
		for (const v of views.all) names[v.id] = v.name
		const stale = (title && title !== props.title) || props.tabs.some((t) => names[t.view] && names[t.view] !== t.name)
		if (!stale) return
		const t = setTimeout(() => props.refreshNames(title, names), 1000)
		return () => clearTimeout(t)
	})

	/** The block as its menu's actions see it. */
	const ref = (): DatabaseBlockRef => ({
		database: props.database,
		blockId: props.blockId,
		view: view ?? undefined,
		tabs: props.tabs.map((t) => t.view),
		default: props.default,
		readOnly: props.readOnly,
		linked,
		remove: () => props.remove(),
		setDefault: (v) => props.setDefault(v),
		select: () => props.select(),
	})
	let menuOpen = $state(false)

	/** Keys the view handles go no further: the page around it (its row page, its view) mustn't take them too. */
	const VIEW_KEYS = new Set(['Escape', 'Enter', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End', 'PageUp', 'PageDown', 'Delete', 'Backspace', 'Tab', ' '])
	function keep(e: KeyboardEvent) {
		if (VIEW_KEYS.has(e.key) && !e.metaKey && !e.ctrlKey) e.stopPropagation()
	}
</script>

<!-- A right-click in the block is the block's own (its name's menu, a row's menu), never the page editor's text menu. -->
<div class="parasol-db-block" bind:this={el} oncontextmenu={(e) => e.stopPropagation()} role="presentation" data-database-view={props.database || undefined} data-selected={props.selected || undefined}>
	{#if props.pending && !props.database}
		{#if props.readOnly}
			<p class="parasol-db-block-quiet" data-testid="database-empty">Empty database view</p>
		{:else}
			<div data-database-body>
				<DatabasePicker {host} pending={props.pending} onpick={(db, name, tabs) => props.setDatabase(db, name, tabs)} oncancel={props.remove} />
			</div>
		{/if}
	{:else if noAccess}
		<p class="parasol-db-block-quiet" data-testid="database-no-access"><ParasolIcon name="lucide:lock" class="size-4" />No access</p>
	{:else}
		<!-- A press on the name row selects the block (the editor's own click on an atom); a right-click or its ⋯ opens the block's menu. -->
		{#snippet titleRow(rest: Record<string, unknown> = {})}
			<div {...rest} class="parasol-db-block-title" data-testid="database-title">
				{#if linked}
					<!-- The source link: its own press, never the block's selection (data-database-body). -->
					<a class="parasol-db-block-source" href={sourceHref} data-database-body data-testid="database-source" onclick={openSource} onauxclick={openSource} {@attach shellTooltip({ text: 'View database' })}>
						<ParasolIcon name="lucide:arrow-up-right" class="size-4 shrink-0 opacity-70" />
						<span class="parasol-db-block-name">{handle?.name ?? props.title ?? 'Database'}</span>
					</a>
				{:else}
					<ParasolIcon name={(handle?.icon ?? 'lucide:database') as IconName} class="size-4 shrink-0 opacity-70" />
					<span class="parasol-db-block-name">{handle?.name ?? props.title ?? 'Database'}</span>
				{/if}
				{#if host.menu}<span class="parasol-db-block-grip" data-database-body><ContextMenu.Grip label="Block menu" icon="lucide:ellipsis" value={props.blockId} data-testid="database-menu" /></span>{/if}
			</div>
		{/snippet}
		{#if host.menu}
			{@const menu = host.menu}
			<ContextMenu.Root bind:open={menuOpen}>
				<ContextMenu.Trigger value={props.blockId}>
					{#snippet child({ props: tp })}{@render titleRow(tp)}{/snippet}
				</ContextMenu.Trigger>
				<ContextMenu.Content class="min-w-56" data-testid="database-block-menu">
					{#if menuOpen}
						{@const b = ref()}
						<ContextMenu.Actions actions={menu.actions} ids={menu.ids(b)} danger={menu.danger} within={menu.within(b)} />
					{/if}
				</ContextMenu.Content>
			</ContextMenu.Root>
		{:else}
			{@render titleRow()}
		{/if}
		<div class="parasol-db-block-body" data-database-body style:height="{height}px" onkeydown={keep} role="presentation">
			{#if handle && near && view}
				<ViewHost
					source={handle.source ?? emptySource}
					loading={!handle.source}
					{view}
					{views}
					rowIn="app"
					filterBar={false}
					viewMin={240}
					toaster={host.toaster}
					fieldMenu={handle.fieldMenu}
					formulaEditor={handle.formulaEditor}
					deleteWords={handle.deleteWords}
					onopen={(row) => host.openRow?.(props.database, view, row)}
				/>
			{:else if handle && !view}
				<p class="parasol-db-block-quiet" data-testid="database-no-views">This block’s views were deleted.</p>
			{:else}
				<div class="parasol-db-block-wait" aria-hidden="true"></div>
			{/if}
		</div>
	{/if}
</div>

<script lang="ts" module>
	import { MemorySource } from '../sources/memory.svelte'
	/** Stands in while the database's rows are on their way. */
	const emptySource = new MemorySource([{ id: 'name', name: 'Name', type: 'text', primary: true }], [])
</script>

<style>
	.parasol-db-block {
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
		margin: 0.5rem 0;
		cursor: default;
		user-select: none;
		/* Not the page editor's pre-wrapped text: the view's markup has spaces between its parts that must not draw. */
		white-space: normal;
	}
	.parasol-db-block-title {
		display: flex;
		align-items: center;
		gap: 0.375rem;
		font-weight: 600;
		font-size: var(--parasol-type-title);
		padding: 0.25rem 0;
	}
	.parasol-db-block-title {
		min-width: 0;
		white-space: nowrap;
	}
	.parasol-db-block-name {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	/* ↗ Name: the database a linked view shows, quiet until pointed at. */
	.parasol-db-block-source {
		display: inline-flex;
		align-items: center;
		gap: 0.25rem;
		min-width: 0;
		color: inherit;
		text-decoration: none;
		border-radius: var(--radius-sm, 0.25rem);
	}
	.parasol-db-block-source .parasol-db-block-name {
		text-decoration: underline;
		text-decoration-color: color-mix(in oklab, currentColor 30%, transparent);
		text-underline-offset: 0.2em;
	}
	@media (hover: hover) {
		.parasol-db-block-source:hover .parasol-db-block-name {
			text-decoration-color: currentColor;
		}
	}
	.parasol-db-block-source:focus-visible {
		outline: var(--parasol-focus-ring-width) solid var(--parasol-focus-ring-color);
		outline-offset: 2px;
	}
	.parasol-db-block-grip {
		display: inline-flex;
		margin-inline-start: auto;
		opacity: 0;
	}
	.parasol-db-block-title:hover .parasol-db-block-grip,
	.parasol-db-block-grip:focus-within,
	.parasol-db-block[data-selected] .parasol-db-block-grip {
		opacity: 1;
	}
	.parasol-db-block-body {
		display: flex;
		flex-direction: column;
		min-height: 0;
		overflow: hidden;
		user-select: text;
		border-bottom: 1px solid var(--border);
	}
	.parasol-db-block-wait {
		flex: 1;
	}
	.parasol-db-block-quiet {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		margin: 0;
		padding: 0.75rem;
		border: 1px solid var(--border);
		border-radius: var(--radius-md, 0.5rem);
		color: var(--muted-foreground);
	}
</style>
