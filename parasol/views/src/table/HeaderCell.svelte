<!--
  A column's header: its name and type, a menu of what can be done with the column, an edge to
  drag for its width (double-click for the default), and a press-and-drag to move it. A badge
  says how many typed values hide its formula; clicking it selects them.
-->
<script lang="ts">
	import * as DropdownMenu from '@parasolui/ui/dropdown-menu'
	import { ParasolIcon } from '@parasolui/ui/icon'
	import { Button } from '@parasolui/ui/button'
	import { InlineEdit } from '@parasolui/ui/inline-edit'
	import { shellTooltip } from '@parasolui/ui/desktop'
	import { watchPointerEnd } from '@parasolui/ui/pointer'
	import { isContextMenuKey } from '@parasolui/ui/context-menu'
	import { UNIT_GROUPS, isPresetUnit, unitPatch } from '../core/units'
	import { groupable } from '../core/types'
	import { addFilter, canWrap, freezeThrough, groupBy, setHidden, setWidth, setWrap, sortBy, wraps } from '../core/view'
	import type { ViewModel } from '../view-model.svelte'
	import { isChoice, type AddChoice } from '../parts/field-ui'
	import type { Column } from './layout'

	let {
		vm,
		col,
		ongrab,
		onpin,
	}: {
		vm: ViewModel
		col: Column
		ongrab: (e: PointerEvent) => void
		/** Sizes every column as it shows (grown to fill the pane), so the one dragged is the only one that moves. */
		onpin?: () => void
	} = $props()

	const f = $derived(col.field)
	const overrides = $derived(f.formula ? vm.overrides(f.id) : 0)
	const editable = $derived(!!vm.source.can.editFields)
	/** The app's own items for this property's menu (ViewHost's `fieldMenu`). */
	const items = $derived(vm.fieldMenu?.(f) ?? [])
	/** The icon beside "Type:": the field's kind's or its stored type's, never the calculated Σ. */
	const typeIcon = $derived(vm.icon({ ...f, computed: undefined }))
	let open = $state(false)
	let renaming = $state(false)
	// A property just added from "+" or Insert opens its name, ready to type (vm.naming).
	$effect(() => {
		if (vm.naming !== f.id) return
		renaming = true
		vm.naming = null
	})
	let typingUnit = $state(false)

	function rename(name: string) {
		renaming = false
		if (name && name !== f.name) vm.source.updateField?.(f.id, { name })
	}

	/** A number's unit (core/units.ts): through the source, so it's one undo step and kept like any field edit. */
	function setUnit(unit: string | undefined) {
		typingUnit = false
		const patch = unitPatch(unit)
		if (patch.unit !== f.unit || f.unitAt) vm.source.updateField?.(f.id, patch)
	}

	/** How far down the resize line runs: through the rows to the last one, or to the bottom of what's showing (as Notion and Sheets draw it). */
	let lineH = $state<number>()
	let resizing = $state(false)
	function measureLine(el: HTMLElement) {
		const scroller = el.closest<HTMLElement>('.dv-scroll')
		const body = scroller?.querySelector('.dv-body')
		if (!scroller || !body) return
		const top = el.getBoundingClientRect().top
		const shown = scroller.getBoundingClientRect().top + scroller.clientHeight
		lineH = Math.max(0, Math.min(shown, body.getBoundingClientRect().bottom) - top)
	}

	function resize(e: PointerEvent) {
		e.preventDefault()
		e.stopPropagation()
		const start = e.clientX
		const w = col.width
		onpin?.()
		const el = e.currentTarget as HTMLElement
		el.setPointerCapture(e.pointerId)
		resizing = true
		measureLine(el)
		const move = (ev: PointerEvent) => {
			setWidth(vm.view, f.id, w + ev.clientX - start)
			// Rows that a wrapped column grows or shrinks move where the line ends.
			measureLine(el)
		}
		el.addEventListener('pointermove', move)
		// The window ends it, so a release the handle never hears (let go outside the window, or
		// capture lost) can't leave the column following the pointer.
		watchPointerEnd(window, () => {
			el.removeEventListener('pointermove', move)
			resizing = false
		})
	}

	function insert(side: 'left' | 'right', c: AddChoice) {
		const at = vm.source.fields.findIndex((x) => x.id === f.id) + (side === 'right' ? 1 : 0)
		const id = vm.addProperty(c, at)
		if (!id) return
		vm.naming = id
		// Place it beside this column in the view too.
		queueMicrotask(() => {
			const list = vm.view.fields
			const from = list.findIndex((p) => p.id === id)
			const here = list.findIndex((p) => p.id === f.id)
			if (from < 0 || here < 0) return
			const [p] = list.splice(from, 1)
			list.splice(list.findIndex((x) => x.id === f.id) + (side === 'right' ? 1 : 0), 0, p)
		})
	}
</script>

<div class="dv-head" data-testid="header-{f.id}">
	{#if renaming}
		<InlineEdit editing value={f.name} label="Name of {f.name}" placeholder="Name" fieldClass="mx-1 my-0 h-6 w-auto flex-1 px-1.5 py-0 text-label" oncommit={rename} oncancel={() => (renaming = false)} />
	{:else if typingUnit}
		<InlineEdit editing value={f.unit ?? ''} label="Unit of {f.name}" placeholder="Unit" fieldClass="mx-1 my-0 h-6 w-auto flex-1 px-1.5 py-0 text-label" oncommit={setUnit} oncancel={() => (typingUnit = false)} data-testid="unit-input-{f.id}" />
	{:else}
		<DropdownMenu.Root bind:open>
			<DropdownMenu.Trigger>
				{#snippet child({ props })}
					<!-- bg-transparent: the whole cell lights up (.dv-head:hover below), so the menu button has no tint of its own. -->
					<Button
						{...props}
						variant="ghost"
						size="sm"
						class="h-full min-w-0 flex-1 shrink cursor-default justify-start gap-1.5 rounded-none px-2 text-muted-foreground bg-transparent"
						data-testid="header-menu-{f.id}"
						onpointerdown={(e) => {
							if (e.button !== 0) return
							e.preventDefault()
							ongrab(e)
						}}
						onclick={() => (open = !open)}
						oncontextmenu={(e) => {
							// A right-click opens the property's menu, as a click does (Sheets, Notion).
							e.preventDefault()
							open = true
						}}
						onkeydown={(e) => {
							if (!isContextMenuKey(e)) return
							e.preventDefault()
							open = true
						}}
					>
						<ParasolIcon name={vm.icon(f)} class="size-3.5 shrink-0 opacity-60" />
						<span class="dv-head-name" {@attach f.description ? shellTooltip({ text: f.description }) : undefined}>{f.name}</span>
						{#if f.formula}<ParasolIcon name="lucide:braces" class="size-3 shrink-0 opacity-50" />{/if}
					</Button>
				{/snippet}
			</DropdownMenu.Trigger>
			<DropdownMenu.Content align="start" class="min-w-60">
				{#if !vm.paged || vm.canSortBy(f)}
				<DropdownMenu.Item onSelect={() => sortBy(vm.view, f.id, 'asc')}><ParasolIcon name="lucide:arrow-up-narrow-wide" />Sort ascending</DropdownMenu.Item>
				<DropdownMenu.Item onSelect={() => sortBy(vm.view, f.id, 'desc')}><ParasolIcon name="lucide:arrow-down-wide-narrow" />Sort descending</DropdownMenu.Item>
				{/if}
				{#if !vm.paged || vm.canFilterBy(f)}
				<DropdownMenu.Item
					onSelect={() => {
						addFilter(vm.view, f, undefined, vm.kinds)
						vm.panel = 'filter'
					}}><ParasolIcon name="lucide:list-filter" />Filter</DropdownMenu.Item
				>
				{/if}
				{#if vm.canGroup && vm.typeOf(f).groups !== undefined && groupable(f)}
					<DropdownMenu.Item onSelect={() => groupBy(vm.view, vm.view.group?.field === f.id ? null : f)}><ParasolIcon name="lucide:group" />{vm.view.group?.field === f.id ? 'Ungroup' : 'Group by this'}</DropdownMenu.Item>
				{/if}
				<DropdownMenu.Separator />
				<DropdownMenu.Item onSelect={() => freezeThrough(vm.view, vm.source.fields, f.id)} data-testid="freeze-{f.id}"><ParasolIcon name="lucide:snowflake" />{col.lastFrozen ? 'Unfreeze columns' : 'Freeze up to here'}</DropdownMenu.Item>
				{#if canWrap(f)}
					<DropdownMenu.CheckboxItem checked={wraps(vm.view, f)} onCheckedChange={(v) => setWrap(vm.view, f.id, v)}>Wrap text</DropdownMenu.CheckboxItem>
				{/if}
				{#if !f.primary}
					<DropdownMenu.Item onSelect={() => setHidden(vm.view, f.id, true)} data-testid="hide-{f.id}"><ParasolIcon name="lucide:eye-off" />Hide in this view</DropdownMenu.Item>
				{/if}
				<!-- A formula property (read-only, with a `formula`) offers its editor even while its formula is still empty. -->
				{#if (!f.readOnly || (f.formula !== undefined && vm.formulaEditor)) && vm.source.setFormula}
					<DropdownMenu.Separator />
					<DropdownMenu.Item onSelect={() => (vm.formulaFor = f.id)} data-testid="formula-{f.id}"><ParasolIcon name="lucide:braces" />{f.formula || f.readOnly ? `${vm.formulaLabel(f)}…` : 'Fill from a formula…'}</DropdownMenu.Item>
					{#if overrides}
						<DropdownMenu.Item onSelect={() => vm.selectOverrides(f.id)} data-testid="select-overrides-{f.id}"><ParasolIcon name="lucide:square-dashed" />Select typed-over values ({overrides})</DropdownMenu.Item>
						<DropdownMenu.Item onSelect={() => vm.clear(vm.source.rows.map((row) => ({ row, field: f.id })))}><ParasolIcon name="lucide:eraser" />Back to the formula everywhere</DropdownMenu.Item>
					{/if}
				{/if}
				{#if items.length}
					<!-- The app's own items for this property (ViewHost's `fieldMenu`). -->
					<DropdownMenu.Separator />
					{#each items as item (item.id)}
						<DropdownMenu.Item onSelect={item.run} disabled={item.disabled} data-testid="header-item-{item.id}">{#if item.icon}<ParasolIcon name={item.icon} />{/if}{item.label}</DropdownMenu.Item>
					{/each}
				{/if}
				{#if editable}
					<DropdownMenu.Separator />
					<!-- After the menu has closed and handed focus back, so the popover keeps it. -->
					<DropdownMenu.Item onSelect={() => setTimeout(() => vm.editProperty(f.id))} data-testid="edit-property-{f.id}"><ParasolIcon name="lucide:settings-2" />Edit {vm.words.property}</DropdownMenu.Item>
					<DropdownMenu.Item onSelect={() => (renaming = true)}><ParasolIcon name="lucide:pencil" />Rename</DropdownMenu.Item>
					{#if !f.readOnly && !f.primary}
						<DropdownMenu.Sub>
							<DropdownMenu.SubTrigger data-testid="type-menu-{f.id}"><ParasolIcon name={typeIcon} />Type: {vm.typeOf(f).label}</DropdownMenu.SubTrigger>
							<DropdownMenu.SubContent class="min-w-44">
								<!-- The same list as the add menus, less the auto properties: Parasol UI's types, then the app's addable kinds. -->
								{#each vm.addChoices.filter((c) => !c.init?.auto) as c (c.key)}
									<DropdownMenu.Item onSelect={() => vm.setType(f.id, c)} data-testid="type-{c.slug}"><ParasolIcon name={c.icon} />{c.label}{#if isChoice(c, f, vm.kinds)}<span class="ms-auto">✓</span>{/if}</DropdownMenu.Item>
								{/each}
							</DropdownMenu.SubContent>
						</DropdownMenu.Sub>
					{/if}
					{#if f.type === 'number'}
						<DropdownMenu.Sub>
							<DropdownMenu.SubTrigger data-testid="unit-menu-{f.id}"><ParasolIcon name="lucide:ruler" />Unit: {f.unit ?? 'None'}</DropdownMenu.SubTrigger>
							<DropdownMenu.SubContent class="min-w-44">
								<DropdownMenu.Item onSelect={() => setUnit(undefined)} data-testid="unit-none">None{#if !f.unit}<span class="ms-auto">✓</span>{/if}</DropdownMenu.Item>
								{#each UNIT_GROUPS as g (g.label)}
									<DropdownMenu.Separator />
									<DropdownMenu.Label>{g.label}</DropdownMenu.Label>
									{#each g.units as u (u)}
										<DropdownMenu.Item onSelect={() => setUnit(u)} data-testid="unit-{u}">{u}{#if f.unit === u}<span class="ms-auto">✓</span>{/if}</DropdownMenu.Item>
									{/each}
								{/each}
								<DropdownMenu.Separator />
								<DropdownMenu.Item onSelect={() => (typingUnit = true)} data-testid="unit-custom">Custom…{#if f.unit && !isPresetUnit(f.unit)}<DropdownMenu.ItemText text={f.unit} class="ms-auto text-muted-foreground" />{/if}</DropdownMenu.Item>
							</DropdownMenu.SubContent>
						</DropdownMenu.Sub>
					{/if}
					<DropdownMenu.Sub>
						<DropdownMenu.SubTrigger><ParasolIcon name="lucide:plus" />Insert</DropdownMenu.SubTrigger>
						<DropdownMenu.SubContent class="min-w-48">
							{#each ['left', 'right'] as const as side (side)}
								<DropdownMenu.Label>{side === 'left' ? 'To the left' : 'To the right'}</DropdownMenu.Label>
								{#each vm.addChoices as c (c.key)}
									<DropdownMenu.Item onSelect={() => insert(side, c)} data-testid="insert-{side}-{c.slug}"><ParasolIcon name={c.icon} />{c.label}</DropdownMenu.Item>
								{/each}
							{/each}
						</DropdownMenu.SubContent>
					</DropdownMenu.Sub>
					{#if !f.primary}
						<DropdownMenu.Item variant="destructive" onSelect={() => vm.deleteProperty(f.id)} data-testid="delete-property-{f.id}"><ParasolIcon name="lucide:trash-2" />Delete {vm.words.property}</DropdownMenu.Item>
					{/if}
				{/if}
			</DropdownMenu.Content>
		</DropdownMenu.Root>
	{/if}
	{#if overrides}
		<!-- button-ok: a count badge in the amber of the typed-over marker; the kit Button has no tag-sized amber tone. -->
		<button type="button" class="dv-over font-semibold" onclick={() => vm.selectOverrides(f.id)} data-testid="overrides-{f.id}" {@attach shellTooltip({ text: `${overrides} typed over the formula. Click to select them.` })}>{overrides}</button>
	{/if}
	<!-- svelte-ignore a11y_no_static_element_interactions -->
	<div class="dv-resize" class:resizing style:--dv-line-h={lineH === undefined ? undefined : `${lineH}px`} onpointerenter={(e) => measureLine(e.currentTarget)} onpointerdown={resize} ondblclick={() => setWidth(vm.view, f.id, undefined)} data-testid="resize-{f.id}"></div>
</div>

<style>
	.dv-head {
		position: relative;
		display: flex;
		align-items: center;
		height: 100%;
		min-width: 0;
		gap: var(--parasol-space-1);
		padding-inline-end: var(--parasol-space-1-5);
	}
	/* The whole header cell lights up, not just its button. */
	.dv-head:has(:global([data-state='open'])) {
		background: var(--parasol-tint-hover);
	}
	@media (hover: hover) {
		.dv-head:hover {
			background: var(--parasol-tint-hover);
		}
	}
	/* A bare row gutter (nothing in it: a read-only table's margin) is the first column's own edge,
	   so the first header lights up across it too, and its fill reaches the table's left edge. */
	:global(.dv-all.bare:has(+ .dv-hcell .dv-head [data-state='open'])) {
		background: linear-gradient(var(--parasol-tint-hover) 0 0), var(--background);
	}
	@media (hover: hover) {
		:global(.dv-all.bare:has(+ .dv-hcell .dv-head:hover)) {
			background: linear-gradient(var(--parasol-tint-hover) 0 0), var(--background);
		}
	}
	.dv-head-name {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.dv-over {
		flex-shrink: 0;
		min-width: calc(var(--parasol-space-4) + var(--parasol-space-0-5));
		height: calc(var(--parasol-space-4) + var(--parasol-space-0-5));
		padding: 0 var(--parasol-space-1);
		border-radius: var(--parasol-radius-full);
		background: var(--parasol-hue-amber-tint);
		color: var(--parasol-hue-amber-text);
		font-size: var(--parasol-type-caption);
		font-variant-numeric: tabular-nums;
	}
	/* The edge to drag: a two-pixel line in the middle of its width shows on hover and while
	   dragging, down the whole column (measureLine), not just the header. */
	.dv-resize {
		position: absolute;
		top: 0;
		bottom: 0;
		right: -4px;
		width: var(--parasol-space-2);
		cursor: col-resize;
		z-index: 2;
	}
	.dv-resize::after {
		content: '';
		position: absolute;
		top: 0;
		left: calc(50% - 1px);
		width: var(--parasol-space-0-5);
		height: var(--dv-line-h, 100%);
		background: var(--primary);
		pointer-events: none;
		opacity: 0;
	}
	/* focus-ok: the edge is a pointer handle with no focus; a column's width has no key of its own here (its menu and the Properties panel stay reachable). */
	.dv-resize:hover::after,
	.dv-resize.resizing::after {
		opacity: 1;
	}
</style>
