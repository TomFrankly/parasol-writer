<!--
  A page's properties while its layout is edited in place (Customize layout, page/layout.ts): the
  property groups under the title, the sections (one property on its own), Add group, a drop zone
  to make a section, and the Properties list with its placement switch (Top of page | Right pane)
  and its hidden properties behind one "N hidden properties" toggle at its end.

  Values show but don't edit here, so a click on a property means one thing: its menu (Move to a
  group, New group, Show as section, Properties list; Move left / right in a group; Hide or Show).
  Every property drags (PropertyDrag: into a group between its properties, onto Add group, onto
  the section zone, back to the list, onto the hidden properties); each has its eye to hide or show
  it. A group drags by its handle, and its … menu has Rename, Move up, Move down and Delete group.
  A group too wide for the page scrolls sideways with no scroll bar, fading at the cut edge.

  `part` splits it for a host that shows the Properties list elsewhere (the right pane): `top` is
  everything above the list (and the placement switch), `list` the list alone, `all` both.
-->
<script lang="ts">
	import { tick } from 'svelte'
	import { ParasolIcon } from '@parasolui/ui/icon'
	import { Button } from '@parasolui/ui/button'
	import * as DropdownMenu from '@parasolui/ui/dropdown-menu'
	import { SegmentedControl, shellTooltip } from '@parasolui/ui/desktop'
	import { stripFadeMask, scrollEdges, wheelSideways } from '@parasolui/ui/tab-strip'
	import type { Field } from '../core/model'
	import type { ViewModel } from '../view-model.svelte'
	import CellValue from '../parts/CellValue.svelte'
	import { quietIcon } from '../parts/button-looks'
	import { addGroup, dropProperty, hiddenFields, hideField, listedFields, moveField, moveGroup, placeOf, propertiesAt, removeGroup, renameGroup, setPropertiesAt, MAX_GROUPS, type PageLayout, type PropertiesAt, type PropertyGroup } from './layout'
	import type { PropertyDrag } from './layout-drag.svelte'

	let {
		vm,
		id,
		layout,
		onchange,
		fields,
		drag,
		part = 'all',
	}: {
		/** The database's view model (its values and property icons). */
		vm: ViewModel
		/** The page's row, whose values show. */
		id: string
		/** The draft. */
		layout: PageLayout
		/** Gets the new draft after each change. */
		onchange: (layout: PageLayout) => void
		/** The properties a page can place: all but its title, cover, icon and text. */
		fields: Field[]
		/** The drag shared with the other part (the list may be in the right pane). */
		drag: PropertyDrag
		/** Which part to draw: `top` (the groups, sections and the placement switch), `list` (the Properties list alone) or `all`. Default: 'all'. */
		part?: 'all' | 'top' | 'list'
	} = $props()

	const byId = $derived(new Map(fields.map((f) => [f.id, f])))
	const groups = $derived(layout.groups ?? [])
	const rows = $derived(groups.filter((g) => g.kind === 'row'))
	/** The property menu's radio value for "in a section of its own" (never a group's id). */
	const SECTION = ':section'
	const listed = $derived(listedFields(layout, fields))
	const hidden = $derived(hiddenFields(layout, fields))
	const at = $derived(propertiesAt(layout))
	const PLACES: { value: PropertiesAt; label: string; title: string }[] = [
		{ value: 'page', label: 'Top of page', title: 'The Properties list folds open at the top of each page' },
		{ value: 'panel', label: 'Right pane', title: 'The Properties list is a tab of the right pane' },
	]
	const groupName = (g: PropertyGroup) => g.name || (g.kind === 'module' ? (byId.get(g.fields[0])?.name ?? 'Section') : `Group ${rows.indexOf(g) + 1}`)

	let listOpen = $state(true)
	let hiddenOpen = $state(false)
	/** The property (or group, `group:<id>`) whose menu is open. */
	let menuFor = $state<string | null>(null)

	const change = (l: PageLayout) => onchange(l)
	async function newGroup() {
		const r = addGroup(layout)
		onchange(r.layout)
		await tick()
		document.querySelector<HTMLInputElement>(`[data-layout-group="${CSS.escape(r.id)}"] input`)?.focus()
	}
	function rename(g: PropertyGroup) {
		document.querySelector<HTMLInputElement>(`[data-layout-group="${CSS.escape(g.id)}"] input`)?.focus()
	}
	/** Left or right within its group. */
	function nudge(f: string, g: PropertyGroup, by: -1 | 1) {
		const i = g.fields.indexOf(f)
		onchange(moveField(layout, f, g.id, i + by))
	}
	const valueOf = (f: Field) => vm.cell(id, f.id)

	// A group's row: no scroll bar, a fade at a side with more.
	function fade(el: HTMLElement) {
		const set = () => {
			const m = stripFadeMask(scrollEdges(el))
			el.style.maskImage = m ?? ''
			el.style.setProperty('-webkit-mask-image', m ?? '')
		}
		const ro = new ResizeObserver(set)
		ro.observe(el)
		if (el.firstElementChild) ro.observe(el.firstElementChild)
		const wheel = (e: WheelEvent) => wheelSideways(e, el)
		el.addEventListener('scroll', set, { passive: true })
		el.addEventListener('wheel', wheel)
		set()
		return () => {
			ro.disconnect()
			el.removeEventListener('scroll', set)
			el.removeEventListener('wheel', wheel)
		}
	}
</script>

{#snippet propMenu(f: Field)}
	{@const place = placeOf(layout, f.id)}
	{@const g = groups.find((x) => x.id === place)}
	<DropdownMenu.Label><DropdownMenu.ItemText text={f.name} after=" · Move to" /></DropdownMenu.Label>
	<!-- Where the property is: one place from the list, the kit's radio rows (a pick closes the menu). -->
	<DropdownMenu.RadioGroup value={g?.kind === 'module' ? SECTION : place}>
		{#each rows as r (r.id)}
			<DropdownMenu.RadioItem value={r.id} indicator="none" disabled={place === r.id} onSelect={() => change(dropProperty(layout, f.id, { to: 'group', group: r.id }))} data-testid="layout-prop-to-{r.id}">
				{#snippet children({ checked })}<ParasolIcon name="lucide:columns-3" /><DropdownMenu.ItemText text={groupName(r)} class="flex-1" />{#if checked}<ParasolIcon name="lucide:check" />{/if}{/snippet}
			</DropdownMenu.RadioItem>
		{/each}
		<DropdownMenu.RadioItem value={SECTION} indicator="none" disabled={g?.kind === 'module' || groups.length >= MAX_GROUPS} onSelect={() => change(dropProperty(layout, f.id, { to: 'section' }))} data-testid="layout-prop-split">
			{#snippet children({ checked })}<ParasolIcon name="lucide:square" /><span class="flex-1">{checked ? 'Section' : 'Show as section'}</span>{#if checked}<ParasolIcon name="lucide:check" />{/if}{/snippet}
		</DropdownMenu.RadioItem>
		<DropdownMenu.RadioItem value="list" indicator="none" disabled={place === 'list'} onSelect={() => change(dropProperty(layout, f.id, { to: 'list' }))} data-testid="layout-prop-ungroup">
			{#snippet children({ checked })}<ParasolIcon name="lucide:list" /><span class="flex-1">Properties list</span>{#if checked}<ParasolIcon name="lucide:check" />{/if}{/snippet}
		</DropdownMenu.RadioItem>
	</DropdownMenu.RadioGroup>
	<DropdownMenu.Item disabled={groups.length >= MAX_GROUPS} onSelect={() => change(dropProperty(layout, f.id, { to: 'new-group' }))} data-testid="layout-prop-new-group"><ParasolIcon name="lucide:plus" />New group</DropdownMenu.Item>
	{#if g?.kind === 'row' && g.fields.length > 1}
		{@const i = g.fields.indexOf(f.id)}
		<DropdownMenu.Separator />
		<DropdownMenu.Item disabled={i <= 0} onSelect={() => nudge(f.id, g, -1)} data-testid="layout-prop-left"><ParasolIcon name="lucide:arrow-left" />Move left</DropdownMenu.Item>
		<DropdownMenu.Item disabled={i >= g.fields.length - 1} onSelect={() => nudge(f.id, g, 1)} data-testid="layout-prop-right"><ParasolIcon name="lucide:arrow-right" />Move right</DropdownMenu.Item>
	{/if}
	<DropdownMenu.Separator />
	{#if place === 'hidden'}
		<DropdownMenu.Item onSelect={() => change(hideField(layout, f.id, false))} data-testid="layout-prop-show"><ParasolIcon name="lucide:eye" />Show</DropdownMenu.Item>
	{:else}
		<DropdownMenu.Item onSelect={() => change(hideField(layout, f.id))} data-testid="layout-prop-hide"><ParasolIcon name="lucide:eye-off" />Hide</DropdownMenu.Item>
	{/if}
{/snippet}

<!-- A property: a button that drags, and opens its menu when clicked. `form` is how it's laid out. -->
{#snippet prop(f: Field, form: 'list' | 'cell' | 'section' | 'hidden')}
	{@const v = valueOf(f)}
	<DropdownMenu.Root open={menuFor === f.id} onOpenChange={(o) => (menuFor = o ? f.id : menuFor === f.id ? null : menuFor)}>
		<DropdownMenu.Trigger>
			{#snippet child({ props })}
				<button
					{...props}
					type="button"
					class="dv-lprop"
					data-form={form}
					data-layout-item={f.id}
					data-dragging={drag.held === f.id || undefined}
					data-testid="layout-prop-{f.id}"
					aria-label="{f.name} property"
					onpointerdown={(e) => drag.press(e, f.id)}
					onclick={() => (menuFor = menuFor === f.id ? null : f.id)}
				>
					<span class="dv-lprop-label">
						<ParasolIcon name="lucide:grip-vertical" class="dv-lprop-grip size-3.5 shrink-0" />
						<ParasolIcon name={vm.icon(f)} class="size-3.5 shrink-0 opacity-60" />
						<span class="dv-lprop-name" {@attach shellTooltip({ text: f.name, truncated: true })}>{f.name}</span>
					</span>
					{#if form !== 'hidden'}
						<span class="dv-lprop-value">{#if v.value == null || v.value === '' || (Array.isArray(v.value) && !v.value.length)}<span class="dv-lprop-empty">Empty</span>{:else}<CellValue field={f} value={v.value} error={v.error} kinds={vm.kinds} row={id} wrap={form === 'section'} />{/if}</span>
					{/if}
				</button>
			{/snippet}
		</DropdownMenu.Trigger>
		<DropdownMenu.Content align="start" class="min-w-60">{@render propMenu(f)}</DropdownMenu.Content>
	</DropdownMenu.Root>
{/snippet}

{#snippet eye(f: Field, isHidden: boolean)}
	<Button variant="ghost" size="icon-xs" class={quietIcon} aria-label={isHidden ? `Show ${f.name}` : `Hide ${f.name}`} aria-pressed={!isHidden} onclick={() => change(hideField(layout, f.id, !isHidden))} data-testid="layout-eye-{f.id}" {@attach shellTooltip({ text: isHidden ? 'Show on pages' : 'Hide on pages' })}>
		<ParasolIcon name={isHidden ? 'lucide:eye-off' : 'lucide:eye'} class="size-3.5" />
	</Button>
{/snippet}

{#snippet place()}
	<SegmentedControl label="Properties list" value={at} options={PLACES} fit={false} onchange={(v) => change(setPropertiesAt(layout, v))} />
{/snippet}

<div class="dv-lprops" data-part={part} data-testid={part === 'list' ? 'layout-properties-list' : 'layout-properties'}>
	{#if part !== 'list'}
		{#each groups as g, gi (g.id)}
			{#if g.kind === 'row'}
				<section class="dv-lgroup" data-layout-group={g.id} data-layout-drop="group:{g.id}" data-over={drag.over === `group:${g.id}` || undefined} data-testid="layout-group-{g.id}" aria-label={groupName(g)}>
					<div class="dv-lgroup-head">
						<button type="button" class="dv-lgrip" aria-label="Move {groupName(g)}" onpointerdown={(e) => drag.pressGroup(e, g.id)} data-testid="layout-group-grip-{g.id}" {@attach shellTooltip({ text: 'Drag to move' })}><ParasolIcon name="lucide:grip-vertical" class="size-3.5" /></button>
						<input class="dv-lgroup-name" value={g.name ?? ''} placeholder="Group name" aria-label="Group name" data-testid="layout-group-name-{g.id}" onchange={(e) => change(renameGroup(layout, g.id, e.currentTarget.value))} onkeydown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />
						<DropdownMenu.Root>
							<DropdownMenu.Trigger>
								{#snippet child({ props })}
									<Button {...props} variant="ghost" size="icon-xs" class={quietIcon} aria-label="{groupName(g)} options" data-testid="layout-group-menu-{g.id}" {@attach shellTooltip({ text: 'Group options' })}><ParasolIcon name="lucide:ellipsis" /></Button>
								{/snippet}
							</DropdownMenu.Trigger>
							<DropdownMenu.Content align="end" class="min-w-60">
								<DropdownMenu.Item onSelect={() => setTimeout(() => rename(g))}><ParasolIcon name="lucide:pencil" />Rename</DropdownMenu.Item>
								<DropdownMenu.Item disabled={gi === 0} onSelect={() => change(moveGroup(layout, g.id, gi - 1))} data-testid="layout-group-up"><ParasolIcon name="lucide:arrow-up" />Move up</DropdownMenu.Item>
								<DropdownMenu.Item disabled={gi === groups.length - 1} onSelect={() => change(moveGroup(layout, g.id, gi + 1))} data-testid="layout-group-down"><ParasolIcon name="lucide:arrow-down" />Move down</DropdownMenu.Item>
								<DropdownMenu.Separator />
								<DropdownMenu.Item variant="destructive" onSelect={() => change(removeGroup(layout, g.id))} data-testid="layout-group-delete"><ParasolIcon name="lucide:trash-2" />Delete group</DropdownMenu.Item>
								<p class="dv-lnote">Its properties go back to the Properties list.</p>
							</DropdownMenu.Content>
						</DropdownMenu.Root>
					</div>
					<div class="dv-lgroup-scroll" {@attach fade}>
						<div class="dv-lgroup-track">
							{#each g.fields as fid (fid)}
								{@const f = byId.get(fid)}
								{#if f}{@render prop(f, 'cell')}{/if}
							{:else}
								<span class="dv-lhint">Drag properties here</span>
							{/each}
						</div>
					</div>
				</section>
			{:else}
				{@const f = byId.get(g.fields[0])}
				{#if f}
					<section class="dv-lsection" data-layout-group={g.id} data-layout-drop="group:{g.id}" data-layout-kind="module" data-over={drag.over === `group:${g.id}` || undefined} data-testid="layout-group-{g.id}" aria-label="{f.name} section">
						{@render prop(f, 'section')}
					</section>
				{/if}
			{/if}
		{/each}
		<div class="dv-ladd">
			<Button variant="ghost" size="sm" class="dv-ladd-btn gap-1.5 px-2 font-normal text-muted-foreground" disabled={groups.length >= MAX_GROUPS} data-layout-drop="new-group" data-over={drag.over === 'new-group' || undefined} data-testid="layout-add-group" onclick={() => void newGroup()} {@attach shellTooltip({ text: 'A row of properties under the title. Drop a property here to start one with it.' })}><ParasolIcon name="lucide:plus" />Add group</Button>
		</div>
		<div class="dv-lzone" data-layout-drop="section" data-over={drag.over === 'section' || undefined} data-testid="layout-section-zone">
			<ParasolIcon name="lucide:rows-2" class="size-3.5 shrink-0" />Drag a property here to show it as a section
		</div>
		{#if at === 'panel'}
			<div class="dv-llist-head" data-testid="layout-list-away">
				<span class="dv-llist-title">Properties<span class="dv-lcount">in the right pane</span></span>
				{@render place()}
			</div>
		{/if}
	{/if}

	{#if part === 'list' || (part === 'all' && at === 'page')}
		<section class="dv-llist" data-layout-drop="list" data-over={drag.over === 'list' || undefined} data-testid="layout-listed" aria-label="Properties list">
			<div class="dv-llist-head">
				<button type="button" class="dv-lfold" aria-expanded={listOpen} onclick={() => (listOpen = !listOpen)} data-testid="layout-list-toggle">
					<ParasolIcon name="lucide:chevron-down" class="dv-lchev size-3.5" />Properties<span class="dv-lcount">{listed.length}</span>
				</button>
				{@render place()}
			</div>
			{#if listOpen}
				<ul class="dv-llist-rows">
					{#each listed as f (f.id)}
						<li class="dv-lrow">{@render prop(f, 'list')}{@render eye(f, false)}</li>
					{:else}
						<li class="dv-lhint">Every property is in a group, a section or hidden.</li>
					{/each}
				</ul>
			{/if}
			<div class="dv-lhidden" data-layout-drop="hidden" data-over={drag.over === 'hidden' || undefined} data-testid="layout-hidden">
				<button type="button" class="dv-lfold" aria-expanded={hiddenOpen} onclick={() => (hiddenOpen = !hiddenOpen)} data-testid="layout-hidden-toggle">
					<ParasolIcon name="lucide:chevron-down" class="dv-lchev size-3.5" />{hidden.length ? `${hidden.length} hidden ${hidden.length === 1 ? 'property' : 'properties'}` : 'Hidden properties'}
				</button>
				{#if hiddenOpen || drag.held}
					<ul class="dv-llist-rows">
						{#each hidden as f (f.id)}
							<li class="dv-lrow" data-hidden>{@render prop(f, 'hidden')}{@render eye(f, true)}</li>
						{:else}
							<li class="dv-lhint">Drag a property here to hide it.</li>
						{/each}
					</ul>
				{/if}
			</div>
		</section>
	{/if}
</div>

<style>
	.dv-lprops {
		display: flex;
		flex-direction: column;
		gap: var(--parasol-space-3);
		min-width: 0;
	}
	[data-over] {
		background: var(--parasol-tint-hover);
	}
	/* A property: drags, and its menu opens on a click. */
	.dv-lprop {
		display: flex;
		align-items: flex-start;
		gap: var(--parasol-space-2);
		min-width: 0;
		padding: var(--parasol-space-1) var(--parasol-space-1-5);
		border-radius: var(--parasol-radius-6);
		text-align: start;
		cursor: grab;
		touch-action: none;
	}
	.dv-lprop[aria-expanded='true'] {
		background: var(--parasol-tint-hover);
	}
	@media (hover: hover) {
		.dv-lprop:hover {
			background: var(--parasol-tint-hover);
		}
	}
	.dv-lprop:focus-visible {
		outline: var(--parasol-focus-ring-width) solid var(--parasol-focus-ring-color);
		outline-offset: -2px;
	}
	.dv-lprop[data-dragging] {
		opacity: 0.5;
	}
	.dv-lprop-label {
		display: flex;
		align-items: center;
		gap: var(--parasol-space-1-5);
		min-width: 0;
		min-height: var(--parasol-space-6);
		color: var(--muted-foreground);
	}
	.dv-lprop :global(.dv-lprop-grip) {
		opacity: 0.5;
	}
	.dv-lprop-name {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	/* A preview of the value, one line (a section's a few): arranging, not reading. */
	.dv-lprop-value {
		display: flex;
		align-items: center;
		min-width: 0;
		min-height: var(--parasol-space-6);
		max-height: calc(4 * var(--parasol-space-6));
		overflow: hidden;
		pointer-events: none;
	}
	/* A placeholder, a step quieter than the labels (DetailFields' Empty). */
	.dv-lprop-empty {
		color: var(--subtle-foreground);
	}
	/* In the list: label beside value, the page's column split. */
	.dv-lprop[data-form='list'] {
		display: grid;
		flex: 1;
		grid-template-columns: 10rem minmax(0, 1fr);
	}
	.dv-lprop[data-form='hidden'] {
		flex: 1;
	}
	/* In a group: label over value. */
	.dv-lprop[data-form='cell'] {
		flex-direction: column;
		gap: 0;
		max-width: 14rem;
	}
	.dv-lprop[data-form='cell'] .dv-lprop-value {
		white-space: nowrap;
	}
	/* Under its name, past the handle and icon. */
	.dv-lprop[data-form='cell'] .dv-lprop-value,
	.dv-lprop[data-form='section'] .dv-lprop-value {
		padding-inline-start: calc(1.75rem + 2 * var(--parasol-space-1-5));
	}
	/* A section: its name over its value, the page's width. */
	.dv-lprop[data-form='section'] {
		flex-direction: column;
		gap: 0;
		width: 100%;
	}
	.dv-lgroup {
		display: flex;
		flex-direction: column;
		gap: var(--parasol-space-1);
		padding: var(--parasol-space-1-5);
		border: 1px solid var(--border);
		border-radius: var(--parasol-radius-8, 0.5rem);
	}
	.dv-lgroup-head {
		display: flex;
		align-items: center;
		gap: var(--parasol-space-1);
	}
	.dv-lgrip {
		display: inline-grid;
		place-items: center;
		width: var(--parasol-space-5);
		height: var(--parasol-space-6);
		border-radius: var(--parasol-radius-4, 0.25rem);
		color: var(--muted-foreground);
		cursor: grab;
		touch-action: none;
	}
	@media (hover: hover) {
		.dv-lgrip:hover {
			background: var(--parasol-tint-hover);
		}
	}
	.dv-lgrip:focus-visible {
		outline: var(--parasol-focus-ring-width) solid var(--parasol-focus-ring-color);
	}
	.dv-lgroup-name {
		flex: 1;
		min-width: 0;
		height: var(--parasol-space-6);
		padding: 0 var(--parasol-space-1);
		border-radius: var(--parasol-radius-4, 0.25rem);
		background: transparent;
		font-size: var(--parasol-type-label);
		font-weight: 500;
	}
	@media (hover: hover) {
		.dv-lgroup-name:hover {
			background: var(--parasol-tint-hover);
		}
	}
	.dv-lgroup-name:focus-visible {
		outline: var(--parasol-focus-ring-width) solid var(--parasol-focus-ring-color);
		background: var(--background);
	}
	.dv-lgroup-scroll {
		overflow-x: auto;
		overscroll-behavior-x: none;
		overflow-y: hidden;
		scrollbar-width: none;
	}
	.dv-lgroup-scroll::-webkit-scrollbar {
		display: none;
	}
	.dv-lgroup-track {
		display: flex;
		gap: var(--parasol-space-2);
		width: max-content;
		min-width: 100%;
		min-height: calc(2 * var(--parasol-space-6) + var(--parasol-space-2));
	}
	.dv-lsection {
		border-radius: var(--parasol-radius-6);
	}
	.dv-ladd {
		display: flex;
		margin-block: calc(-1 * var(--parasol-space-1));
	}
	.dv-lzone {
		display: flex;
		align-items: center;
		gap: var(--parasol-space-2);
		padding: var(--parasol-space-2) var(--parasol-space-3);
		border-radius: var(--parasol-radius-6);
		background: var(--parasol-tint-hover);
		color: var(--muted-foreground);
		font-size: var(--parasol-type-label);
	}
	.dv-lzone[data-over] {
		background: var(--parasol-tint-active);
	}
	.dv-llist {
		display: flex;
		flex-direction: column;
		gap: var(--parasol-space-1);
		border-radius: var(--parasol-radius-6);
	}
	.dv-llist-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--parasol-space-2);
		min-width: 0;
		white-space: nowrap;
	}
	.dv-llist-title {
		display: inline-flex;
		align-items: baseline;
		gap: var(--parasol-space-1-5);
		color: var(--muted-foreground);
		font-size: var(--parasol-type-label);
		font-weight: 500;
	}
	.dv-lfold {
		display: inline-flex;
		align-items: center;
		gap: var(--parasol-space-1);
		height: var(--parasol-space-6);
		padding: 0 var(--parasol-space-1);
		margin-inline-start: calc(-1 * var(--parasol-space-1));
		border-radius: var(--parasol-radius-4, 0.25rem);
		color: var(--muted-foreground);
		font-size: var(--parasol-type-label);
		font-weight: 500;
	}
	.dv-lhidden > .dv-lfold {
		align-self: flex-start;
	}
	@media (hover: hover) {
		.dv-lfold:hover {
			color: var(--foreground);
			background: var(--parasol-tint-hover);
		}
	}
	.dv-lfold:focus-visible {
		outline: var(--parasol-focus-ring-width) solid var(--parasol-focus-ring-color);
	}
	.dv-lfold[aria-expanded='false'] :global(.dv-lchev) {
		transform: rotate(-90deg);
	}
	.dv-lcount {
		color: var(--muted-foreground);
		font-weight: 400;
		font-variant-numeric: tabular-nums;
	}
	.dv-llist-rows {
		display: flex;
		flex-direction: column;
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.dv-lrow {
		display: flex;
		align-items: flex-start;
		gap: var(--parasol-space-1);
	}
	.dv-lrow > :global(button:last-child) {
		margin-top: var(--parasol-space-1);
	}
	.dv-lrow[data-hidden] .dv-lprop-label {
		opacity: 0.7;
	}
	.dv-lhidden {
		display: flex;
		flex-direction: column;
		gap: var(--parasol-space-0-5);
		border-radius: var(--parasol-radius-6);
	}
	.dv-lhint {
		display: flex;
		align-items: center;
		padding: var(--parasol-space-1) var(--parasol-space-1-5);
		color: var(--muted-foreground);
		font-size: var(--parasol-type-label);
	}
	.dv-lnote {
		margin: 0;
		padding: var(--parasol-space-1) var(--parasol-space-2) var(--parasol-space-1-5);
		color: var(--muted-foreground);
		font-size: var(--parasol-type-label);
	}
</style>
