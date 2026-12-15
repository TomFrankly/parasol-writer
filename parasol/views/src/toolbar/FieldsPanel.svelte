<!--
  Properties: two sections, Shown then Hidden, each in the view's order (Notion's). Drag a row by
  its grip to reorder it within its section; the eye hides or shows it in this view. There is one
  order: a hidden property keeps its place in it, so moving one among the hidden moves it in the
  whole list, and showing it again puts it where it was. Hide all and Show all
  sit on the section headings; a search narrows both. The primary field always shows, except on a
  gallery's or a board's cards, where hiding everything leaves a card that is only its preview.
  A table that shows as a list beside its side peek (ViewConfig.sidePeek) has two tabs on top,
  Table and List, as Notion's timeline has Timeline and Table: each keeps its own shown, hidden and
  order, and the List tab's are the list's.
-->
<script lang="ts">
	import { ParasolIcon } from '@parasolui/ui/icon'
	import { Button } from '@parasolui/ui/button'
	import { SearchField, SegmentedControl, shellTooltip } from '@parasolui/ui/desktop'
	import type { Field } from '../core/model'
	import type { IconName } from '@parasolui/ui/icon'
	import { hidesTitle, moveFieldBefore, orderedFields, peekListView, peekShows, setAllHidden, setHidden } from '../core/view'
	import type { ViewModel } from '../view-model.svelte'
	import { quiet, quietIcon } from '../parts/button-looks'
	import { dragFrom, dropIndex } from '@parasolui/ui/drag'
	import { liftGhost } from '../parts/ghost'
	import PanelPick from './PanelPick.svelte'

	let { vm, fill = false }: { vm: ViewModel; /** In the view's settings panel: the list takes the panel's height instead of its own cap. */ fill?: boolean } = $props()

	let query = $state('')
	type Tab = 'table' | 'list'
	const TABS: { value: Tab; label: string; icon: IconName; title: string }[] = [
		{ value: 'table', label: 'Table', icon: 'lucide:table-2', title: 'Properties the table shows' },
		{ value: 'list', label: 'List', icon: 'lucide:layout-list', title: 'Properties the list shows while side peek is open' },
	]
	const tabbed = $derived(peekShows(vm.view) === 'list')
	// Opened while the list shows, the panel starts on its tab.
	// svelte-ignore state_referenced_locally
	let picked = $state<Tab>(vm.layout === 'list' && vm.view.kind === 'table' ? 'list' : 'table')
	const tab = $derived<Tab>(tabbed ? picked : 'table')
	/** The view whose properties the panel shows: the table's, or the side peek list's (`peekListView`). */
	const target = $derived(tab === 'list' ? peekListView(vm.view, vm.source.fields) : vm.view)
	/** The same, to change: the list's properties are written into the view as they're first changed. */
	const changing = () => (tab === 'list' ? peekListView(vm.view, vm.source.fields, true) : vm.view)
	const list = $derived(orderedFields(target, vm.source.fields))
	const panelId = $props.id()
	const found = $derived(list.filter((x) => query.trim() === '' || x.field.name.toLowerCase().includes(query.trim().toLowerCase())))
	/** Whether the primary field can be hidden too: on cards (a gallery's, a board's). */
	const titleHides = $derived(hidesTitle(target))
	const locked = (f: { primary?: boolean }) => !!f.primary && !titleHides
	const isHidden = (x: { field: { primary?: boolean }; hidden: boolean }) => x.hidden && !locked(x.field)
	const shown = $derived(found.filter((x) => !isHidden(x)))
	const hidden = $derived(found.filter(isHidden))
	const canHide = $derived(list.some((x) => !isHidden(x) && !locked(x.field)))

	/** Click a property to edit it: its page in the view's settings, or a popover beside the row. */
	const editable = $derived(!!vm.source.can.editFields && !!vm.source.updateField)
	function edit(id: string, el: HTMLElement) {
		if (fill) vm.editPropertyInSettings(id)
		else vm.editProperty(id, el)
	}
	function addNew(c: Parameters<typeof vm.addProperty>[0]) {
		const id = vm.addProperty(c)
		if (id && fill && editable) vm.editPropertyInSettings(id)
	}

	let box = $state<HTMLElement>()
	let drag = $state<{ id: string; at: number; y: number } | null>(null)
	/** A section's rows, as drawn: `[data-field-row]` for the shown, `[data-hidden-row]` for the hidden. */
	const mark = (off: boolean) => (off ? 'data-hidden-row' : 'data-field-row')

	/** Drag a row within its section (shown or hidden); it's dropped before the row under the pointer. */
	function grab(e: PointerEvent, id: string, off = false) {
		if (e.button !== 0) return
		e.preventDefault()
		let ghost: ReturnType<typeof liftGhost> | null = null
		dragFrom(e, {
			slop: 2,
			start: () => {
				drag = { id, at: -1, y: 0 }
				const el = box?.querySelector<HTMLElement>(`[${mark(off)}="${CSS.escape(id)}"]`)
				if (el) ghost = liftGhost([el], e, { axis: 'y' })
			},
			move: (ev) => {
				ghost?.move(ev)
				const els = [...(box?.querySelectorAll<HTMLElement>(`[${mark(off)}]`) ?? [])]
				const at = dropIndex(els, ev.clientY, 'y')
				const ref = els[Math.min(at, els.length - 1)]?.getBoundingClientRect()
				const b = box?.getBoundingClientRect()
				if (!ref || !b || !box) return
				drag = { id, at, y: (at >= els.length ? ref.bottom : ref.top) - b.top + box.scrollTop }
			},
			end: (_, __, cancelled) => {
				const d = drag
				drag = null
				const rows = off ? hidden : shown
				const before = d && d.at >= 0 && !cancelled ? (rows[d.at]?.field.id ?? null) : id
				if (before === id) return ghost?.drop('start')
				ghost?.drop(() => box?.querySelector(`[${mark(off)}="${CSS.escape(id)}"]`))
				moveFieldBefore(changing(), id, before)
				// The database's own order follows, so a new view starts in the order you set here.
				if (tab === 'table') vm.source.moveField?.(id, before)
			},
		})
	}
</script>

{#snippet name(f: Field)}
	{#if editable}
		<button type="button" class="dv-name-btn" aria-label="Edit {f.name}" onclick={(e) => edit(f.id, e.currentTarget)} data-testid="field-edit-{f.id}">
			<ParasolIcon name={vm.icon(f)} class="size-3.5 shrink-0 opacity-60" />
			<span class="dv-name">{f.name}</span>
			{#if f.formula}<ParasolIcon name="lucide:braces" class="size-3 opacity-50" />{/if}
			<ParasolIcon name="lucide:chevron-right" class="dv-more size-3.5 shrink-0" />
		</button>
	{:else}
		<ParasolIcon name={vm.icon(f)} class="size-3.5 shrink-0 opacity-60" />
		<span class="dv-name">{f.name}</span>
		{#if f.formula}<ParasolIcon name="lucide:braces" class="size-3 opacity-50" />{/if}
	{/if}
{/snippet}
{#snippet eye(f: Field, hidden: boolean)}
	<Button variant="ghost" size="icon-xs" class={quietIcon} aria-label={hidden ? `Show ${f.name}` : `Hide ${f.name}`} aria-pressed={!hidden} onclick={() => setHidden(changing(), f.id, !hidden)} data-testid="eye-{f.id}" {@attach shellTooltip({ text: hidden ? 'Show' : 'Hide' })}>
		<ParasolIcon name={hidden ? 'lucide:eye-off' : 'lucide:eye'} class="size-3.5" />
	</Button>
{/snippet}

<div class="dvp-panel" class:fill data-testid="fields-panel">
	{#if tabbed}
		<div class="dv-tabs">
			<SegmentedControl kind="tabs" label="Properties for" bind:value={picked} options={TABS} fit={false} optionProps={() => ({ 'aria-controls': panelId })} />
		</div>
	{/if}
	<div class="dvp-panel-head">
		<SearchField bind:value={query} placeholder="Find a property" />
	</div>
	<div class="dv-fields" class:max-h-88={!fill} bind:this={box} id={panelId} role={tabbed ? 'tabpanel' : undefined} aria-label={tabbed ? `${tab === 'list' ? 'List' : 'Table'} properties` : undefined} data-testid="fields-list">
		{#if shown.length}
			<div class="dv-head" data-testid="fields-shown">
				<span>Shown</span>
				{#if canHide && !query.trim()}<Button variant="ghost" size="xs" class={quiet} onclick={() => setAllHidden(changing(), vm.source.fields, true)} data-testid="hide-all-fields">Hide all</Button>{/if}
			</div>
		{/if}
		{#each shown as { field: f } (f.id)}
			<div class="dv-field" class:moving={drag?.id === f.id} data-field-row={f.id}>
				<!-- svelte-ignore a11y_no_static_element_interactions -->
				<span class="dv-grip" onpointerdown={(e) => grab(e, f.id)} data-testid="field-grip-{f.id}"><ParasolIcon name="lucide:grip-vertical" class="size-3.5" /></span>
				{@render name(f)}
				{#if locked(f)}
					<span class="dv-fixed" {@attach shellTooltip({ text: 'The primary property always shows' })}><ParasolIcon name="lucide:lock" class="size-3.5" /></span>
				{:else}
					{@render eye(f, false)}
				{/if}
			</div>
		{/each}
		{#if drag && drag.at >= 0}<div class="dv-drop" style:top="{drag.y}px"></div>{/if}
		{#if hidden.length}
			<div class="dv-head" data-testid="fields-hidden">
				<span>Hidden</span>
				{#if !query.trim()}<Button variant="ghost" size="xs" class={quiet} onclick={() => setAllHidden(changing(), vm.source.fields, false)} data-testid="show-all-fields">Show all</Button>{/if}
			</div>
			{#each hidden as { field: f } (f.id)}
				<div class="dv-field off" class:moving={drag?.id === f.id} data-hidden-row={f.id}>
					<!-- svelte-ignore a11y_no_static_element_interactions -->
					<span class="dv-grip" onpointerdown={(e) => grab(e, f.id, true)} data-testid="field-grip-{f.id}"><ParasolIcon name="lucide:grip-vertical" class="size-3.5" /></span>
					{@render name(f)}
					{@render eye(f, true)}
				</div>
			{/each}
		{/if}
		{#if !found.length}<p class="dvp-panel-empty">No property matches.</p>{/if}
	</div>
	{#if vm.source.addField}<div class="dvp-panel-foot">
			<PanelPick items={vm.addChoices} key={(c) => c.key} label={(c) => c.label} icon={(c) => c.icon} search={false} onSelect={addNew} listLabel="Property types" align="end" itemTestid={(c) => `field-new-${c.slug}`}>
				{#snippet button({ props })}
					<Button {...props} variant="ghost" size="sm" class={quiet} data-testid="field-new"><ParasolIcon name="lucide:plus" class="size-3.5" />New property</Button>
				{/snippet}
			</PanelPick>
	</div>{/if}
</div>

<style>
	.dv-tabs {
		display: flex;
		padding: var(--parasol-space-2) var(--parasol-space-2) 0;
	}
	.dv-fields {
		position: relative;
		overflow: auto;
		overscroll-behavior: none;
		padding: var(--parasol-space-1);
	}
	.dv-field {
		display: flex;
		align-items: center;
		gap: var(--parasol-space-2);
		height: var(--parasol-space-8);
		padding: 0 var(--parasol-space-1-5) 0 var(--parasol-space-0-5);
		border-radius: var(--parasol-radius-6);
	}
	.dv-field:hover {
		background: var(--accent);
	}
	.dv-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		height: var(--parasol-space-7);
		padding: 0 var(--parasol-space-0-5) 0 var(--parasol-space-1-5);
		color: var(--muted-foreground);
		font-size: var(--parasol-type-caption);
	}
	.dv-head:not(:first-child) {
		margin-top: var(--parasol-space-2);
	}
	.dvp-panel.fill {
		flex: 1;
		min-height: 0;
	}
	.dvp-panel.fill .dv-fields {
		flex: 1;
		min-height: 0;
	}
	.dv-name-btn {
		display: flex;
		flex: 1;
		min-width: 0;
		align-items: center;
		gap: var(--parasol-space-2);
		height: 100%;
		border-radius: var(--parasol-radius-4);
		text-align: start;
	}
	.dv-name-btn:focus-visible {
		outline: var(--parasol-focus-ring-width) solid var(--parasol-focus-ring-color);
		outline-offset: calc(-1 * var(--parasol-focus-ring-width));
	}
	.dv-name-btn :global(.dv-more) {
		color: var(--muted-foreground);
		opacity: 0;
	}
	.dv-field:hover .dv-name-btn :global(.dv-more),
	.dv-name-btn:focus-visible :global(.dv-more) {
		opacity: 1;
	}
	.dv-field.off .dv-name {
		color: var(--muted-foreground);
	}
	.dv-field.moving {
		opacity: 0.4;
	}
	.dv-grip {
		display: grid;
		place-items: center;
		width: var(--parasol-space-5);
		height: var(--parasol-space-6);
		color: var(--muted-foreground);
		cursor: grab;
		touch-action: none;
	}
	.dv-name {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.dv-fixed {
		display: grid;
		place-items: center;
		width: var(--parasol-space-6);
		height: var(--parasol-space-6);
		border-radius: var(--parasol-radius-4);
		color: var(--muted-foreground);
	}
	.dv-drop {
		position: absolute;
		left: var(--parasol-space-1);
		right: var(--parasol-space-1);
		height: var(--parasol-space-0-5);
		margin-top: -1px;
		background: var(--primary);
		pointer-events: none;
	}
</style>
