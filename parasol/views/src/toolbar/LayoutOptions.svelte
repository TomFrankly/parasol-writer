<!--
  Layout settings: Layout type (the view's layout, a searchable dropdown of cards), then that layout's own options, each a SettingRow with a
  dropdown or a Switch (rule 83), saved in the view. A table: Row height (Compact, Normal, Roomy), Row style (Lines, Alternating colors, None) and Vertical lines. A list:
  Picture, Picture side, Initials (with the picture at the start: the property whose first letter a
  row with no picture shows), Fit, Beside title (a property at the end of the title line, e.g. a date)
  and its Position (Beside title, Above title), Lines (Auto, 1, 2, 3), Preview (the third line: page
  content or a text property) and Preview lines (1–3), Wrap titles (two lines), Unread (a
  checkbox property that marks a row unread), Empty properties (Hide, or a placeholder a click on
  sets the property: its Icon, Name, or Icon and name; ListRows.empty; off for a card), Property
  names, and Click to rename (a click on a title types in it; Open shows beside the title on hover). A gallery and a board: Card preview (None, Page content, First image in page,
  or a picture property; the page ones when rows have pages), Preview height for a page, Fit, Card size, Masonry and Property names. Every
  layout then has Show page icon (when the rows have page icons) and ends with Open pages in (Side peek, Center peek, Full page: Notion's), when the host shows
  pages itself; a table in a side peek then has While side peek is open (Keep table, Show as list). Which properties show is the Properties page's job; each layout keeps its own (rememberLayout).
-->
<script lang="ts">
	import PanelPick from './PanelPick.svelte'
	import { Switch } from '@parasolui/ui/switch'
	import { Button } from '@parasolui/ui/button'
	import { SettingRow } from '@parasolui/ui/desktop'
	import { OPEN_IN, PEEK_SHOWS, ROW_HEIGHTS, PREVIEW_LENGTHS, ROW_STYLES, rowStyleOf, calendarOf, peekShows, type PeekShows, graphOf, cardPreview, listCard, listRows, openIn, showsPageIcons, type ListRows, type OpenIn, type PreviewLength, type ViewKind } from '../core/view'
	import { LAYOUTS, type Layout } from '../layouts'
	import { TilePicker } from '@parasolui/ui/tile-picker'
	import { pagePreview } from '../gallery/page-preview'
	import { ParasolIcon } from '@parasolui/ui/icon'
	import type { ViewModel } from '../view-model.svelte'
	import { switchKind } from './switch-kind'
	import { iconField } from '../core/commands'
	import { canCheck } from '../core/check'
	import type { IconName } from '@parasolui/ui/icon'

	let { vm }: { vm: ViewModel } = $props()

	const kind = $derived(vm.view.kind)
	const kindGroups = [{ id: 'layouts', items: LAYOUTS }]
	/** More words each layout is found by in Layout type's search. */
	const KIND_WORDS: Record<ViewKind, string[]> = { table: ['grid', 'spreadsheet', 'rows'], list: ['rows', 'inbox'], gallery: ['cards', 'grid', 'pictures'], board: ['kanban', 'columns', 'cards'], calendar: ['dates', 'month', 'week'], graph: ['network', 'nodes', 'map', 'links'] }
	let kindsOpen = $state(false)
	// Every layout's code starts loading as Layout type opens, so the one picked draws at once.
	$effect(() => {
		if (kindsOpen) for (const l of LAYOUTS) l.preload()
	})
	// Cards over rows with pages can show them ("Page content"): their code is fetched as these
	// options open, so a card picked to show one is drawn whole at once.
	$effect(() => {
		if ((kind === 'gallery' || kind === 'board') && vm.source.body && !pagePreview.failed) pagePreview.preload()
	})
	type Height = (typeof ROW_HEIGHTS)[number]
	type RowStyleOption = (typeof ROW_STYLES)[number]

	const g = $derived(vm.view.gallery)
	// Small settings are dropdowns, not segmented switchers (rule 83).
	type Size = { value: 's' | 'm' | 'l'; label: string }
	type Fit = { value: 'cover' | 'contain'; label: string }
	const SIZES: Size[] = [{ value: 's', label: 'Small' }, { value: 'm', label: 'Medium' }, { value: 'l', label: 'Large' }]
	const FITS: Fit[] = [{ value: 'cover', label: 'Fill' }, { value: 'contain', label: 'Fit' }]
	const pictures = $derived(vm.source.fields.filter((f) => f.type === 'image'))

	// A list's row options (ListRows).
	const rows = $derived(listRows(vm.view))
	const setRows = (patch: Partial<ListRows>) => (vm.view.list = { ...vm.view.list, ...patch })
	type Pick = { id: string; name: string; icon: IconName }
	const NO_FIELD: Pick = { id: '', name: 'None', icon: 'lucide:circle-off' }
	const SIDES: Pick[] = [{ id: 'start', name: 'Left', icon: 'lucide:panel-left' }, { id: 'end', name: 'Right', icon: 'lucide:panel-right' }]
	const LINES: Pick[] = [{ id: '', name: 'Auto', icon: 'lucide:wrap-text' }, { id: '1', name: '1 line', icon: 'lucide:minus' }, { id: '2', name: '2 lines', icon: 'lucide:rows-2' }, { id: '3', name: '3 lines', icon: 'lucide:menu' }]
	const asides = $derived([NO_FIELD, ...vm.source.fields.filter((f) => !f.primary && f.type !== 'image').map((f): Pick => ({ id: f.id, name: f.name, icon: vm.icon(f) as IconName }))])
	const asideNow = $derived(asides.find((o) => o.id === (rows.aside ?? '')) ?? NO_FIELD)
	const previews = $derived([NO_FIELD, ...(vm.source.body ? [{ id: 'content', name: 'Page content', icon: 'lucide:file-text' } as Pick] : []), ...vm.source.fields.filter((f) => !f.primary && f.type === 'text').map((f): Pick => ({ id: f.id, name: f.name, icon: vm.icon(f) as IconName }))])
	const previewNow = $derived(previews.find((o) => o.id === (rows.preview ?? '')) ?? NO_FIELD)
	/**
	 * Checkbox (ListRows.check): a checkbox property, or a choice property whose groups count as
	 * Unchecked and Checked (ChoiceGroup.counts). A choice property without them is listed grayed
	 * out, with what it lacks, so the setting can be found before it can be used.
	 */
	type CheckPick = Pick & { off?: string }
	const checks = $derived([NO_FIELD as CheckPick, ...vm.source.fields.filter((f) => f.type === 'checkbox' || f.type === 'choice').map((f): CheckPick => ({ id: f.id, name: f.name, icon: vm.icon(f) as IconName, ...(canCheck(f) ? {} : { off: 'Needs a group that counts as Unchecked and one that counts as Checked (Edit property)' }) }))])
	const checkNow = $derived(checks.find((o) => o.id === (rows.check ?? '') && !o.off) ?? NO_FIELD)
	const unreads = $derived([NO_FIELD, ...vm.source.fields.filter((f) => f.type === 'checkbox').map((f): Pick => ({ id: f.id, name: f.name, icon: vm.icon(f) as IconName }))])
	const unreadNow = $derived(unreads.find((o) => o.id === (rows.unread ?? '')) ?? NO_FIELD)
	const initialsFrom = $derived([NO_FIELD, ...vm.source.fields.filter((f) => f.type === 'text').map((f): Pick => ({ id: f.id, name: f.name, icon: vm.icon(f) as IconName }))])
	const initialsNow = $derived(initialsFrom.find((o) => o.id === (rows.initials ?? '')) ?? NO_FIELD)
	const linesNow = $derived(LINES.find((o) => o.id === String(rows.lines ?? '')) ?? LINES[0])
	/** With Lines on Auto: the most lines a title takes (ListRows.titleLines), Auto for as many as it needs. */
	const titleLinesNow = $derived(LINES.find((o) => o.id === String(vm.view.list?.titleLines ?? '')) ?? LINES[0])
	/** Where the title line's property goes (ListRows.asidePlace): at the line's end, or on a line above the title (Evernote's date). */
	const PLACES: Pick[] = [{ id: 'end', name: 'Beside title', icon: 'lucide:arrow-right' }, { id: 'above', name: 'Above title', icon: 'lucide:arrow-up-to-line' }]
	const placeNow = $derived(PLACES.find((o) => o.id === rows.asidePlace) ?? PLACES[0])
	/** How many lines the preview may take (ListRows.previewLines, Mail's List Preview). */
	const PREVIEW_LINES: Pick[] = [1, 2, 3].map((n) => ({ id: String(n), name: n === 1 ? '1 line' : `${n} lines`, icon: n === 1 ? 'lucide:minus' : n === 2 ? 'lucide:rows-2' : 'lucide:menu' }))
	const previewLinesNow = $derived(PREVIEW_LINES.find((o) => o.id === String(rows.previewLines)) ?? PREVIEW_LINES[0])
	const card = $derived(listCard(vm.view))
	/** Empty properties (ListRows.empty): left out, or a placeholder that reads as the property's icon, name or both. */
	const EMPTIES: Pick[] = [{ id: '', name: 'Hide', icon: 'lucide:eye-off' }, { id: 'icon', name: 'Icon', icon: 'lucide:calendar' }, { id: 'name', name: 'Name', icon: 'lucide:type' }, { id: 'icon-name', name: 'Icon and name', icon: 'lucide:tag' }]
	const emptyNow = $derived(EMPTIES.find((o) => o.id === (vm.view.list?.empty ?? '')) ?? EMPTIES[0])
	type Cover = { id: string; name: string; icon: IconName; field: string | null; preview?: 'content' | 'image' }
	const fieldCovers = $derived(pictures.map((f): Cover => ({ id: f.id, name: f.name, icon: 'lucide:image', field: f.id })))
	const NONE: Cover = { id: 'none', name: 'None', icon: 'lucide:image-off', field: null }
	/** A list's Picture: none, or a picture property. A card's preview can also be the row's page: its content, or the first picture in it. */
	const covers = $derived(kind === 'list' || !vm.source.body ? [NONE, ...fieldCovers] : [NONE, { id: 'content', name: 'Page content', icon: 'lucide:file-text', field: null, preview: 'content' } as Cover, { id: 'image', name: 'First image in page', icon: 'lucide:image', field: null, preview: 'image' } as Cover, ...fieldCovers])
	const preview = $derived(kind === 'list' ? (g.cover ? { kind: 'field' as const, field: g.cover } : { kind: 'none' as const }) : cardPreview(vm.view))
	const coverNow = $derived(covers.find((c) => (preview.kind === 'field' ? c.field === preview.field : c.id === preview.kind)) ?? NONE)
	function pickCover(c: Cover) {
		vm.view.gallery.cover = c.field
		vm.view.gallery.preview = c.preview
	}
	type Len = { value: PreviewLength; label: string }
	const lenNow = $derived(PREVIEW_LENGTHS.find((l) => l.value === (g.length ?? 'm')) ?? PREVIEW_LENGTHS[1])
	type Open = { value: OpenIn; label: string; icon: IconName }
	const OPEN_ICON: Record<OpenIn, IconName> = { side: 'lucide:panel-right', center: 'lucide:square', page: 'lucide:maximize-2' }
	const OPENS: Open[] = OPEN_IN.map((o) => ({ ...o, icon: OPEN_ICON[o.value] }))
	const openNow = $derived(OPENS.find((o) => o.value === openIn(vm.view)) ?? OPENS[0])
	type Peek = { value: PeekShows; label: string; icon: IconName }
	const PEEK_ICON: Record<PeekShows, IconName> = { table: 'lucide:table-2', list: 'lucide:layout-list' }
	const PEEKS: Peek[] = PEEK_SHOWS.map((o) => ({ ...o, icon: PEEK_ICON[o.value] }))
	const peekNow = $derived(PEEKS.find((o) => o.value === peekShows(vm.view)) ?? PEEKS[0])
	// A calendar: the date it shows rows by, an optional End date property, and the week's first day.
	type DateProp = { id: string; name: string }
	const cal = $derived(calendarOf(vm.view, vm.source.fields))
	/** A calendar's Title lines (CalendarPrefs.titleLines): Auto for as many as a title needs, or 1, 2 or 3. */
	const calTitleLinesNow = $derived(LINES.find((o) => o.id === (cal.titleLines === 'auto' ? '' : String(cal.titleLines))) ?? LINES[1])
	const dates = $derived(vm.source.fields.filter((f) => f.type === 'date').map((f): DateProp => ({ id: f.id, name: f.name })))
	const NO_END: DateProp = { id: '', name: 'None' }
	const ends = $derived([NO_END, ...dates.filter((d) => d.id !== cal.field?.id)])
	type ColorProp = { id: string; name: string }
	const NO_COLOR: ColorProp = { id: '', name: 'None' }
	const colorBys = $derived([NO_COLOR, ...vm.source.fields.filter((f) => f.type === 'choice' || f.type === 'multi').map((f): ColorProp => ({ id: f.id, name: f.name }))])
	const setCal = (p: Partial<NonNullable<typeof vm.view.calendar>>) => (vm.view.calendar = { ...(vm.view.calendar ?? {}), ...p })
	// A graph: the ref property its arrows come from.
	type RefProp = { id: string; name: string }
	const graph = $derived(graphOf(vm.view, vm.source.fields))
	const refProps = $derived(vm.source.fields.filter((f) => f.type === 'ref').map((f): RefProp => ({ id: f.id, name: f.name })))
	const moved = $derived(Object.keys(graph.positions).length > 0)
	/** Open pages in: only where the views draw the page (not a host's modal or its own place for it), and rows open at all. */
	const opens = $derived(vm.rowIn === 'pane' && vm.canOpen)
</script>

<div class="dvp-panel" data-testid="layout-options">
	<div class="dvp-panel-body">
		<!-- Layout type: a dropdown of the layouts as cards, searchable (the Theme menu's GalleryPicker, as TilePicker). A pick closes it (rule 80). -->
		<SettingRow size="sm" label="Layout type">
			<TilePicker label="Layout type" noun={['layout', 'layouts']} groups={kindGroups} value={kind} key={(l: Layout) => l.id} name={(l: Layout) => l.label} keywords={(l: Layout) => KIND_WORDS[l.id]} locked={(l: Layout) => !vm.canShowAs(l.id)} onpick={(l: Layout) => switchKind(vm, l.id)} thumbIcon={(l: Layout) => l.icon} columns={2} fit closeOnPick align="end" bind:open={kindsOpen} data-testid="layout-kind">
				{#snippet preview(l: Layout)}<span class="dv-kind" data-kind={l.id}><ParasolIcon name={l.icon} class="size-6" /></span>{/snippet}
			</TilePicker>
		</SettingRow>
		{#if vm.paged && !vm.canGroup}<p class="dv-kinds-note" data-testid="layout-paged-note">Board, gallery, calendar and graph need every row. This list loads its rows as you scroll.</p>{/if}
		{#if kind === 'table'}
			<SettingRow size="sm" label="Row height">
				<PanelPick items={ROW_HEIGHTS} key={(o: Height) => o.value} label={(o: Height) => o.label} selected={(o: Height) => o.value === vm.view.density} onSelect={(o: Height) => (vm.view.density = o.value)} search={false} listLabel="Row height" align="end" name="Row height" value={ROW_HEIGHTS.find((o) => o.value === vm.view.density)?.label ?? 'Compact'} testid="layout-density" itemTestid={(o: Height) => `layout-density-${o.value}`} />
			</SettingRow>
			<SettingRow size="sm" label="Row style">
				<PanelPick items={ROW_STYLES} key={(o: RowStyleOption) => o.value} label={(o: RowStyleOption) => o.label} selected={(o: RowStyleOption) => o.value === rowStyleOf(vm.view)} onSelect={(o: RowStyleOption) => (vm.view.rowStyle = o.value === 'lines' ? undefined : o.value)} search={false} listLabel="Row style" align="end" name="Row style" value={ROW_STYLES.find((o) => o.value === rowStyleOf(vm.view))?.label ?? 'Lines'} testid="layout-row-style" itemTestid={(o: RowStyleOption) => `layout-row-style-${o.value}`} />
			</SettingRow>
			<SettingRow size="sm" label="Vertical lines">
				<Switch checked={vm.view.lines !== false} onCheckedChange={(v) => (vm.view.lines = v ? undefined : false)} aria-label="Vertical lines" data-testid="layout-lines" />
			</SettingRow>
		{:else if kind === 'calendar'}
			<SettingRow size="sm" label="Show calendar by">
				<PanelPick items={dates} key={(d: DateProp) => d.id} label={(d: DateProp) => d.name} icon={() => 'lucide:calendar'} selected={(d: DateProp) => d.id === cal.field?.id} onSelect={(d: DateProp) => setCal({ field: d.id, end: vm.view.calendar?.end === d.id ? null : vm.view.calendar?.end })} listLabel="Show calendar by" align="end" name="Show calendar by" value={cal.field?.name ?? 'None'} valueIcon="lucide:calendar" testid="calendar-field" itemTestid={(d: DateProp) => `calendar-field-${d.id}`} />
			</SettingRow>
			{#if cal.field}
				<SettingRow size="sm" label="End date">
					<PanelPick items={ends} key={(d: DateProp) => d.id} label={(d: DateProp) => d.name} selected={(d: DateProp) => d.id === (cal.end?.id ?? '')} onSelect={(d: DateProp) => setCal({ end: d.id || null })} search={false} listLabel="End date" align="end" name="End date" value={cal.end?.name ?? 'None'} testid="calendar-end" itemTestid={(d: DateProp) => `calendar-end-${d.id || 'none'}`} />
				</SettingRow>
			{/if}
			<SettingRow size="sm" label="Color by">
				<PanelPick items={colorBys} key={(d: ColorProp) => d.id} label={(d: ColorProp) => d.name} selected={(d: ColorProp) => d.id === (cal.color?.id ?? '')} onSelect={(d: ColorProp) => setCal({ color: d.id || null })} search={colorBys.length > 8} listLabel="Color by" align="end" name="Color by" value={cal.color?.name ?? 'None'} testid="calendar-color" itemTestid={(d: ColorProp) => `calendar-color-${d.id || 'none'}`} />
			</SettingRow>
			<SettingRow size="sm" label="Start week on Monday">
				<Switch checked={cal.weekStart === 1} onCheckedChange={(v) => setCal({ mondays: v || undefined })} aria-label="Start week on Monday" data-testid="calendar-mondays" />
			</SettingRow>
			<SettingRow size="sm" label="Title lines">
				<PanelPick items={LINES} key={(o: Pick) => o.id} label={(o: Pick) => o.name} icon={(o: Pick) => o.icon} selected={(o: Pick) => o.id === calTitleLinesNow.id} onSelect={(o: Pick) => setCal({ titleLines: o.id === '' ? 'auto' : o.id === '1' ? undefined : (Number(o.id) as 2 | 3) })} search={false} listLabel="Title lines" align="end" name="Title lines" value={calTitleLinesNow.name} valueIcon={calTitleLinesNow.icon} testid="calendar-title-lines" itemTestid={(o: Pick) => `calendar-title-lines-${o.id || 'auto'}`} />
			</SettingRow>
			<SettingRow size="sm" label="Show weekends">
				<Switch checked={cal.weekends} onCheckedChange={(v) => setCal({ weekends: v ? undefined : false })} aria-label="Show weekends" data-testid="calendar-weekends" />
			</SettingRow>
		{:else if kind === 'graph'}
			<SettingRow size="sm" label="Arrows from">
				<PanelPick items={refProps} key={(d: RefProp) => d.id} label={(d: RefProp) => d.name} icon={() => 'lucide:arrow-up-right'} selected={(d: RefProp) => d.id === graph.field?.id} onSelect={(d: RefProp) => (vm.view.graph = { ...(vm.view.graph ?? {}), field: d.id })} search={refProps.length > 8} listLabel="Arrows from" align="end" name="Arrows from" value={graph.field?.name ?? 'None'} testid="graph-field" itemTestid={(d: RefProp) => `graph-field-${d.id}`} />
			</SettingRow>
			<SettingRow size="sm" label="Card positions">
				<Button variant="ghost" size="sm" disabled={!moved} onclick={() => vm.tidyGraph()} data-testid="graph-tidy">Tidy up</Button>
			</SettingRow>
		{:else}
			<SettingRow size="sm" label={kind === 'list' ? 'Image' : 'Card preview'}>
				<PanelPick items={covers} key={(c: Cover) => c.id} label={(c: Cover) => c.name} icon={(c: Cover) => c.icon} selected={(c: Cover) => c.id === coverNow.id} onSelect={pickCover} listLabel={kind === 'list' ? 'Image' : 'Card preview'} align="end" name={kind === 'list' ? 'Image' : 'Card preview'} value={coverNow.name} valueIcon={coverNow.icon} testid="cards-cover" itemTestid={(c: Cover) => `cards-cover-${c.id}`} />
			</SettingRow>
			{#if preview.kind === 'content'}
				<SettingRow size="sm" label="Preview height">
					<PanelPick items={PREVIEW_LENGTHS} key={(o: Len) => o.value} label={(o: Len) => o.label} selected={(o: Len) => o.value === lenNow.value} onSelect={(o: Len) => (vm.view.gallery.length = o.value)} search={false} listLabel="Preview height" align="end" name="Preview height" value={lenNow.label} testid="cards-length" itemTestid={(o: Len) => `cards-length-${o.value}`} />
				</SettingRow>
			{/if}
			{#if (preview.kind === 'field' || preview.kind === 'image') && !(kind !== 'list' && g.masonry)}
				<SettingRow size="sm" label="Fit">
					<PanelPick items={FITS} key={(o: Fit) => o.value} label={(o: Fit) => o.label} selected={(o: Fit) => o.value === g.fit} onSelect={(o: Fit) => (vm.view.gallery.fit = o.value)} search={false} listLabel="Cover fit" align="end" name="Cover fit" value={FITS.find((o) => o.value === g.fit)?.label ?? 'Fill'} testid="cards-fit" itemTestid={(o: Fit) => `cards-fit-${o.value}`} />
				</SettingRow>
			{/if}
			{#if kind === 'list'}
				{#if g.cover}
					<SettingRow size="sm" label="Image side">
						<PanelPick items={SIDES} key={(o: Pick) => o.id} label={(o: Pick) => o.name} icon={(o: Pick) => o.icon} selected={(o: Pick) => o.id === rows.picture} onSelect={(o: Pick) => setRows({ picture: o.id === 'start' ? 'start' : undefined })} search={false} listLabel="Image side" align="end" name="Image side" value={rows.picture === 'start' ? 'Left' : 'Right'} testid="list-picture-side" itemTestid={(o: Pick) => `list-picture-side-${o.id}`} />
					</SettingRow>
					{#if rows.picture === 'start'}
						<SettingRow size="sm" label="Initials">
							<PanelPick items={initialsFrom} key={(o: Pick) => o.id} label={(o: Pick) => o.name} icon={(o: Pick) => o.icon} selected={(o: Pick) => o.id === initialsNow.id} onSelect={(o: Pick) => setRows({ initials: o.id || undefined })} listLabel="Initials" align="end" name="Initials" value={initialsNow.name} valueIcon={initialsNow.icon} testid="list-initials" itemTestid={(o: Pick) => `list-initials-${o.id || 'none'}`} />
						</SettingRow>
					{/if}
				{/if}
				<SettingRow size="sm" label="Checkbox">
					<PanelPick items={checks} key={(o: CheckPick) => o.id} label={(o: CheckPick) => o.name} icon={(o: CheckPick) => o.icon} selected={(o: CheckPick) => o.id === checkNow.id} disabled={(o: CheckPick) => !!o.off} onSelect={(o: CheckPick) => setRows({ check: o.id || undefined })} listLabel="Checkbox" align="end" name="Checkbox" value={checkNow.name} valueIcon={checkNow.icon} testid="list-check" itemTestid={(o: CheckPick) => `list-check-${o.id || 'none'}`}>
						{#snippet row(o: CheckPick)}
							<ParasolIcon name={o.icon} class="text-muted-foreground" />
							<span class="flex min-w-0 flex-col" data-testid="list-check-{o.id || 'none'}">
								<span class="truncate" data-slot="menu-item-text">{o.name}</span>
								{#if o.off}<span class="dv-pick-hint">{o.off}</span>{/if}
							</span>
						{/snippet}
					</PanelPick>
				</SettingRow>
				<SettingRow size="sm" label="Beside title">
					<PanelPick items={asides} key={(o: Pick) => o.id} label={(o: Pick) => o.name} icon={(o: Pick) => o.icon} selected={(o: Pick) => o.id === asideNow.id} onSelect={(o: Pick) => setRows({ aside: o.id || undefined })} listLabel="Beside title" align="end" name="Beside title" value={asideNow.name} valueIcon={asideNow.icon} testid="list-aside" itemTestid={(o: Pick) => `list-aside-${o.id || 'none'}`} />
				</SettingRow>
				{#if rows.aside}
					<SettingRow size="sm" label="Position" sub>
						<PanelPick items={PLACES} key={(o: Pick) => o.id} label={(o: Pick) => o.name} icon={(o: Pick) => o.icon} selected={(o: Pick) => o.id === placeNow.id} onSelect={(o: Pick) => setRows({ asidePlace: o.id === 'above' ? 'above' : undefined })} search={false} listLabel="Position" align="end" name="Position" value={placeNow.name} valueIcon={placeNow.icon} testid="list-aside-place" itemTestid={(o: Pick) => `list-aside-place-${o.id}`} />
					</SettingRow>
				{/if}
				<SettingRow size="sm" label="Lines">
					<PanelPick items={LINES} key={(o: Pick) => o.id} label={(o: Pick) => o.name} selected={(o: Pick) => o.id === linesNow.id} onSelect={(o: Pick) => setRows({ lines: o.id ? (Number(o.id) as 1 | 2 | 3) : undefined })} search={false} listLabel="Lines" align="end" name="Lines" value={linesNow.name} testid="list-lines" itemTestid={(o: Pick) => `list-lines-${o.id || 'auto'}`} />
				</SettingRow>
				{#if !rows.lines && !rows.inline}
					<SettingRow size="sm" label="Title lines">
						<PanelPick items={LINES} key={(o: Pick) => o.id} label={(o: Pick) => o.name} selected={(o: Pick) => o.id === titleLinesNow.id} onSelect={(o: Pick) => setRows({ titleLines: o.id ? (Number(o.id) as 1 | 2 | 3) : undefined })} search={false} listLabel="Title lines" align="end" name="Title lines" value={titleLinesNow.name} testid="list-title-max" itemTestid={(o: Pick) => `list-title-max-${o.id || 'auto'}`} />
					</SettingRow>
				{/if}
				{#if rows.lines === 3}
					<SettingRow size="sm" label="Preview">
						<PanelPick items={previews} key={(o: Pick) => o.id} label={(o: Pick) => o.name} icon={(o: Pick) => o.icon} selected={(o: Pick) => o.id === previewNow.id} onSelect={(o: Pick) => setRows({ preview: o.id || undefined })} listLabel="Preview" align="end" name="Preview" value={previewNow.name} valueIcon={previewNow.icon} testid="list-preview-source" itemTestid={(o: Pick) => `list-preview-source-${o.id || 'none'}`} />
					</SettingRow>
					{#if rows.preview}
						<SettingRow size="sm" label="Preview lines" sub>
							<PanelPick items={PREVIEW_LINES} key={(o: Pick) => o.id} label={(o: Pick) => o.name} icon={(o: Pick) => o.icon} selected={(o: Pick) => o.id === previewLinesNow.id} onSelect={(o: Pick) => setRows({ previewLines: o.id === '1' ? undefined : (Number(o.id) as 2 | 3) })} search={false} listLabel="Preview lines" align="end" name="Preview lines" value={previewLinesNow.name} valueIcon={previewLinesNow.icon} testid="list-preview-lines" itemTestid={(o: Pick) => `list-preview-lines-${o.id}`} />
						</SettingRow>
					{/if}
				{/if}
				{#if rows.lines === 2 || rows.lines === 3}
					<SettingRow size="sm" label="Wrap titles">
						<Switch checked={rows.titleLines > 1} onCheckedChange={(v) => setRows({ titleLines: v ? 2 : undefined })} aria-label="Wrap titles" data-testid="list-title-lines" />
					</SettingRow>
				{/if}
				{#if unreads.length > 1}
					<SettingRow size="sm" label="Unread">
						<PanelPick items={unreads} key={(o: Pick) => o.id} label={(o: Pick) => o.name} icon={(o: Pick) => o.icon} selected={(o: Pick) => o.id === unreadNow.id} onSelect={(o: Pick) => setRows({ unread: o.id || undefined })} listLabel="Unread" align="end" name="Unread" value={unreadNow.name} valueIcon={unreadNow.icon} testid="list-unread" itemTestid={(o: Pick) => `list-unread-${o.id || 'none'}`} />
					</SettingRow>
				{/if}
				{#if vm.source.can.edit && rows.lines !== 1}
					<SettingRow size="sm" label="Empty properties" disabled={card} reason={card ? 'Off while the preview shares its lines with the properties' : undefined}>
						<PanelPick items={EMPTIES} key={(o: Pick) => o.id} label={(o: Pick) => o.name} icon={(o: Pick) => o.icon} selected={(o: Pick) => o.id === emptyNow.id} onSelect={(o: Pick) => setRows({ empty: (o.id || undefined) as ListRows['empty'] })} search={false} listLabel="Empty properties" align="end" name="Empty properties" value={emptyNow.name} valueIcon={emptyNow.icon} testid="list-empty" itemTestid={(o: Pick) => `list-empty-${o.id || 'hide'}`} />
					</SettingRow>
				{/if}
			{/if}
			{#if kind !== 'list'}
				<SettingRow size="sm" label="Card size">
					<PanelPick items={SIZES} key={(o: Size) => o.value} label={(o: Size) => o.label} selected={(o: Size) => o.value === g.size} onSelect={(o: Size) => (vm.view.gallery.size = o.value)} search={false} listLabel="Card size" align="end" name="Card size" value={SIZES.find((o) => o.value === g.size)?.label ?? 'Medium'} testid="cards-size" itemTestid={(o: Size) => `cards-size-${o.value}`} />
				</SettingRow>
				<SettingRow size="sm" label="Masonry">
					<Switch checked={!!g.masonry} onCheckedChange={(v) => (vm.view.gallery.masonry = v || undefined)} aria-label="Masonry" data-testid="cards-masonry" />
				</SettingRow>
			{/if}
			<SettingRow size="sm" label="Property names">
				<Switch checked={g.showNames} onCheckedChange={(v) => (vm.view.gallery.showNames = v)} aria-label="Property names" data-testid="cards-names" />
			</SettingRow>
			{#if kind === 'list'}
				<SettingRow size="sm" label="Click a title to rename it">
					<Switch checked={!!vm.view.titleRenames} onCheckedChange={(v) => (vm.view.titleRenames = v || undefined)} aria-label="Click a title to rename it" data-testid="layout-title-renames" />
				</SettingRow>
			{/if}
		{/if}
		{#if iconField(vm.source)}
			<SettingRow size="sm" label="Show page icon">
				<Switch checked={showsPageIcons(vm.view)} onCheckedChange={(v) => (vm.view.pageIcons = v ? undefined : false)} aria-label="Show page icon" data-testid="layout-page-icons" />
			</SettingRow>
		{/if}
		{#if opens}
			<SettingRow size="sm" label="Open pages in">
				<PanelPick items={OPENS} key={(o: Open) => o.value} label={(o: Open) => o.label} icon={(o: Open) => o.icon} selected={(o: Open) => o.value === openNow.value} onSelect={(o: Open) => (vm.view.openIn = o.value)} search={false} listLabel="Open pages in" align="end" name="Open pages in" value={openNow.label} valueIcon={openNow.icon} testid="layout-open-in" itemTestid={(o: Open) => `layout-open-in-${o.value}`} />
			</SettingRow>
			{#if kind === 'table' && openNow.value === 'side'}
				<SettingRow size="sm" label="While side peek is open">
					<PanelPick items={PEEKS} key={(o: Peek) => o.value} label={(o: Peek) => o.label} icon={(o: Peek) => o.icon} selected={(o: Peek) => o.value === peekNow.value} onSelect={(o: Peek) => (vm.view.sidePeek = { ...vm.view.sidePeek, show: o.value })} search={false} listLabel="While side peek is open" align="end" name="While side peek is open" value={peekNow.label} valueIcon={peekNow.icon} testid="layout-side-peek" itemTestid={(o: Peek) => `layout-side-peek-${o.value}`} />
				</SettingRow>
			{/if}
		{/if}
	</div>
</div>

<style>
	/* What a grayed-out row still needs, under its name. */
	.dv-pick-hint {
		color: var(--muted-foreground);
		font-size: var(--parasol-type-label);
		white-space: normal;
	}
	/* The rows sit on the panel's own padding; SettingRow keeps them one height. */
	.dvp-panel-body {
		gap: 0;
		padding: var(--parasol-space-1) var(--parasol-space-3) var(--parasol-space-2);
	}
	/* A layout's card: its icon on a wide, short chip. A text tint (rule 82): --muted, a page fill, sank into a dark menu. */
	.dv-kind {
		display: flex;
		align-items: center;
		justify-content: center;
		height: var(--parasol-space-14);
		border-radius: var(--parasol-radius-6);
		background: var(--parasol-tint-active);
		color: var(--muted-foreground);
	}
	.dv-kinds-note {
		margin: 0 0 var(--parasol-space-2);
		color: var(--muted-foreground);
		font-size: var(--parasol-type-label);
	}
</style>
