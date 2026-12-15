<!--
  What can be done to a row (or the selected rows, when it's one of them), as menu items: the
  right-click menu's and the table gutter's. In a grouped view, Move to puts them in another group. `field` is the value under the pointer in the table,
  which adds its own items (edit it, fill down, filter by it). It opens from the keyboard with ⌘/
  at the selected row or value. Each item shows its key: ⌘↵ Open, F2 Rename, ⌫ Clear on a value
  and Delete on rows (design rule 32). The app's own items (ViewHost's `menu`) go above Delete.

  On a selected row it acts on every selected row. Outside a table there's no selection bar
  (Toolbar's BULK), so this menu is where its actions are: Edit property (the bar's property
  buttons), Duplicate, Delete, the app's items, and Select all N while only some are selected.
-->
<script lang="ts">
	import * as DropdownMenu from '@parasolui/ui/dropdown-menu'
	import { ParasolIcon } from '@parasolui/ui/icon'
	import type { ViewModel } from '../view-model.svelte'
	import { Tag } from '@parasolui/ui/tag'
	import { choiceHue } from '../hue'
	import SortOnceItems from './SortOnceItems.svelte'

	let { vm, row, field }: { vm: ViewModel; row: string; field?: string } = $props()

	const targets = $derived(vm.rowsFor(row))
	/** "Delete 3 items": the count in the layout's word (a row, an item, a card). */
	const many = $derived(targets.length > 1 ? ` ${targets.length} ${vm.noun}s` : '')
	const hidden = $derived(targets.every((id) => vm.view.hiddenRows.includes(id)))
	const f = $derived(field ? vm.field(field) : undefined)
	const range = $derived(vm.sel.cells.length > 1)
	const settable = $derived(vm.settableFields)
	// A parent's sub-items (ViewConfig.subitems, nested): the toggle before its title, here for the keyboard.
	const subs = $derived(!vm.result.dim?.[row] && !!vm.result.subitems?.[row]?.shown)
	const subsOpen = $derived(vm.openRows.has(row))
	/** Sort sub-items (Sort once) is offered for a parent with more than one. */
	const sortsKids = $derived((vm.result.subitems?.[row]?.total ?? 0) > 1)
	/** Several items picked outside a table (no selection bar there): Select all N is here, as the bar has it. */
	const selectAll = $derived(targets.length > 1 && vm.layout !== 'table' && !vm.sel.all && targets.length < vm.rowCount)
	/** Select all over a query source picks rows not loaded here: changes to them wait, as the bar's do. */
	const partial = $derived(vm.sel.isRow(row) && vm.sel.all && vm.sel.count > targets.length)
	/** Move to: the other groups the rows can go to, when the view groups by a property rows move between (the way to move that isn't a drag). */
	const moveTo = $derived.by(() => {
		const groups = vm.result.groups
		if (!groups || !vm.canRegroup) return []
		const home = groups.find((g) => targets.every((id) => g.rows.includes(id)))
		return groups.filter((g) => g !== home)
	})
	// Edit property's editor hangs where the menu was: from its item, else the point it opened at.
	let sub = $state<HTMLElement | null>(null)
	const here = (): DOMRect => sub?.getBoundingClientRect() ?? DOMRect.fromRect({ x: vm.menu?.x ?? 0, y: vm.menu?.y ?? 0, width: 0, height: 0 })
	// The menu shuts (and hands focus back) first; the editor opens after, so it keeps the focus.
	const setLater = (field: string) => {
		const at = here()
		setTimeout(() => vm.setProperty(field, targets, at), 0)
	}
	const isMac = typeof navigator !== 'undefined' && /Mac/.test(navigator.platform)
	const mod = isMac ? '⌘' : 'Ctrl+'

	async function copy() {
		try {
			await navigator.clipboard.writeText(vm.copy())
			vm.tell('Copied', null)
		} catch {
			vm.tell(`Copy didn't go through; use ${mod}C`, null)
		}
	}
</script>

<!-- In a read-only source the app's actions are what a row is for: they come first. -->
{#if vm.rowMenu && !vm.source.can.edit}
	{@render vm.rowMenu({ row, rows: targets, field })}
	<DropdownMenu.Separator />
{/if}
{#if partial}
	<DropdownMenu.Label class="font-normal text-muted-foreground" data-testid="menu-partial">Can't change all {vm.sel.count.toLocaleString()} {vm.noun}s at once here. Pick the {vm.noun}s to change.</DropdownMenu.Label>
	<DropdownMenu.Separator />
{/if}
{#if selectAll}
	<DropdownMenu.Item onSelect={() => vm.sel.selectAllRows()} data-testid="menu-select-all"><ParasolIcon name="lucide:list-checks" />Select all {vm.rowCount.toLocaleString()}<DropdownMenu.Shortcut keys="{mod}A" /></DropdownMenu.Item>
	<DropdownMenu.Separator />
{/if}
{#if targets.length === 1 && (vm.canOpen || (vm.primary && !vm.primary.readOnly))}
	{#if vm.canOpen}
	<DropdownMenu.Item onSelect={() => vm.open(row, 'side')} data-testid="menu-open"><ParasolIcon name="lucide:panel-right-open" />Open<DropdownMenu.Shortcut keys="{mod}↵" /></DropdownMenu.Item>
	{#if vm.rowIn !== 'app'}<DropdownMenu.Item onSelect={() => vm.open(row, 'page')}><ParasolIcon name="lucide:maximize-2" />Open as a page</DropdownMenu.Item>{/if}
	{/if}
	{#if vm.primary && !vm.primary.readOnly}
		<DropdownMenu.Item onSelect={() => (vm.layout === 'table' ? vm.sel.edit({ row, field: vm.primary!.id }) : (vm.renaming = row))} data-testid="menu-rename"><ParasolIcon name="lucide:pencil" />Rename<DropdownMenu.Shortcut keys="F2" /></DropdownMenu.Item>
	{/if}
	<DropdownMenu.Separator />
{/if}
{#if subs && targets.length === 1}
	<DropdownMenu.Item onSelect={() => vm.toggleOpen(row)} data-testid="menu-subitems"><ParasolIcon name={subsOpen ? 'lucide:chevron-down' : 'lucide:chevron-right'} />{subsOpen ? 'Hide sub-items' : 'Show sub-items'}</DropdownMenu.Item>
	{#if vm.canSortOnce && sortsKids}<SortOnceItems {vm} scope={{ parent: row }} label="Sort sub-items" testid="menu-sort-subitems" />{/if}
	<DropdownMenu.Separator />
{/if}
{#if f && !f.primary && !f.readOnly && !range}
	{#if targets.length > 1}
		<DropdownMenu.Item onSelect={() => setLater(f.id)} data-testid="menu-edit-field"><ParasolIcon name="lucide:text-cursor-input" /><DropdownMenu.ItemText before="Edit " text={f.name} after={many} /></DropdownMenu.Item>
	{:else}
		<DropdownMenu.Item onSelect={() => vm.sel.edit({ row, field: f.id })}><ParasolIcon name="lucide:text-cursor-input" /><DropdownMenu.ItemText before="Edit " text={f.name} /></DropdownMenu.Item>
	{/if}
{/if}
{#if moveTo.length && !range}
	<DropdownMenu.Sub>
		<DropdownMenu.SubTrigger disabled={partial} data-testid="menu-move-to"><ParasolIcon name="lucide:arrow-right-left" />Move to</DropdownMenu.SubTrigger>
		<DropdownMenu.SubContent>
			{#each moveTo as g (g.key)}
				<DropdownMenu.Item onSelect={() => vm.moveToGroup(targets, g.key)} data-testid="menu-move-to-{g.key}">{#if g.hue}<Tag hue={choiceHue(g.hue)} label={g.label} size="sm" />{:else}<DropdownMenu.ItemText text={g.label} />{/if}</DropdownMenu.Item>
			{/each}
		</DropdownMenu.SubContent>
	</DropdownMenu.Sub>
{/if}
{#if settable.length && !range}
	<DropdownMenu.Sub>
		<DropdownMenu.SubTrigger bind:ref={sub} disabled={partial} data-testid="menu-edit-property"><ParasolIcon name="lucide:list" />Edit property</DropdownMenu.SubTrigger>
		<DropdownMenu.SubContent class="min-w-52">
			{#each settable as p (p.id)}
				<DropdownMenu.Item onSelect={() => setLater(p.id)} data-testid="menu-edit-{p.id}"><ParasolIcon name={vm.icon(p)} /><DropdownMenu.ItemText text={p.name} /></DropdownMenu.Item>
			{/each}
		</DropdownMenu.SubContent>
	</DropdownMenu.Sub>
	<DropdownMenu.Separator />
{/if}
<DropdownMenu.Item onSelect={copy}><ParasolIcon name="lucide:copy" />Copy<DropdownMenu.Shortcut keys="{mod}C" /></DropdownMenu.Item>
{#if range}
	<DropdownMenu.Item onSelect={() => vm.fillDown()}><ParasolIcon name="lucide:arrow-down-to-line" />Fill down<DropdownMenu.Shortcut keys="{mod}D" /></DropdownMenu.Item>
{/if}
{#if vm.source.can.edit}<DropdownMenu.Item disabled={partial} onSelect={() => vm.clear()} data-testid="menu-clear"><ParasolIcon name="lucide:eraser" />Clear typed values{#if field}<DropdownMenu.Shortcut keys="⌫" />{/if}</DropdownMenu.Item>{/if}
{#if vm.source.addRow}
	<DropdownMenu.Separator />
	{#if targets.length === 1 && vm.canMoveRows}
		<DropdownMenu.Item onSelect={() => vm.insertBeside(row, 'above')}><ParasolIcon name="lucide:between-horizontal-end" />New {vm.noun} above</DropdownMenu.Item>
		<DropdownMenu.Item onSelect={() => vm.insertBeside(row, 'below')} data-testid="menu-insert-below"><ParasolIcon name="lucide:between-horizontal-start" />New {vm.noun} below</DropdownMenu.Item>
	{/if}
	<DropdownMenu.Item disabled={partial} onSelect={() => vm.duplicate(targets)} data-testid="menu-duplicate"><ParasolIcon name="lucide:copy-plus" />Duplicate{many}<DropdownMenu.Shortcut keys="{mod}⇧D" /></DropdownMenu.Item>
{/if}
<!-- A paged source's server decides which rows show: rows can't be hidden by hand there. -->
{#if vm.paged}{:else if hidden}
	<DropdownMenu.Item onSelect={() => vm.unhide(targets)}><ParasolIcon name="lucide:eye" />Unhide{many}</DropdownMenu.Item>
{:else}
	<DropdownMenu.Item onSelect={() => vm.hide(targets)} data-testid="hide-row"><ParasolIcon name="lucide:eye-off" />Hide{many}</DropdownMenu.Item>
{/if}
{#if vm.rowMenu && vm.source.can.edit}
	<DropdownMenu.Separator />
	{@render vm.rowMenu({ row, rows: targets, field })}
{/if}
{#if vm.source.removeRows}
	<DropdownMenu.Separator />
	<DropdownMenu.Item variant="destructive" disabled={partial} onSelect={() => vm.removeRows(targets)} data-testid="menu-delete"><ParasolIcon name="lucide:trash-2" />Delete{many}{#if !field}<DropdownMenu.Shortcut keys="⌫" />{/if}</DropdownMenu.Item>
{/if}
