<!--
  A row's page icon before its title (the source's `pageIcon` field), as a Notion database shows a
  page's icon: in a table's title cell, a list row and a card. A click opens the IconPicker to
  change or remove it, written through the source like any value (one undo step); a read-only
  field or source shows it without the click. A row with no icon of its own shows the default page
  icon (Lucide's file-text, muted, as Notion does), so every title in the view lines up; a click on
  it adds one. The view's Show page icon (ViewConfig.pageIcons, Layout settings) hides them all. A
  source with no page icon field draws nothing here. Upload stores the file through the source's `uploadFile` when it has one. The same value and renderer (the kit's Icon) as PageShell and the sidebar.

  Before it, when the view nests sub-items (ViewConfig.subitems): the row's indent and its toggle
  (SubitemToggle). `place` says which layout draws the row.
-->
<script lang="ts">
	import { EditableIcon } from '@parasolui/ui/icon-picker'
	import { ParasolIcon } from '@parasolui/ui/icon'
	import { iconOf, type IconValue } from '@parasolui/ui/icon-value'
	import type { ViewModel } from '../view-model.svelte'
	import { DEFAULT_PAGE_ICON, iconField, rowIconUpload, setRowIcon, writable } from '../core/commands'
	import { subitemDisplay } from '../core/subitems'
	import { showsPageIcons } from '../core/view'
	import SubitemToggle from './SubitemToggle.svelte'

	let { vm, id, size = '1.25em', class: cls = '', place = 'table', toggle = true }: { vm: ViewModel; id: string; /** Its width and height, any CSS length. */ size?: string; class?: string; /** Which layout draws the row: a table and a list indent sub-items, a card counts them. */ place?: 'table' | 'list' | 'card'; /** Draw the indent and toggle here; false when the layout draws them itself (a list, before the whole row). */ toggle?: boolean } = $props()

	const field = $derived(showsPageIcons(vm.view) ? iconField(vm.source) : undefined)
	const value = $derived(field ? vm.cell(id, field.id).value : null)
	const icon = $derived(iconOf(value))
	const can = $derived(!!field && writable(vm.source, field.id))
	const change = (i: IconValue | null) => setRowIcon(vm.source, id, i)
	const upload = $derived(rowIconUpload(vm.source, id))
	const nests = $derived(!!vm.view.subitems && !!vm.result.subitems && subitemDisplay(vm.view.subitems, vm.layout) === 'nested')
</script>

{#if nests && toggle}<SubitemToggle {vm} {id} {place} />{/if}
{#if field}
	<EditableIcon value={icon} onchange={can ? change : undefined} onupload={upload} {size} label="Page icon" tip={icon ? 'Change icon' : 'Add icon'} class="dv-row-icon {cls}" data-testid={icon ? 'row-icon' : 'row-icon-default'} {fallback} />
{/if}

<!-- No icon of its own: the default page icon, in the place and size of one. -->
{#snippet fallback()}
	<span class="dv-row-icon-default {can ? '' : `dv-row-icon ${cls}`}" style:--parasol-icon-size={size} aria-hidden="true" data-testid={can ? undefined : 'row-icon-default'}><ParasolIcon name={DEFAULT_PAGE_ICON} /></span>
{/snippet}

<style>
	:global(.dv-row-icon) {
		flex: none;
		margin-inline-end: var(--parasol-space-1-5);
		vertical-align: text-bottom;
	}
	/* Inside the button (or alone, read-only): the same square as a set icon, in the muted text colour every theme and paper sets. */
	.dv-row-icon-default {
		display: inline-grid;
		place-items: center;
		width: var(--parasol-icon-size);
		height: var(--parasol-icon-size);
		color: var(--muted-foreground);
		line-height: 1;
	}
	.dv-row-icon-default :global(svg) {
		width: 100%;
		height: 100%;
	}
</style>
