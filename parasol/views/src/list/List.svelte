<!--
  The list view: one row per item, drawn with the kit's ListRow: its title, its properties on a
  line underneath, and its picture at the end (when the view has a cover). Grouped, each group is a section.
  Layout settings' row options (core/view.ts ListRows) make it a mail or contacts list: the
  picture at the start, square; a property at the end of the title line (a date); a set number of
  lines (1 the title; 2 the properties on one line; 3 then a preview: the page's opening words or a
  text property, on as many lines as `previewLines`). With a longer preview or titles that wrap, a
  row is a card whose title, properties and preview share its lines (ListRows, listCard). It narrows to ~240px with nothing cut but text. `unread` names a checkbox property
  that marks a row unread (a bolder title and a dot at its end, as in Mail), and `initials` the
  property whose first letter a row with no picture (or one that fails to load) shows in its place.
  Pointer and keys are the item layouts' shared ones (../parts/items.ts): press to select, drag
  to move.
-->
<script lang="ts">
	import NoMatches from '../parts/NoMatches.svelte'
	import { ParasolIcon } from '@parasolui/ui/icon'
	import { Button } from '@parasolui/ui/button'
	import { shellTooltip, ListRow, Skeleton, markScrolls } from '@parasolui/ui/desktop'
	import type { ViewModel } from '../view-model.svelte'
	import { GroupHeader, type Hue } from '@parasolui/ui/group-header'
	import ItemFields from '../parts/ItemFields.svelte'
	import ItemTitle from '../parts/ItemTitle.svelte'
	import RowIcon from '../parts/RowIcon.svelte'
	import SubitemToggle from '../parts/SubitemToggle.svelte'
	import { subitemDisplay } from '../core/subitems'
	import SortOnceItems from '../parts/SortOnceItems.svelte'
	import NewGroup from '../parts/NewGroup.svelte'
	import * as DropdownMenu from '@parasolui/ui/dropdown-menu'
	import BulkEditor from '../parts/BulkEditor.svelte'
	import { marquee } from '../parts/marquee'
	import { edgeFadeOptions, listFade, RowWindow } from '@parasolui/ui/list'
	import { holdTopWhileFilling, windowWhileFilling } from '../parts/hold-top.svelte'
	import { anyCover, coverPicture, itemCopy, itemKey, menuItem, openItem, pressItem, triageKey } from '../parts/items'
	import { isPaged } from '../sources/paged.svelte'
	import ScrollPopout from '../parts/ScrollPopout.svelte'
	import { frameStyle } from '@parasolui/ui/picture'
	import { initialOf, listCard, listOwnFields, listPlaceholder, listRows, openTip, shortWhen, shownCover, titleRenames } from '../core/view'
	import { rowCount } from '../core/query'
	import LoadMore from '../parts/LoadMore.svelte'
	import { SvelteSet } from 'svelte/reactivity'
	import { formatValue, isEmpty } from '../core/types'
	import { plainText } from '../core/rich'
	import { previewBodyOf, type Field } from '../core/model'
	import { previewText } from '@parasolui/editor/preview-json'
	import { keepInPlace } from '../parts/anchor'
	import { GroupedOrder, rowsOf } from '../parts/grouped-order'
	import { layoutMotion } from '../parts/reorder.svelte'
	import { holdsTouch } from '@parasolui/ui/drag'
	import { CheckMark } from '@parasolui/ui/value'
	import { viewport } from '@parasolui/ui/viewport'
	import { canCheck, checkStateOf, toggledCheck } from '../core/check'
	import { tick, untrack } from 'svelte'

	let { vm }: { vm: ViewModel } = $props()

	let root = $state<HTMLDivElement>()
	// Rows slide when the view re-sorts, filters or groups, and cascade in on the first render; not
	// beside a table's side peek, where the list takes the table's place and must show its rows at once.
	layoutMotion(() => vm, () => root, { stagger: untrack(() => vm.layout === vm.view.kind) })
	// Where focus goes back to after a menu or the bulk bar acts (vm.refocus).
	$effect(() => {
		// The cleanup clears this model, not the next one the prop already gives.
		const m = vm
		vm.root = root ?? null
		if (root && vm.focusNext) {
			vm.focusNext = false
			root.focus({ preventScroll: true })
		}
		// Its keys, for a key pressed while focus was nowhere (ViewHost hands it here).
		const keys = (e: KeyboardEvent) => triageKey(e, vm) || itemKey(e, vm)
		vm.keys = keys
		return () => {
			if (m.root === root) m.root = null
			if (m.keys === keys) m.keys = null
		}
	})
	const cover = $derived(vm.view.gallery.cover)
	/** Layout settings' Click to rename: a click on a title types in it, with Open beside it. */
	const renames = $derived(titleRenames(vm.view))
	const hidden = $derived(new Set(vm.view.hiddenRows))
	/** Layout settings' row options (ListRows): picture side, the title line's property, lines, preview. */
	const rows = $derived(listRows(vm.view))
	/** A picture slot at the row's start, kept on every row so titles line up, but only when some row has a picture. */
	const lead = $derived(!!cover && rows.picture === 'start' && anyCover(vm))
	const own = $derived(listOwnFields(vm.view))
	const lineFields = $derived(vm.listFields.filter((f) => !own.has(f.id)))
	const setFromPlaceholder = (id: string) => (f: Field, at: DOMRect) => vm.setFrom(f.id, id, at)
	/**
	 * The view shows a property on the line under the title: every row keeps that line, a row with
	 * no value too, so the rows are one height (as Mail's, Notes' and Notion's rows are).
	 */
	const reserve = $derived(lineFields.some((f) => !f.primary && f.id !== shownCover(vm.view)))
	/** One line: title, then the properties at its end (ListRows.inline). */
	const oneLine = $derived(rows.inline || rows.lines === 1)
	/**
	 * A card (ListRows.previewLines, .titleLines): its lines are shared. The title takes what it wraps
	 * to, the properties one line when the row has a value among them, the preview the rest (ListRow
	 * `lines`). Every card is as tall as the tallest it can be: a wrapped title and the properties line.
	 */
	const card = $derived(listCard(vm.view))
	const cardLines = $derived(1 + rows.previewLines + (reserve ? 1 : 0))
	const cardHeight = $derived(
		`calc(${rows.titleLines} * var(--parasol-leading-body) + ${cardLines - rows.titleLines} * var(--parasol-leading-label) + ${reserve ? 2 : 1} * 0.25rem${rows.aside && rows.asidePlace === 'above' ? ' + var(--parasol-leading-caption) + 0.25rem' : ''})`,
	)
	const hasValues = (id: string) => lineFields.some((f) => !f.primary && f.id !== shownCover(vm.view) && !isEmpty(vm.cell(id, f.id).value))
	/** A title may take two lines (Wrap titles), except on a one-line row. */
	const titleLines = $derived(rows.titleLines > 1 && !oneLine ? 2 : 1)
	/** The most lines a title takes: a row of set lines' (above), or on Auto the view's Title lines (unset: as many as it needs). */
	const titleMax = $derived(rows.lines || rows.inline ? titleLines : vm.view.list?.titleLines)
	/** Layout settings' Empty properties (ListRows.empty, .placeholders): an empty property's placeholder, a click on which sets it. Only where rows can be edited. */
	const placeholder = $derived(vm.source.can.edit && !card && (vm.view.list?.empty || vm.view.list?.placeholders) ? (f: Field) => listPlaceholder(vm.view, f) : undefined)
	/** The view nests sub-items: each row starts with its indent and toggle. */
	const nests = $derived(!!vm.view.subitems && !!vm.result.subitems && subitemDisplay(vm.view.subitems, vm.layout) === 'nested')
	/** On a phone the toggle goes to the row's end (Todoist's app), away from the checkbox a thumb reaches for. */
	const toggleAtEnd = $derived(nests && viewport.phone)
	/**
	 * Layout settings' Checkbox (ListRows.check): the property drawn as a box at the row's start, after
	 * a nested row's toggle (as Notion and Todoist put it). Only one that can be a checkbox now: a
	 * choice property that lost its Unchecked or Checked group draws no box.
	 */
	const checkField = $derived(rows.check ? vm.source.fields.find((f) => f.id === rows.check && canCheck(f)) : undefined)
	const checkOf = (id: string) => (checkField ? checkStateOf(checkField, vm.cell(id, checkField.id).value) : 'unchecked')
	const canTick = $derived(!!checkField && vm.source.can.edit && !checkField.readOnly && !checkField.computed)
	function tickRow(id: string) {
		const f = checkField!
		// A choice in several may be here only in part (vm.held).
		vm.held([id], [f.id], () => {
			const value = toggledCheck(f, vm.cell(id, f.id).value)
			if (value === undefined) return
			vm.source.write([{ row: id, field: f.id, value }], checkOf(id) === 'checked' ? `Uncheck ${f.name}` : `Check ${f.name}`)
		})
	}
	/** Option/Alt-click or a long press on a choice's box, or any click on an in-between one (Doing could mean either way): its options, under the box (the picker a placeholder opens). */
	const checkChoices = (id: string) => (e: HTMLElement) => checkField && vm.setProperty(checkField.id, [id], e.getBoundingClientRect(), true)
	const asideField = $derived(rows.aside ? vm.source.fields.find((f) => f.id === rows.aside) : undefined)
	const previewField = $derived(rows.lines === 3 && rows.preview && rows.preview !== 'content' ? vm.source.fields.find((f) => f.id === rows.preview) : undefined)
	/** Layout settings' Unread: the checkbox property that marks a row unread while it's checked. */
	const unreadField = $derived(rows.unread ? vm.source.fields.find((f) => f.id === rows.unread && f.type === 'checkbox') : undefined)
	const unread = (id: string) => !!unreadField && vm.cell(id, unreadField.id).value === true
	/** Layout settings' Initials: the property whose first letter stands in for a missing picture at the row's start. */
	const initialsField = $derived(rows.initials ? vm.source.fields.find((f) => f.id === rows.initials) : undefined)
	function initial(id: string): string {
		const f = initialsField
		if (!f) return ''
		return initialOf(f.primary ? vm.title(id) : formatValue(vm.cell(id, f.id).value, f))
	}
	/** Pictures that failed to load: their rows draw what a row with no picture draws, not a broken image. */
	const failed = new SvelteSet<string>()
	/** The title line's property, as text: a date short, as a mail list shows it (shortWhen). */
	function aside(id: string): string | undefined {
		if (!asideField) return undefined
		const v = vm.cell(id, asideField.id).value
		return isEmpty(v) ? undefined : ((asideField.type === 'date' && !vm.kind(asideField)?.def?.format && shortWhen(v)) || vm.format(v, asideField))
	}
	/** The preview line: the page's opening words, or a text property's. */
	function preview(id: string): string {
		if (rows.lines !== 3 || !rows.preview) return ''
		if (rows.preview === 'content') return previewText(previewBodyOf(vm.source, id))
		return previewField ? plainText(vm.cell(id, previewField.id).value) : ''
	}

	/**
	 * Every item in order, group headers and New buttons included, so the window (design rule 86)
	 * knows how tall what's above the screen is; each group draws its own drawn part (`win.span`).
	 */
	type Item = { key: string; kind: 'head' | 'row' | 'more' | 'new'; id?: string }
	/**
	 * Over a positional source (a paged or query source, far longer than what it holds) the list
	 * works from the count and the rows held: only the drawn rows are items, and the window's offsets
	 * are arithmetic (DataSource's `total`, `rowAt`, `positionOf`). Fixed for the view model.
	 */
	const positional = $derived(vm.positional)
	/** Grouped and drawn by place, as rows come in parts (ViewModel.fills): headings, rows and New placed from the groups. */
	const placed = $derived(positional && vm.result.groups ? new GroupedOrder(vm.result.groups, () => (vm.source.addRow ? 1 : 0)) : null)
	let made = new Map<string, Item>()
	function itemAt(i: number): Item {
		if (placed) {
			const { k, j } = placed.at(i)
			const g = placed.groups[k]
			if (j < 0) return remember({ key: `h\u0000${g.key}`, kind: 'head' })
			if (j >= rowsOf(g).length) return remember({ key: `n\u0000${g.key}`, kind: 'new' })
			return remember({ key: `${g.key}\u0000${g.rows[j]}`, kind: 'row', id: g.rows[j] })
		}
		return remember({ key: `\u0000${vm.order.at(i)!}`, kind: 'row', id: vm.order.at(i)! })
	}
	/** The same object for an item while it's drawn, so it isn't drawn again. */
	function remember(it: Item): Item {
		const was = made.get(it.key)
		if (was) return was
		if (made.size > 4000) made = new Map()
		made.set(it.key, it)
		return it
	}
	/** Where an item is by its key, drawn by place. */
	function placeOf(key: string): number {
		const cut = key.indexOf('\u0000')
		if (!placed) return vm.order.indexOf(key.slice(cut + 1))
		const a = key.slice(0, cut)
		const b = key.slice(cut + 1)
		// A row (its group's key, then its id), else a heading or a group's New.
		const k = placed.group(a)
		const row = k < 0 ? -1 : placed.rowIn(k, b)
		if (row >= 0) return row
		const g = placed.group(b)
		if (g < 0) return -1
		return a === 'h' ? placed.head(g) : a === 'n' ? placed.head(g) + 1 + rowsOf(placed.groups[g]).length : -1
	}
	/** The key a row is drawn by: in the first group that shows it. */
	function keyOfRow(id: string): string {
		if (!placed) return `\u0000${id}`
		const k = placed.firstGroupOf(id)
		return `${k < 0 ? '' : placed.groups[k].key}\u0000${id}`
	}
	const flat = $derived.by(() => {
		const items: Item[] = []
		const spans = new Map<string, [number, number]>()
		if (positional) return { items, spans }
		const add = (group: string, ids: string[], head: boolean, more: boolean) => {
			if (head) items.push({ key: `h\u0000${group}`, kind: 'head' })
			const a = items.length
			for (const id of ids) items.push({ key: `${group}\u0000${id}`, kind: 'row', id })
			spans.set(group, [a, items.length])
			if (more) items.push({ key: `m\u0000${group}`, kind: 'more' })
			if (vm.source.addRow) items.push({ key: `n\u0000${group}`, kind: 'new' })
		}
		if (vm.result.groups) for (const g of vm.result.groups) add(g.key, g.collapsed ? [] : g.rows, true, !g.collapsed && !!g.more)
		else add('', vm.result.rows, false, !!vm.result.more)
		return { items, spans }
	})
	/** A group's rows' places, drawn by place. */
	function groupSpan(group: string, n: number): [number, number] {
		const k = placed!.group(group)
		const a = k < 0 ? 0 : placed!.head(k) + 1
		return [a, a + n]
	}
	/** The space between items, which the window counts after each one so the gaps match (rule 86). */
	let gap = $state(2)
	$effect(() => {
		const items = root?.querySelector('.dv-items')
		if (items) gap = parseFloat(getComputedStyle(items).rowGap) || 0
	})
	const rowEstimate = () => (rows.inline ? 36 : oneLine ? 40 : card ? 40 + 18 * cardLines : rows.lines === 3 ? 86 : vm.listFields.length > 1 ? 58 : 40)
	// Each part would otherwise draw and repaint every row of a short layout (a search's first matches).
	const whileFilling = windowWhileFilling(() => vm, () => win)
	const win = new RowWindow(
		() => flat.items,
		(it) => (it.kind === 'row' ? rowEstimate() : 36),
		{
			positional: () => (positional ? { count: placed ? placed.count : vm.order.length, at: itemAt, indexOf: placeOf, estimate: rowEstimate(), odd: placed?.odd(36, () => 36) } : null),
			windowed: whileFilling.windowed,
			overscanNow: whileFilling.overscan,
		},
	)
	holdTopWhileFilling(() => vm, win)
	/**
	 * The groups near the screen, first to last: only their headings' counts roll as rows come. A
	 * count off the screen changes unseen, and rolling every heading's count on each part cost the
	 * page more than the part itself.
	 */
	const groupIndex = $derived(new Map((vm.result.groups ?? []).map((g, k) => [g.key, k])))
	function groupOfItem(i: number): number {
		if (placed) return placed.at(i).k
		const it = win.at(i)
		const cut = it.key.indexOf('\u0000')
		return groupIndex.get(it.kind === 'row' ? it.key.slice(0, cut) : it.key.slice(cut + 1)) ?? -1
	}
	const nearGroups = $derived.by((): [number, number] | null => {
		const n = win.count
		if (!vm.result.groups || !win.on || !n) return null
		const { start, end } = win.range
		const from = groupOfItem(Math.min(start, n - 1))
		const last = groupOfItem(Math.max(0, Math.min(end, n) - 1))
		return from < 0 || last < from ? null : [from, last]
	})
	// A server-paged source (sources/paged) fetches the rows near the screen. It never groups, so
	// each item is a row, at the same place as in vm.rows.
	$effect(() => {
		const s = vm.source
		if (!isPaged(s) || !positional) return
		const { start, end } = win.range
		s.want(start, end)
	})
	/** A row's element id, for the list's aria-activedescendant. */
	const itemDomId = (id: string) => `dv-item-${id}`
	// Focus stays on the list (a grid) as the arrows and clicks move the selection: it names the row
	// the keys are on (selected, else open), once that row is drawn, so a screen reader reads each row as it's reached.
	let active = $state<string | undefined>()
	$effect(() => {
		const id = vm.cursor
		void win.range
		void tick().then(() => (active = id && root?.querySelector(`[data-row-id="${CSS.escape(id)}"]`) ? itemDomId(id) : undefined))
	})
	// The opened card stays under the pointer as a page opening beside the view narrows it (rule 103).
	const hold = {
		id: () => vm.opened,
		find: (id: string) => root?.querySelector(`[data-row-id="${CSS.escape(id)}"]`),
		reveal: (id: string) => vm.reveal?.(id),
	}
	$effect(() => {
		// The cleanup clears this model, not the next one the prop already gives.
		const m = vm
		const reveal = (id: string) => {
			const it = positional ? { key: keyOfRow(id) } : flat.items.find((x) => x.id === id)
			if (it) return win.reveal(it.key, () => root?.querySelector(`[data-row-id="${CSS.escape(id)}"]`))
		}
		vm.reveal = reveal
		return () => {
			if (m.reveal === reveal) m.reveal = null
		}
	})
	// Drawn in place of a table beside its side peek, the open row shows where it sat in the table.
	$effect(() => {
		untrack(() => {
			const id = vm.opened
			const was = vm.handoff
			if (id && vm.layout !== vm.view.kind) void placeOpened(id, was?.id === id ? was.y : null)
		})
	})
	async function placeOpened(id: string, y: number | null) {
		const it = positional ? { key: keyOfRow(id) } : flat.items.find((x) => x.id === id)
		const find = () => root?.querySelector(`[data-row-id="${CSS.escape(id)}"]`)
		if (!it || !root) return
		await win.reveal(it.key, find)
		// A row the window wasn't drawing comes in with the scroll, a frame later.
		if (!find()) await new Promise(requestAnimationFrame)
		const el = find()
		if (el && y !== null) root.scrollTop += el.getBoundingClientRect().top - root.getBoundingClientRect().top - y
	}
</script>

{#snippet items(ids: string[], group: string, more: boolean)}
	{@const [a, b] = placed ? groupSpan(group, ids.length) : positional ? [0, win.count] : (flat.spans.get(group) ?? [0, ids.length])}
	{@const sp = win.span(a, b)}
	<div class="dv-items" role="rowgroup" data-drop-group={group}>
		{#if sp.top}<div class="dv-gap-top" style:height="{sp.top}px" aria-hidden="true"></div>{/if}
		{#each positional && !placed ? win.visible.map((it) => it.id!) : win.on ? ids.slice(sp.start - a, sp.end - a) : ids as id (id)}
			{#if vm.isPending(id)}
			<!-- A row a server-paged source hasn't fetched yet (sources/paged): grey bars until it comes. -->
			<div class="dv-item dv-pending" class:fixed={!!rows.lines || rows.inline} role="row" aria-busy="true" data-row-id={id} data-testid="pending-row" {@attach win.on && win.measure(`${group}\u0000${id}`, gap)}>
				<div class="dv-main" role="gridcell"><span class="dv-pending-lines"><Skeleton width="45%" />{#if !oneLine}<Skeleton width="25%" height="0.625rem" />{/if}</span></div>
			</div>
			{:else}
			{@const framed = coverPicture(vm, id)}
			{@const pic = framed?.src && !failed.has(framed.src) ? framed.src : null}
			{@const ticked = checkField ? checkOf(id) : null}
			<!-- svelte-ignore a11y_click_events_have_key_events -->
			<div class="dv-item" class:still={!win.on && !vm.sel.isRow(id) && vm.opened !== id} class:on={vm.showsSelected(id)} class:hiddenrow={hidden.has(id)} class:dimrow={!!vm.result.dim?.[id]} class:opened={vm.opened === id} class:fixed={!!rows.lines || rows.inline} class:wraps={titleLines === 2} class:card class:inline={rows.inline} class:unread={unread(id)} style:--dv-card-h={card ? cardHeight : undefined} role="row" tabindex="-1" aria-selected={vm.sel.isRow(id)} id={itemDomId(id)} data-row-id={id} data-group={group} data-testid="list-item" {@attach win.on && win.measure(`${group}\u0000${id}`, gap)} onpointerdown={(e) => pressItem(e, vm, id, root, 'y')} oncontextmenu={(e) => menuItem(e, vm, id)} ondblclick={(e) => openItem(e, vm, id)}>
				<!-- The row's content is the kit's ListRow; this element is only what the view owns: the press, the selection, the rule. -->
				<div class="dv-main" class:nest={nests || !!checkField} class:checked={ticked === 'checked'} role="gridcell">
					<!-- A nested row's indent and toggle come before the whole row, so its properties line up under its title; then its checkbox. On a phone the toggle is at the row's end instead. -->
					{#if nests}<span class="dv-nest"><SubitemToggle {vm} {id} place="list" part={toggleAtEnd ? 'indent' : 'both'} /></span>{/if}
					{#if checkField && ticked}
						<span class="dv-nest dv-check-slot">
							{#if canTick}
								<CheckMark class="dv-row-check" checked={ticked === 'checked' ? true : ticked === 'between' ? 'mixed' : false} label={checkField.name} data-testid="list-check-box" ontoggle={(e) => (ticked === 'between' && checkField.type === 'choice' ? checkChoices(id)(e.currentTarget as HTMLElement) : tickRow(id))} onmenu={checkField.type === 'choice' ? checkChoices(id) : undefined} />
							{:else}<CheckMark class="dv-row-check" checked={ticked === 'checked' ? true : ticked === 'between' ? 'mixed' : false} label={checkField.name} data-testid="list-check-box" />{/if}
						</span>
					{/if}
					{#snippet thumb()}
						{@const letter = pic ? '' : initial(id)}
						<span class="dv-thumb" class:lead={rows.picture === 'start'} class:empty={!pic && !letter} data-lines={rows.lines ?? 2}>
							{#if pic}<img src={pic} alt="" draggable="false" style={vm.view.gallery.fit === 'cover' ? frameStyle(framed) : 'object-fit: contain;'} onerror={() => failed.add(pic)} />
							{:else if letter}<span class="dv-initial" aria-hidden="true" data-testid="list-initial">{letter}</span>{/if}
						</span>
					{/snippet}
					{#snippet unreadMark()}
						{#if unread(id)}<span class="dv-unread" role="img" aria-label="Unread" data-testid="list-unread-dot"></span>{/if}
					{/snippet}
					{#snippet fieldsLine(line: boolean)}
						{#if reserve}<span class="dv-line" data-testid="list-line"><ItemFields {vm} {id} fields={lineFields} {line} {placeholder} onplaceholder={setFromPlaceholder(id)} /></span>{/if}
					{/snippet}
					{#snippet cardLine()}{@render fieldsLine(true)}{/snippet}
					{#snippet under()}
						{#if rows.lines === 3}
							<!-- Both lines are kept on every row, empty or not, as Mail keeps its preview lines. -->
							<span class="dv-lines">
								{@render fieldsLine(true)}
								{#if rows.preview}<span class="dv-preview" data-testid="list-preview">{preview(id)}</span>{/if}
							</span>
						{:else}{@render fieldsLine(rows.lines === 2)}{/if}
					{/snippet}
					<!-- At the end: no picture, no slot, an empty frame on most rows is noise. At the start the
					     slot stays, empty, so every title starts at the same place, unless no row has a picture. -->
					{#snippet inline()}
						<span class="dv-inline"><ItemFields {vm} {id} fields={lineFields} columns {placeholder} onplaceholder={setFromPlaceholder(id)} /></span>
						{#if cover && pic && rows.picture !== 'start'}{@render thumb()}{/if}
					{/snippet}
					<ListRow
						title={vm.title(id)}
						meta={aside(id)}
						metaAbove={rows.asidePlace === 'above'}
						{titleLines}
						preview={card ? preview(id) : undefined}
						lines={card ? cardLines : undefined}
						leading={lead ? thumb : undefined}
						trailing={rows.inline ? inline : cover && pic && rows.picture !== 'start' ? thumb : undefined}
						sub={card ? (reserve && hasValues(id) ? cardLine : undefined) : oneLine || (!reserve && !(rows.lines === 3 && rows.preview)) ? undefined : under}
						mark={unreadField ? unreadMark : undefined}
						wrap={!rows.lines && !rows.inline}
						fixed={!!rows.lines || rows.inline}>
						{#snippet titleContent()}
							{#if renames}
								<!-- Layout settings' Click to rename: the title is a field (a click types in it), and Open sits right after it on hover. -->
								<span class="dv-title-line" class:editing={vm.renaming === id}>
									<RowIcon {vm} {id} class="dv-list-icon" size="var(--dv-list-icon-size)" place="list" toggle={false} />
									<ItemTitle {vm} {id} look="quiet" class="dv-title-field" lines={titleMax} />
									{#if vm.canOpen && vm.renaming !== id}
										<Button variant="outline" size="xs" class="dv-open h-6 gap-1.5 bg-background px-2 text-label font-medium text-muted-foreground" onclick={() => vm.open(id)} data-testid="open-item" data-search-skip {@attach shellTooltip({ text: openTip(vm.view), keys: '⌘↵' })}><ParasolIcon name="lucide:panel-right-open" class="size-3.5" />Open</Button>
									{/if}
								</span>
							{:else}<span class="dv-title-line"><RowIcon {vm} {id} class="dv-list-icon" size="var(--dv-list-icon-size)" place="list" toggle={false} /><ItemTitle {vm} {id} lines={titleMax} /></span>{/if}
						{/snippet}
					</ListRow>
					{#if toggleAtEnd}<span class="dv-nest"><SubitemToggle {vm} {id} place="list" part="toggle" /></span>{/if}
				</div>
			</div>
			{/if}
		{/each}
		{#if sp.bottom}<div style:height="{sp.bottom}px" aria-hidden="true"></div>{/if}
		{#if more}
			<!-- The view's load limit keeps rows back (ViewConfig.loadLimit): Load more, in a row and cell of its own as New is. -->
			<div class="dv-new-row" role="row" data-testid="load-more-row"><div role="gridcell">
				<LoadMore {vm} group={vm.result.groups ? group : undefined} class="dv-new w-full justify-start" />
			</div></div>
		{/if}
		{#if vm.source.addRow}
			<!-- In a row and cell of its own, so the grid always owns a row (axe aria-required-children). -->
			<div class="dv-new-row" role="row"><div role="gridcell">
				<Button variant="ghost" size="sm" class={['dv-new w-full justify-start gap-1.5 font-normal text-muted-foreground', vm.empty && 'dv-mock']} onclick={() => (group ? vm.addRowIn(group) : vm.addRow())} data-parasol-row-button data-testid="list-new"><ParasolIcon name="lucide:plus" class="size-3.5" />{vm.empty ? `Add ${vm.words.row}` : 'New'}</Button>
			</div></div>
		{/if}
	</div>
{/snippet}

<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
<div bind:this={root} class="dv-list parasol-scroll-inset" role="grid" aria-label="List" aria-multiselectable="true" aria-activedescendant={active} tabindex="0" data-focus-park onkeydown={(e) => (triageKey(e, vm) || itemKey(e, vm)) && e.preventDefault()} oncopy={(e) => itemCopy(e, vm)} data-testid="list" {@attach markScrolls()} {@attach marquee(vm)} {@attach holdsTouch} {@attach win.scroller} {@attach keepInPlace(hold)} {@attach listFade(edgeFadeOptions(vm.edgeFade))}>
	<div {@attach win.body}></div>
	<!-- Why there's nothing, above New (so it's read first). -->
	<!-- Also when grouped: a view whose groups are all empty (and hidden) would otherwise draw nothing (as Table does). -->
	{#if !(positional ? vm.order.length : vm.result.rows.length) && !vm.empty}
		<div role="row"><div class="dv-empty" role="gridcell"><NoMatches {vm} /></div></div>
	{/if}
	{#if vm.result.groups}
		{#each vm.result.groups as g, k (g.key)}
			<!-- Each part brings a new object for every group; these hold what the heading and rows read,
			     so a group whose label, count or rows didn't change does no work. -->
			{@const key = g.key}
			{@const label = g.label}
			{@const hue = g.hue as Hue | undefined}
			{@const count = rowCount(g)}
			{@const measure = g.measure}
			{@const collapsed = g.collapsed}
			{@const groupRows = g.rows}
			{@const more = !!g.more}
			{@const many = g.rows.length > 1}
			<!-- The group itself is only layout; its heading is a row of the grid with one cell, so every
			     child of the grid is a row or a rowgroup (axe aria-required-children). -->
			<section class="dv-group" role="presentation" data-testid="list-group" data-flip-key="group:{key}">
				<div class="dv-ghead" role="row"><div role="gridcell">
					<GroupHeader {label} {hue} {count} {measure} {collapsed} roll={!nearGroups || (k >= nearGroups[0] && k <= nearGroups[1])} ontoggle={() => vm.toggleGroup(key)} data-testid="group-{key}">
						{#snippet actions()}
							{#if vm.source.addRow}
								<Button variant="ghost" size="icon-sm" class="text-muted-foreground" aria-label="New in {label}" onclick={() => (key ? vm.addRowIn(key) : vm.addRow())} data-testid="group-add" {@attach shellTooltip({ text: 'New in this group' })}><ParasolIcon name="lucide:plus" class="size-4" /></Button>
							{/if}
							{#if vm.canSortOnce && many}
								<!-- The group's ⋯ menu: Sort once its items. -->
								<DropdownMenu.Root>
									<DropdownMenu.Trigger>
										{#snippet child({ props })}
											<Button {...props} variant="ghost" size="icon-sm" class="text-muted-foreground" aria-label="More for {label}" data-testid="group-menu" {@attach shellTooltip({ text: 'More' })}><ParasolIcon name="lucide:ellipsis" class="size-4" /></Button>
										{/snippet}
									</DropdownMenu.Trigger>
									<DropdownMenu.Content align="start" class="min-w-52">
										<SortOnceItems {vm} scope={{ group: key }} label="Sort items" testid="group-sort" />
									</DropdownMenu.Content>
								</DropdownMenu.Root>
							{/if}
						{/snippet}
					</GroupHeader>
				</div></div>
				{#if !collapsed}{@render items(groupRows, key, more)}{/if}
			</section>
		{/each}
		{#if vm.canAddGroup}<div class="dv-new-group" role="row"><div role="gridcell"><NewGroup {vm} class="w-full justify-start" /></div></div>{/if}
	{:else}
		{@render items(vm.result.rows, '', !!vm.result.more)}
	{/if}
</div>
<ScrollPopout {win} {vm} rowOf={(it) => (it.kind === 'row' ? it.id : undefined)} />
<!-- Edit property and the bulk bar's buttons open their editor here, wherever the view is placed. -->
<BulkEditor {vm} />

<style>
	/* A row a paged source hasn't fetched yet: its title's and its line's bars, at the row's height. */
	.dv-pending-lines {
		display: flex;
		flex: 1;
		flex-direction: column;
		justify-content: center;
		gap: var(--parasol-space-2);
		min-height: var(--parasol-space-6);
		padding: var(--parasol-space-2);
	}
	/* The list holds the focus for its keys (data-focus-park): the selected items show where they are, and the keyboard ring goes on them (views.css). */
	.dv-list {
		/* Holds the copies of items that leave as they fade (motion/reorder). */
		position: relative;
		height: 100%;
		overflow: auto;
		/* The scrollbar's room is kept while it's away, so the pictures at the rows' end don't move
		   sideways when it comes and goes. */
		scrollbar-gutter: stable;
		padding: var(--parasol-space-3) var(--parasol-space-4) var(--parasol-space-6);
	}
	/* Where the kit draws the scrollbar, its kept gutter is part of the end's inset (as the
	   calendar's is): a row ends as far from the list's side as it starts. */
	@supports selector(::-webkit-scrollbar) {
		.dv-list {
			padding-inline-end: calc(var(--parasol-space-4) - var(--parasol-scrollbar-gutter));
		}
	}
	/* No rubber band, only while it scrolls (markScrolls): a list grown to its rows inside a page
	   that scrolls must not end the wheel there. */
	.dv-list:global([data-scrolls-y]) {
		overscroll-behavior-y: none;
	}
	.dv-list:global([data-scrolls-x]) {
		overscroll-behavior-x: none;
	}
	.dv-group {
		margin-bottom: var(--parasol-space-4);
	}
	/* A group's heading stays at the top while its items scroll under it, until the next group's
	   pushes it off; the list's top padding scrolls away above it. */
	.dv-ghead {
		position: sticky;
		top: calc(-1 * var(--parasol-space-3));
		z-index: 2;
		/* Sticky: its padded background hides rows scrolling under it. */
		padding-block: var(--parasol-space-1-5);
		margin-block-start: calc(-1 * var(--parasol-space-1-5));
		background: var(--background);
	}
	/* Items are set apart by space, not rules: a little air between
	   them, and room inside each for its fill on hover and selection. */
	.dv-items {
		display: flex;
		flex-direction: column;
		gap: var(--parasol-space-0-5);
	}
	/* The rows above the screen: each counts the space after it already. */
	.dv-gap-top {
		margin-block-end: calc(-1 * var(--parasol-space-0-5));
	}
	/* The row around a ListRow: ListPane's row (its side padding, radius and hover), at the height its lines need. */
	.dv-item {
		position: relative;
		padding: var(--parasol-space-2-5) var(--parasol-space-3);
		border-radius: var(--parasol-radius-6);
		user-select: none;
		cursor: default;
	}
	@media (hover: hover) {
		.dv-item:hover:not(.on) {
			background: var(--parasol-tint-hover);
		}
	}
	/* ListRows.inline: the properties at the row's end, one line, cut to fit; the title keeps the room it needs first. */
	.dv-inline {
		display: flex;
		min-width: 0;
		/* The trail sizes to its content, so a share of it would shrink to nothing: a set most instead. */
		max-width: 24rem;
		overflow: hidden;
		color: var(--muted-foreground);
	}
	/* A nested row's indent and toggle (SubitemToggle) and the checkbox, in columns before the row, centered on the title's first line. */
	.dv-main.nest {
		display: flex;
		align-items: flex-start;
	}
	.dv-main.nest > :global(.parasol-list-item) {
		flex: 1;
	}
	.dv-nest {
		display: flex;
		align-items: center;
		flex: none;
		min-height: calc(1em * var(--parasol-leading-body, 1.5));
	}
	/* With the date above the title (ListRows.asidePlace), the toggle and the box stay with the title. */
	.dv-main:has(:global(.parasol-list-item-meta[data-above])) > .dv-nest {
		margin-block-start: calc(var(--parasol-leading-caption) + 0.25rem);
	}
	/* Layout settings' Checkbox: the box in its own column, the title's gap after it. */
	.dv-check-slot {
		margin-inline-end: var(--parasol-space-2-5);
	}
	/* A checked row: struck through and quieter, its values faded (Things, Todoist). */
	.dv-item .dv-main.checked :global(.parasol-list-item-title) {
		color: var(--muted-foreground);
		text-decoration: line-through;
	}
	.dv-main.checked :global(.dv-line),
	.dv-main.checked :global(.dv-inline) {
		opacity: 0.6;
	}
	/* A row's title is body text, as a table's, a board's and a gallery's titles and the page's own
	   title are: the strongest rung is for headings and the selected sidebar item, and in a theme
	   whose strongest text can only reach its contrast floor near white (Gruvbox Dark, Nord Dark,
	   Aqua Dark) it would lose the theme's tint beside the rest of the text. */
	.dv-item :global(.parasol-list-item-title) {
		color: var(--foreground);
	}
	/* The line under the title: kept one line tall on every row, a row with no value too, so the
	   rows are one height. 1lh at the values' size, the height of a line of text or of pills. */
	.dv-line {
		display: flex;
		align-items: center;
		min-width: 0;
		max-width: 100%;
		min-height: 1lh;
		font-size: var(--parasol-type-label);
	}
	/* A card: the values have the row's whole width, so a pill isn't cut to half of what the two of them take. */
	.dv-item.card .dv-line {
		flex: 1;
	}
	/* Click to rename: the title sits at its own width, Open right after it, both on the first line. */
	.dv-title-line {
		--dv-list-icon-size: 1.25em;
		display: flex;
		align-items: flex-start;
		gap: var(--parasol-space-1-5);
		min-width: 0;
	}
	/* The page icon is centered on the title's first line (it's shorter than the line): it takes the
	   line's height to measure 1lh by, and its own size is RowIcon's. The line's gap spaces it. */
	.dv-title-line > :global(.dv-list-icon) {
		margin-inline-end: 0;
		line-height: inherit;
		margin-block: calc((1lh - var(--dv-list-icon-size)) / 2);
	}
	.dv-title-line > :global(.dv-title-field) {
		flex: 0 1 auto;
		min-width: 0;
	}
	.dv-title-line.editing > :global(.dv-title-field) {
		flex: 1;
	}
	/* 24px tall (WCAG 2.5.8), centred on the title's first line; shown while the pointer is on the row. */
	.dv-title-line :global(.dv-open) {
		flex: none;
		margin-block: -2px;
		opacity: 0;
		pointer-events: none;
	}
	/* Under a finger, its target (DesktopShell). */
	.dv-list :global(.dv-new) {
		min-height: var(--parasol-finger, 0px);
	}
	.dv-item:hover .dv-title-line :global(.dv-open),
	.dv-title-line :global(.dv-open:focus-visible) {
		opacity: 1;
		pointer-events: auto;
	}
	/* A drag held over the middle of a row: what's held goes into it, as its sub-items (parts/item-drag.ts INTO). */
	.dv-item:global(.parasol-drop-into) {
		background: color-mix(in oklab, var(--primary) 12%, var(--background));
		box-shadow: inset 0 0 0 2px var(--primary);
	}
	.dv-item.on {
		background: color-mix(in oklab, var(--parasol-selected-hue, var(--primary)) var(--parasol-selected-mix, 14%), var(--background));
	}
	.dv-item.opened:not(.on) {
		background: color-mix(in oklab, var(--primary) var(--parasol-opened-mix, 6%), var(--background));
	}
	/* Off screen, an item that isn't selected or open isn't styled or laid out until it scrolls near:
	   a move among 1,000 items costs the ones on screen. */
	.dv-item.still {
		content-visibility: auto;
		contain-intrinsic-size: auto calc(var(--parasol-space-12) + var(--parasol-space-2));
	}
	/* ListRows.inline: one line, as tight as Notion's list (about 34 px a row). */
	.dv-item.inline {
		padding-block: var(--parasol-space-1);
	}
	/* A set number of lines: the title is one line, cut by the letter ("Tom Beck…"), not by the word. */
	.dv-item.fixed:not(.wraps) :global(.dv-title-text) {
		display: block;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	/* A card: every row as tall as the tallest it can be, so the list's rows are one height. */
	.dv-item.card :global(.parasol-list-item-text) {
		min-height: var(--dv-card-h);
	}
	/* Unread (Layout settings' Unread): a bolder title, and a dot at its end in the mark's room. */
	.dv-item.unread :global(.parasol-list-item-title) {
		font-weight: 600;
	}
	.dv-unread {
		width: var(--parasol-space-2);
		height: var(--parasol-space-2);
		border-radius: 50%;
		background: var(--primary);
	}
	/* A parent the filters leave out, shown for a sub-item that passes: greyed, less than a hidden row so its text stays readable. */
	.dv-item.dimrow {
		opacity: var(--parasol-dim-row-opacity);
	}
	.dv-item.hiddenrow {
		opacity: 0.55;
	}
	.dv-thumb {
		display: grid;
		place-items: center;
		flex-shrink: 0;
		width: var(--parasol-space-12);
		height: var(--parasol-space-9);
		border-radius: var(--parasol-radius-4);
		background: var(--muted);
		overflow: hidden;
	}
	/* At the row's start it's square, as tall as the row's text (an avatar in a contacts list, a
	   thumbnail in a files list). */
	.dv-thumb.lead {
		--dv-thumb: var(--parasol-space-9);
		width: var(--dv-thumb);
		height: var(--dv-thumb);
	}
	.dv-thumb.lead.empty {
		background: none;
	}
	.dv-thumb.lead[data-lines='1'] {
		--dv-thumb: var(--parasol-space-6);
	}
	.dv-thumb.lead[data-lines='3'] {
		--dv-thumb: var(--parasol-space-12);
	}
	/* No picture: the Initials property's first letter on the slot's quiet fill, as a mail app draws a
	   sender with no photo (ChatMessage's initial, at the slot's size). */
	.dv-initial {
		color: var(--muted-foreground);
		font-size: calc(var(--dv-thumb) * var(--parasol-glyph-ratio-initial));
		font-weight: 600;
		line-height: 1;
	}
	/* Three lines: the properties, then the preview, each one line cut to fit. */
	.dv-lines {
		display: flex;
		flex-direction: column;
		gap: var(--parasol-space-1);
		flex: 1;
		min-width: 0;
	}
	.dv-preview {
		min-height: 1lh;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		color: var(--muted-foreground);
		font-size: var(--parasol-type-label);
	}
	.dv-thumb img {
		width: 100%;
		height: 100%;
		display: block;
	}
	.dv-empty {
		color: var(--muted-foreground);
	}
	/* Nothing yet: Add row is a row of its own, an item's height and shape, where the first item will
	   go (design rule 91): round like an item, and no rule under it, since there's no item below to
	   divide it from. */
	.dv-new-row :global(.dv-mock) {
		height: calc(var(--parasol-space-12) + var(--parasol-space-2));
		padding-inline: var(--parasol-space-2);
		border-radius: var(--parasol-radius-6);
	}
</style>
