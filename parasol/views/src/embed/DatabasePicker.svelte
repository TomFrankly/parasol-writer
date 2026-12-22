<!--
  A new database view block's question: which database. For a new view (Table view, Board view, …):
  the databases this person can open, and New database with its name. For a linked view: the
  database, then which of its views show as tabs (all of them to start). Notion's "Select a data
  source", in the page's flow.
-->
<script lang="ts">
	import { ParasolIcon } from '@parasolui/ui/icon'
	import { Button } from '@parasolui/ui/button'
	import { Input } from '@parasolui/ui/input'
	import { SearchField } from '@parasolui/ui/desktop'
	import { Checkbox } from '@parasolui/ui/checkbox'
	import type { IconName } from '@parasolui/ui/icon'
	import type { ViewKind } from '../core/view'
	import { layoutOf } from '../layouts'
	import type { DatabaseBlockHost, DatabaseHandle, DatabaseInfo } from './host'

	let {
		host,
		pending,
		onpick,
		oncancel,
	}: {
		host: DatabaseBlockHost
		/** The layout of the new view, or `link`. */
		pending: string
		/** Answers: the database, its name and the views to show as tabs (made already). */
		onpick: (database: string, name: string, tabs: { view: string; name: string }[]) => void
		oncancel: () => void
	} = $props()

	const linking = $derived(pending === 'link')
	const kind = $derived((linking ? 'table' : pending) as ViewKind)
	const layout = $derived(layoutOf(kind))
	let query = $state('')
	let newName = $state('')
	let busy = $state(false)
	let error = $state('')
	/** A linked view's database, while its views are picked. */
	let chosen = $state<{ info: DatabaseInfo; handle: DatabaseHandle } | null>(null)
	let checked = $state<string[]>([])

	const list = $derived(host.databases().filter((d) => d.name.toLowerCase().includes(query.trim().toLowerCase())))
	const canCreate = $derived(!!host.createDatabase && (host.canCreate?.() ?? true))

	function pick(info: DatabaseInfo) {
		const handle = host.database(info.id)
		if (!handle || handle === 'no-access') {
			error = handle === 'no-access' ? 'You don’t have access to that database.' : 'That database is still loading. Try again in a moment.'
			return
		}
		if (linking) {
			chosen = { info, handle }
			checked = handle.views.map((v) => v.id)
			return
		}
		const id = handle.makeView(kind)
		const v = handle.views.find((x) => x.id === id)
		onpick(info.id, handle.name, [{ view: id, name: v?.name ?? layout.label }])
	}

	function link() {
		if (!chosen) return
		const tabs = chosen.handle.views.filter((v) => checked.includes(v.id)).map((v) => ({ view: v.id, name: v.name }))
		if (tabs.length) onpick(chosen.info.id, chosen.handle.name, tabs)
	}

	async function create() {
		if (!host.createDatabase || busy) return
		busy = true
		error = ''
		try {
			const name = newName.trim() || 'Untitled'
			const id = await host.createDatabase(name, kind)
			const handle = host.database(id)
			if (!handle || handle === 'no-access') throw new Error('The new database isn’t here yet.')
			const views = handle.views.length ? handle.views : []
			onpick(id, handle.name || name, views.slice(0, 1).map((v) => ({ view: v.id, name: v.name })))
		} catch (e) {
			error = `Couldn’t make the database: ${(e as Error).message}`
		} finally {
			busy = false
		}
	}
</script>

<div class="parasol-db-picker" data-testid="database-picker">
	{#if chosen}
		<p class="parasol-db-picker-head"><ParasolIcon name={(chosen.info.icon ?? 'lucide:database') as IconName} class="size-4" />Views of {chosen.info.name} to show as tabs</p>
		<div class="parasol-db-picker-list" role="group" aria-label="Views">
			{#each chosen.handle.views as v (v.id)}
				<label class="parasol-db-picker-row">
					<Checkbox checked={checked.includes(v.id)} onCheckedChange={(on) => (checked = on ? [...checked, v.id] : checked.filter((x) => x !== v.id))} data-testid="link-view-{v.id}" />
					<ParasolIcon name={layoutOf(v.kind).icon} class="size-4 opacity-70" />{v.name || layoutOf(v.kind).label}
				</label>
			{/each}
		</div>
		<div class="parasol-db-picker-foot">
			<Button size="sm" disabled={!checked.length} onclick={link} data-testid="link-views">Link {checked.length === 1 ? '1 view' : `${checked.length} views`}</Button>
			<Button size="sm" variant="ghost" onclick={() => (chosen = null)}>Back</Button>
		</div>
	{:else}
		<p class="parasol-db-picker-head">
			<ParasolIcon name={linking ? 'lucide:arrow-up-right' : layout.icon} class="size-4" />{linking ? 'Linked view of database' : `New ${layout.label.toLowerCase()} view`}: choose a database
		</p>
		<SearchField bind:value={query} placeholder="Search databases" testid="database-picker-search" />
		<div class="parasol-db-picker-list" role="listbox" aria-label="Databases">
			{#each list as d (d.id)}
				<button type="button" role="option" aria-selected="false" class="parasol-db-picker-row parasol-db-picker-option" onclick={() => pick(d)} data-testid="pick-database-{d.id}">
					<ParasolIcon name={(d.icon ?? 'lucide:database') as IconName} class="size-4 opacity-70" />{d.name}
				</button>
			{:else}
				<p class="parasol-db-picker-none">No databases{query.trim() ? ` named “${query.trim()}”` : ''}</p>
			{/each}
		</div>
		{#if canCreate && !linking}
			<form
				class="parasol-db-picker-foot"
				onsubmit={(e) => {
					e.preventDefault()
					void create()
				}}
			>
				<Input bind:value={newName} placeholder="Untitled" aria-label="New database name" class="h-8 max-w-56" data-testid="new-database-name" />
				<Button size="sm" type="submit" disabled={busy} data-testid="new-database-create"><ParasolIcon name="lucide:plus" />New database</Button>
			</form>
		{/if}
		<div class="parasol-db-picker-foot">
			<Button size="sm" variant="ghost" onclick={oncancel} data-testid="database-picker-cancel">Cancel</Button>
		</div>
	{/if}
	{#if error}<p class="parasol-db-picker-error" role="alert">{error}</p>{/if}
</div>

<style>
	.parasol-db-picker {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
		padding: 0.75rem;
		border: 1px solid var(--border);
		border-radius: var(--radius-md, 0.5rem);
		background: var(--background);
	}
	.parasol-db-picker-head {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		margin: 0;
		font-weight: 500;
	}
	.parasol-db-picker-list {
		display: flex;
		flex-direction: column;
		max-height: 14rem;
		overflow-y: auto;
		overscroll-behavior-y: none;
	}
	.parasol-db-picker-row {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		min-height: 2rem;
		padding: 0 0.5rem;
		border-radius: var(--radius-sm, 0.375rem);
		text-align: start;
		/* A finger's row: 44px, as the kit's menus are under a coarse pointer. */
		@media (pointer: coarse) {
			min-height: var(--parasol-touch-target);
		}
	}
	.parasol-db-picker-option:focus-visible {
		background: var(--accent);
	}
	@media (hover: hover) {
		.parasol-db-picker-option:hover {
			background: var(--accent);
		}
	}
	.parasol-db-picker-none,
	.parasol-db-picker-error {
		margin: 0;
		padding: 0 0.5rem;
		color: var(--muted-foreground);
	}
	.parasol-db-picker-foot {
		display: flex;
		align-items: center;
		gap: 0.5rem;
	}
</style>
