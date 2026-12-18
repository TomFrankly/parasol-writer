<!--
  The browse pane: a database's saved view pinned between the sidebar and the open pages, as the
  notes list is in a Notes workspace. It stays put whatever the sidebar or the tabs open: its
  header names the view, and it marks a row only while the tab in front is that row's page. A row
  opens as the tab's own page (⌘-click: a new tab; ⌥-click: a peek). Pinned from a database's menu;
  its header switches the view, opens the database as a full page, and unpins it.
-->
<script lang="ts">
	import { ViewHost, layoutOf } from '@parasolui/views'
	import { Button } from '@parasolui/ui/button'
	import { ParasolIcon } from '@parasolui/ui/icon'
	import * as DropdownMenu from '@parasolui/ui/dropdown-menu'
	import { shellTooltip, type ShellTip } from '@parasolui/ui/desktop'
	import { blockTree, rowOf, type Pinned } from '../../lib/blocks/block-tree.svelte'
	import { toaster } from '../../toaster'
	import { dbFormulaEditor } from './DbFormulaSnippet.svelte'

	let { pinned, tip }: { pinned: Pinned; tip?: (command: string) => ShellTip } = $props()

	const node = $derived(blockTree.get(pinned.db))
	const db = $derived(blockTree.dbs.get(pinned.db))
	const view = $derived(db.views.all.find((v) => v.id === pinned.view) ?? db.views.all[0])
	const hideTip = $derived(tip?.('view.browse'))
	/** The row to mark: the one whose page is the tab in front. */
	const here = $derived.by(() => {
		const r = rowOf(blockTree.current)
		return r && r.db === pinned.db ? r.row : null
	})

	/** How the last click was made: the view says only which row it opened. */
	let keys = { meta: false, alt: false, at: 0 }
	const press = (e: MouseEvent) => (keys = { meta: e.metaKey || e.ctrlKey, alt: e.altKey, at: performance.now() })
	function open(row: string) {
		const k = performance.now() - keys.at < 1500 ? keys : { meta: false, alt: false }
		if (k.alt) blockTree.openRow(pinned.db, row)
		else blockTree.goRow(pinned.db, row, { newTab: k.meta })
	}
</script>

<!-- svelte-ignore a11y_no_static_element_interactions (reads the click's ⌘ and ⌥ for the view's own open; the rows are the view's controls) -->
<section class="pw-browse flex min-h-0 min-w-0 flex-1 flex-col" aria-label="{node?.title || 'Untitled'}, pinned view" data-testid="browse-pane" onclickcapture={press} onkeydowncapture={() => (keys.at = 0)}>
	<div class="pw-browse-bar">
		<DropdownMenu.Root>
			<DropdownMenu.Trigger>
				{#snippet child({ props })}
					<Button {...props} variant="ghost" size="sm" class="pw-browse-name" data-testid="browse-menu" {@attach shellTooltip('Pinned view')}>
						<ParasolIcon name={typeof node?.icon === 'string' && node.icon.startsWith('lucide:') ? node.icon : 'lucide:database'} class="size-4 shrink-0" />
						<span class="pw-browse-title">{node?.title || 'Untitled'}</span>
						{#if view}<span class="pw-browse-view">{view.name}</span>{/if}
						<ParasolIcon name="lucide:chevron-down" class="size-3.5 shrink-0 opacity-60" />
					</Button>
				{/snippet}
			</DropdownMenu.Trigger>
			<DropdownMenu.Content align="start" class="min-w-56">
				<DropdownMenu.Label>Views</DropdownMenu.Label>
				<DropdownMenu.RadioGroup value={view?.id ?? ''} onValueChange={(v) => blockTree.pinView(pinned.db, v)}>
					{#each db.views.all as v (v.id)}
						<DropdownMenu.RadioItem value={v.id} data-testid="browse-view-{v.kind}"><ParasolIcon name={layoutOf(v.kind).icon} />{v.name}</DropdownMenu.RadioItem>
					{/each}
				</DropdownMenu.RadioGroup>
				<DropdownMenu.Separator />
				<DropdownMenu.Item onSelect={() => blockTree.go(pinned.db)} data-testid="browse-open-database"><ParasolIcon name="lucide:maximize-2" />Open as Full Page</DropdownMenu.Item>
				<DropdownMenu.Item onSelect={() => blockTree.unpin()} data-testid="browse-unpin"><ParasolIcon name="lucide:pin-off" />Unpin</DropdownMenu.Item>
			</DropdownMenu.Content>
		</DropdownMenu.Root>
		<span class="flex-1"></span>
		<Button variant="ghost" size="icon-sm" class="text-muted-foreground" aria-label={hideTip?.text ?? 'Hide Pinned View'} onclick={() => blockTree.setPinnedOpen(false)} data-testid="browse-hide" {@attach shellTooltip(hideTip ?? 'Hide Pinned View')}><ParasolIcon name="lucide:panel-left-close" /></Button>
	</div>
	<div class="flex min-h-0 min-w-0 flex-1 flex-col">
		{#if view}
			{#key `${pinned.db}:${view.id}`}
				<ViewHost source={db.source} loading={!db.loaded} {view} rowIn="app" toolbar="compact" bind:opened={() => here, () => {}} onopen={open} history="none" paneId="" strayKeys={false} formulaEditor={dbFormulaEditor} {toaster} />
			{/key}
		{/if}
	</div>
</section>

<style>
	/* The pane's bar, as a page's own. */
	.pw-browse-bar {
		display: flex;
		flex: none;
		align-items: center;
		gap: var(--parasol-space-1);
		min-height: calc(var(--parasol-control-h-md) + var(--parasol-inset));
		padding-inline: var(--parasol-space-2);
		box-shadow: inset 0 -1px 0 var(--border-subtle);
	}
	:global(.pw-browse-name) {
		min-width: 0;
		gap: var(--parasol-space-1-5);
	}
	.pw-browse-title {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		font-weight: var(--parasol-font-weight-medium);
	}
	.pw-browse-view {
		flex: none;
		color: var(--muted-foreground);
	}
</style>
