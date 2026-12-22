<!--
  Some of a row's properties, each value edited in place as on its page (the kit's DetailFields): a
  click on a value types it, a value with its own controls (a link, a tick box, a relation) has Edit
  beside it. Three forms, for a page layout (page/layout.ts):

  - `list`: the properties list, label beside value (the right pane's Properties tab).
  - `row`: a horizontal property group under the title, label over value, side by side. When they
    don't fit, the row scrolls sideways with no scroll bar and fades at the side that has more (the
    kit's tab strip's fade); a wheel scrolls it, and Tab brings each value into view.
  - `module`: one property on its own (Notion's module), label over a value at full width.
-->
<script lang="ts">
	import { ParasolIcon } from '@parasolui/ui/icon'
	import { DetailFields, shellTooltip, type DetailField } from '@parasolui/ui/desktop'
	import { stripFadeMask, scrollEdges, wheelSideways } from '@parasolui/ui/tab-strip'
	import { srcOf } from '@parasolui/ui/picture'
	import { isOverride, type Field, type Value } from '../core/model'
	import type { ViewModel } from '../view-model.svelte'
	import { copyValueText, writable } from '../core/commands'
	import CellEditor from '../parts/CellEditor.svelte'
	import CellValue from '../parts/CellValue.svelte'
	import ImageSlot from '../parts/ImageSlot.svelte'

	let {
		vm,
		id,
		fields,
		form = 'list',
		name,
		testid = 'page-properties-group',
	}: {
		/** The database's view model (its values, editing and property icons). */
		vm: ViewModel
		/** The row. */
		id: string
		/** Its properties to show, in order. */
		fields: Field[]
		/** How they're laid out: `list` (label beside value), `row` (a group side by side under the title) or `module` (one property at full width). Default: 'list'. */
		form?: 'list' | 'row' | 'module'
		/** The group's name, over it. */
		name?: string
		/** The group's data-testid. Default: 'page-properties-group'. */
		testid?: string
	} = $props()

	/** Types whose value has controls of its own (ItemPage's). */
	const LIVE = new Set(['checkbox', 'url', 'email', 'phone', 'ref', 'image'])
	const empty = (v: unknown) => v == null || v === '' || (Array.isArray(v) && !v.length)
	const slot = (f: Field) => f.type === 'image' && !f.computed && !!vm.source.putImage
	const items = $derived(
		fields.map((f) => {
			const data = vm.cell(id, f.id)
			// A tick box always has a value: no value is not ticked, drawn as an empty box.
			const none = f.type !== 'checkbox' && empty(data.value)
			if (slot(f)) return { key: f.id, label: f.name, icon: vm.icon(f), testid: `page-prop-${f.id}`, live: true, editable: false, marked: isOverride(data), empty: false, field: f, data }
			const own = !!vm.kind(f)?.live
			const live = own || (LIVE.has(f.type) && !none)
			return { key: f.id, label: f.name, icon: vm.icon(f), testid: `page-prop-${f.id}`, live, editable: vm.writes(f) && !f.computed && !(live && f.type === 'checkbox' && !own), marked: isOverride(data), empty: none && !own && !data.error, copy: own ? '' : copyValueText(data.value, f, vm.kinds), field: f, data } satisfies DetailField & { field: Field; data: unknown }
		}),
	)

	// Editing, as ItemPage's: what's typed is written as it's typed, one undo step; Esc puts back what was there.
	let editing = $state<string | null>(null)
	let key = ''
	let edit = 0
	let was: { value: Value; written: boolean } | null = null
	function start(f: Field) {
		// Where the row was scrolled to, before it stops clipping (and scrolling) for the editor.
		if (form === 'row' && scroller) held = scroller.scrollLeft
		editing = f.id
		key = `field:${id}:${f.id}:g${++edit}`
		was = { value: $state.snapshot(vm.source.cell(id, f.id).value) as Value, written: false }
	}
	function live(f: Field, text: string) {
		if (was) was.written = true
		vm.source.writeText([{ row: id, field: f.id, text }], `Edit ${f.name}`, key)
	}
	function commit(f: Field, text: string) {
		vm.source.writeText([{ row: id, field: f.id, text }], `Edit ${f.name}`, key)
		editing = was = null
	}
	function cancel(f: Field) {
		const w = was
		if (w?.written) vm.source.write([w.value == null || w.value === '' ? { row: id, field: f.id, revert: true } : { row: id, field: f.id, value: w.value }], `Edit ${f.name}`, key)
		editing = was = null
	}

	// The row: no scroll bar, a fade at a side with more. While a value is edited its editor may
	// reach past the row, so the row stops clipping and holds still where it was scrolled to.
	let scroller = $state<HTMLElement>()
	let edges = $state({ start: false, end: false })
	let held = $state(0)
	$effect(() => {
		if (form !== 'row' || !scroller) return
		const el = scroller
		const ro = new ResizeObserver(() => (edges = scrollEdges(el)))
		ro.observe(el)
		if (el.firstElementChild) ro.observe(el.firstElementChild)
		return () => ro.disconnect()
	})
	$effect(() => {
		if (form !== 'row' || !scroller || editing || !held) return
		scroller.scrollLeft = held
		held = 0
	})
</script>

{#snippet list()}
	<DetailFields fields={items} {editing} onedit={(p) => start(p.field)} copyButtons={form === 'list'}>
		{#snippet value(p)}
			{#if slot(p.field)}
				<ImageSlot value={srcOf(p.data.value)} label={p.field.name} testid="page-image-{p.field.id}" onput={(file) => vm.source.putImage?.(id, p.field.id, file)} />
			{:else}
				<CellValue field={p.field} value={p.data.value} error={p.data.error} kinds={vm.kinds} row={id} wrap={form !== 'row'} lightbox ontoggle={!writable(vm.source, p.field.id) ? undefined : () => vm.setAll([{ row: id, field: p.field.id }], p.data.value === true ? 'no' : 'yes')} />
			{/if}
		{/snippet}
		{#snippet editor(p)}
			<CellEditor field={p.field} value={p.data.value} kinds={vm.kinds} rows={[id]} oncommit={(t) => commit(p.field, t)} oncancel={() => cancel(p.field)} onlive={(t) => live(p.field, t)} onoptions={vm.canEditOptions(p.field) ? () => ((editing = null), vm.editOptions(p.field.id, document.querySelector<HTMLElement>(`[data-testid="page-prop-name-${CSS.escape(p.field.id)}"]`) ?? vm.host)) : undefined} />
		{/snippet}
		{#snippet label(p)}
			{#if p.icon}<ParasolIcon name={p.icon} class="size-3.5 shrink-0 opacity-60" />{/if}<span class="dv-pp-label" {@attach shellTooltip({ text: p.label, truncated: true })}>{p.label}</span>
		{/snippet}
	</DetailFields>
{/snippet}

<section class="dv-pp" data-field-list data-form={form} aria-label={name || (form === 'module' ? fields[0]?.name : 'Properties')} data-testid={testid}>
	{#if name}<h3 class="dv-pp-name">{name}</h3>{/if}
	{#if form === 'row'}
		<!-- svelte-ignore a11y_no_static_element_interactions -->
		<div
			class="dv-pp-scroll"
			class:editing={!!editing}
			bind:this={scroller}
			style:mask-image={editing ? undefined : stripFadeMask(edges)}
			style:-webkit-mask-image={editing ? undefined : stripFadeMask(edges)}
			onscroll={() => scroller && (edges = scrollEdges(scroller))}
			onwheel={(e) => scroller && !editing && wheelSideways(e, scroller)}
			onfocusin={(e) => (e.target as HTMLElement).scrollIntoView?.({ block: 'nearest', inline: 'nearest' })}
		>
			<div class="dv-pp-track" style:transform={editing && held ? `translateX(${-held}px)` : undefined}>{@render list()}</div>
		</div>
	{:else}
		{@render list()}
	{/if}
</section>

<style>
	.dv-pp {
		min-width: 0;
	}
	.dv-pp-name {
		margin: 0 0 var(--parasol-space-1);
		font-size: var(--parasol-type-label);
		font-weight: 500;
		color: var(--muted-foreground);
	}
	.dv-pp :global(.parasol-fields) {
		margin-top: 0;
	}
	.dv-pp-label {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	/* Label over value: each property a column of the row, or the one property across the page. */
	.dv-pp:is([data-form='row'], [data-form='module']) :global(.parasol-fields) {
		container-type: normal;
	}
	.dv-pp[data-form='row'] :global(.parasol-fields dl) {
		grid-auto-flow: column;
		grid-template-rows: auto auto;
		grid-template-columns: none;
		grid-auto-columns: minmax(7rem, max-content);
		column-gap: var(--parasol-space-4);
		row-gap: 0;
	}
	.dv-pp[data-form='module'] :global(.parasol-fields dl) {
		grid-template-columns: minmax(0, 1fr);
		row-gap: 0;
	}
	.dv-pp:is([data-form='row'], [data-form='module']) :global(.parasol-fields dt) {
		min-height: 0;
		font-size: var(--parasol-type-label);
	}
	/* The value's text starts on its label's edge; its button's face reaches into the gap. */
	.dv-pp:is([data-form='row'], [data-form='module']) :global(.parasol-fields dd > :is(.parasol-fields-button, .parasol-fields-plain, .parasol-fields-live, .parasol-fields-edit)) {
		margin-inline-start: calc(-1 * var(--parasol-space-2));
	}
	.dv-pp[data-form='row'] :global(.parasol-fields dd) {
		max-width: 14rem;
		white-space: nowrap;
	}
	.dv-pp-scroll {
		overflow-x: auto;
		overscroll-behavior-x: none;
		overflow-y: hidden;
		scrollbar-width: none;
	}
	.dv-pp-scroll::-webkit-scrollbar {
		display: none;
	}
	.dv-pp-scroll.editing {
		overflow: visible;
	}
	.dv-pp-track {
		width: max-content;
		min-width: 100%;
	}
</style>
