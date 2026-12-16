<!--
  The notes list's View Options (list-look.svelte.ts): the Layout (List, Gallery, Table, as
  Notion's), then the chosen layout's own options. List: Date, Wrap Titles, Preview, Empty
  Properties (Mail's List Preview, Notion's Wrap and Empty properties). Gallery: Notion's Card Size
  and Card Preview. Table: which columns show.
-->
<script lang="ts">
	import { SegmentedControl, SettingRow } from '@parasolui/ui/desktop'
	import { Switch } from '@parasolui/ui/switch'
	import * as Select from '@parasolui/ui/select'
	import { listLook, setGalleryLook, setListLook, showColumn, type CardSize, type Layout, type ListLook, type TableColumnId } from '../lib/workspace/list-look.svelte'

	const LAYOUTS: { value: Layout; label: string; icon: 'lucide:layout-list' | 'lucide:layout-grid' | 'lucide:table-2' }[] = [
		{ value: 'list', label: 'List', icon: 'lucide:layout-list' },
		{ value: 'gallery', label: 'Gallery', icon: 'lucide:layout-grid' },
		{ value: 'table', label: 'Table', icon: 'lucide:table-2' },
	]
	const DATES = [
		{ value: 'beside', label: 'Beside Title' },
		{ value: 'above', label: 'Above Title' },
	]
	const PREVIEWS = [
		{ value: '0', label: 'None' },
		{ value: '1', label: '1 Line' },
		{ value: '2', label: '2 Lines' },
		{ value: '3', label: '3 Lines' },
	]
	const SIZES: { value: CardSize; label: string }[] = [
		{ value: 'small', label: 'Small' },
		{ value: 'medium', label: 'Medium' },
		{ value: 'large', label: 'Large' },
	]
	/** The Table's columns a person can hide; Folder shows only where notes come from many folders. */
	const COLUMNS: { id: TableColumnId; label: string; description?: string }[] = [
		{ id: 'modified', label: 'Modified' },
		{ id: 'created', label: 'Created' },
		{ id: 'tags', label: 'Tags' },
		{ id: 'folder', label: 'Folder', description: 'In All Notes, Bookmarks and tags' },
	]
	const look = $derived(listLook.current)
</script>

<div class="pw-view-options" data-testid="view-options-panel">
	<div class="pw-view-layout" data-testid="view-layout">
		<SegmentedControl value={look.layout} options={LAYOUTS} label="Layout" fit={false} onchange={(v) => setListLook({ layout: v })} />
	</div>
	{#if look.layout === 'gallery'}
		<SettingRow label="Card Size" size="sm">
			<Select.Root type="single" value={look.gallery.size} onValueChange={(v) => v && setGalleryLook({ size: v as CardSize })}>
				<Select.Trigger size="sm" aria-label="Card Size" data-testid="view-card-size">{SIZES.find((s) => s.value === look.gallery.size)?.label}</Select.Trigger>
				<Select.Content align="end">
					{#each SIZES as s (s.value)}<Select.Item value={s.value} label={s.label} />{/each}
				</Select.Content>
			</Select.Root>
		</SettingRow>
		<SettingRow label="Card Preview" size="sm">
			<Switch checked={look.gallery.preview} onCheckedChange={(v) => setGalleryLook({ preview: v })} aria-label="Card Preview" data-testid="view-card-preview" />
		</SettingRow>
	{:else if look.layout === 'table'}
		<div class="pw-view-head">Columns</div>
		{#each COLUMNS as c (c.id)}
			<SettingRow label={c.label} size="sm" description={c.description}>
				<Switch checked={!look.table.hidden.includes(c.id)} onCheckedChange={(v) => showColumn(c.id, v)} aria-label={`Show ${c.label}`} data-testid="view-column-{c.id}" />
			</SettingRow>
		{/each}
	{:else}
		<SettingRow label="Date" size="sm">
			<Select.Root type="single" value={look.dateAbove ? 'above' : 'beside'} onValueChange={(v) => v && setListLook({ dateAbove: v === 'above' })}>
				<Select.Trigger size="sm" aria-label="Date" data-testid="view-date">{look.dateAbove ? 'Above Title' : 'Beside Title'}</Select.Trigger>
				<Select.Content align="end">
					{#each DATES as d (d.value)}<Select.Item value={d.value} label={d.label} />{/each}
				</Select.Content>
			</Select.Root>
		</SettingRow>
		<SettingRow label="Wrap Titles" size="sm">
			<Switch checked={look.wrapTitles} onCheckedChange={(v) => setListLook({ wrapTitles: v })} aria-label="Wrap Titles" data-testid="view-wrap" />
		</SettingRow>
		<SettingRow label="Preview" size="sm">
			<Select.Root type="single" value={String(look.preview)} onValueChange={(v) => v && setListLook({ preview: Number(v) as ListLook['preview'] })}>
				<Select.Trigger size="sm" aria-label="Preview" data-testid="view-preview">{PREVIEWS[look.preview].label}</Select.Trigger>
				<Select.Content align="end">
					{#each PREVIEWS as p (p.value)}<Select.Item value={p.value} label={p.label} />{/each}
				</Select.Content>
			</Select.Root>
		</SettingRow>
		<SettingRow label="Empty Properties" size="sm" disabled={look.preview > 0} reason="Needs Preview set to None">
			<Switch checked={look.empty && look.preview === 0} disabled={look.preview > 0} onCheckedChange={(v) => setListLook({ empty: v })} aria-label="Empty Properties" data-testid="view-empty" />
		</SettingRow>
	{/if}
</div>

<style>
	.pw-view-options {
		display: flex;
		flex-direction: column;
		padding: var(--parasol-space-2) var(--parasol-space-3);
	}
	/* The Layout switcher across the top, set off from the layout's options under it. */
	.pw-view-layout {
		display: flex;
		padding-block-end: var(--parasol-space-2);
		margin-block-end: var(--parasol-space-1);
		border-block-end: 1px solid var(--border-subtle);
	}
	.pw-view-head {
		padding-block: var(--parasol-space-1);
		font-size: var(--parasol-type-caption);
		font-weight: var(--parasol-font-weight-semibold);
		color: var(--muted-foreground);
	}
</style>
