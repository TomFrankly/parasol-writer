<!--
  A row's shown properties as one wrapping line of values, for item layouts (list, board): the
  values alone (after their names, when the view shows names), never a type's glyph. A checkbox
  is the table's tick box, ticked or empty, and always shown: it always has a value. Empty values
  are left out; a value typed over its formula gets the amber mark. A value a click edits (ViewModel.canSet,
  unless `sets` is off) is a button, out of the tab order as the row's values are, that items.ts
  pressItem turns into its editor (a checkbox ticks or clears itself); a hover fill says so. With `placeholder` (a list's Empty
  properties, ListRows.empty), an empty value the person can set shows a faint placeholder instead
  (its icon, its name or its own words), a button that opens that property's editor (`onplaceholder`).

  `columns` (a one-line list's trail, ListRows.inline): each value in a slot of a set width, an
  empty one kept, a date short ("Nov 24", "9:42 AM"), so the values line up down the list as
  columns, as Linear's and Things' rows do.
-->
<script lang="ts">
	import { ParasolIcon } from '@parasolui/ui/icon'
	import { CheckMark } from '@parasolui/ui/value'
	import { hoverTip } from './hover-tip'
	import SyncMark from './SyncMark.svelte'
	import { isOverride, type CellData, type Field } from '../core/model'
	import { isEmpty } from '../core/types'
	import type { ViewModel } from '../view-model.svelte'
	import CellValue from './CellValue.svelte'
	import { fieldIcon } from './field-ui'
	import type { IconName } from '@parasolui/ui/icon'
	import { shellStack } from '@parasolui/ui/desktop'
	import { shortWhen, shownCover } from '../core/view'

	let {
		vm,
		id,
		fields,
		stack = false,
		line = false,
		columns = false,
		placeholder,
		onplaceholder,
		sets = true,
	}: {
		vm: ViewModel
		id: string
		fields: Field[]
		stack?: boolean
		/** One line, cut to fit (a list row of a set number of lines). */
		line?: boolean
		/** One line of set-width slots, an empty value's kept and dates short, so rows line up as columns. */
		columns?: boolean
		/** What an empty property shows in place of its value (listPlaceholder), or null to leave it out. */
		placeholder?: (f: Field) => { icon: boolean; text: string } | null
		/** A placeholder was clicked: open `f`'s editor, hanging from the placeholder's box. */
		onplaceholder?: (f: Field, at: DOMRect) => void
		/** A click on a value edits it (where ViewModel.canSet allows). Off where a press is the item's alone (a calendar event). */
		sets?: boolean
	} = $props()

	/** The shell shows one screen at a time (a phone): dates are short, as Mail's and Notes' rows show them. */
	const shell = shellStack()
	const names = $derived(vm.view.gallery.showNames)
	type Shown = { f: Field; d: CellData; empty?: boolean; ph?: { icon: boolean; text: string } | null }
	// Each value as it was last drawn: one written value redraws only itself, as the values that
	// didn't change keep their entry (the source hands back a new CellData on every read).
	let drawn = new Map<string, Shown>()
	const sameph = (a: Shown['ph'], b: Shown['ph']) => (a ?? null) === (b ?? null) || (!!a && !!b && a.icon === b.icon && a.text === b.text)
	const same = (a: CellData, b: CellData) => a.value === b.value && a.origin === b.origin && a.formula === b.formula && a.error === b.error
	const shown = $derived.by(() => {
		const cover = shownCover(vm.view)
		const next = new Map<string, Shown>()
		const out: Shown[] = []
		for (const f of fields) {
			if (f.primary || f.id === cover) continue
			const d = vm.cell(id, f.id)
			const empty = f.type !== 'checkbox' && isEmpty(d.value) && !d.error
			const ph = empty && placeholder ? placeholder(f) : null
			if (empty && !columns && !ph) continue
			const was = drawn.get(f.id)
			const s = was && was.f === f && same(was.d, d) && !!was.empty === empty && sameph(was.ph, ph) ? was : { f, d, empty, ph }
			next.set(f.id, s)
			out.push(s)
		}
		drawn = next
		return out
	})
	// The values alone: a type's glyph says nothing a reader needs ("T 2m ago"). With names
	// off, hovering a value shows its name, and a screen reader hears it before the value,
	// from a hidden label; a ticked box's icon is named for its property. One element per value at
	// most beside it: a list redraws hundreds of these as it scrolls (count budgets), so the
	// name's tooltip is set up on the first hover (hoverTip), not for every value drawn.
</script>

{#snippet value(f: Field, d: CellData, short: string | undefined, set = false)}
	{#if names}<span class="dv-name">{f.name}</span>{:else if f.type !== 'checkbox'}<span class="sr-only">{f.name}: </span>{/if}
	<!-- A tick box: a settable one's value is named by the span around it (role checkbox), so the box itself is hidden from screen readers; one that only shows is its own read-only checkbox (aria-disabled). -->
	{#if f.type === 'checkbox' && !vm.kind(f)?.cell}<CheckMark class="dv-check" checked={d.value === true} label={f.name} aria-hidden={set ? 'true' : undefined} />{:else if short}<span class="dv-text">{short}</span>{:else}<CellValue field={f} value={d.value} error={d.error} kinds={vm.kinds} row={id} muted={d.origin === 'formula' && f.type === 'text'} />{/if}
	<SyncMark source={vm.source} row={id} field={f.id} />
{/snippet}

{#if shown.length}
	<div class="dv-fields" class:stack class:line={line || columns} class:columns data-testid="item-fields">
		{#each shown as { f, d, empty, ph } (f.id)}
			{@const short = (columns || shell.narrow) && f.type === 'date' && !d.error && !vm.kind(f)?.def?.format ? shortWhen(d.value) : undefined}
			{#if ph}
				<!-- An empty property's placeholder: a button that opens its editor. Out of the tab order, as the row's values are (the row is one stop; Edit property in its menu sets it from the keys). -->
				<button type="button" class="dv-field dv-ph" class:bare={!ph.text} tabindex="-1" data-field={f.id} data-type={f.type} data-testid="list-placeholder" data-look={ph.icon ? (ph.text ? 'icon-text' : 'icon') : 'text'} aria-label={ph.text && ph.text !== f.name ? `${ph.text}: set ${f.name}` : `Set ${f.name}`} onclick={(e) => onplaceholder?.(f, e.currentTarget.getBoundingClientRect())} {@attach hoverTip(ph.text ? null : f.name)}>
					{#if ph.icon}<ParasolIcon name={(f.icon as IconName | undefined) ?? fieldIcon(f, vm.kinds)} class="size-3.5 shrink-0" />{/if}
					{#if ph.text}<span class="dv-text">{ph.text}</span>{/if}
				</button>
			{:else if empty}
				<!-- A column's slot with nothing in it: kept, so the values after it stay in their columns. -->
				<span class="dv-field empty" data-field={f.id} data-type={f.type} aria-hidden="true"></span>
			{:else if sets && vm.canSet(f)}
				<!-- A value a click edits (items.ts pressItem): a checkbox ticks or clears, anything else opens its editor. -->
				{#if f.type === 'checkbox' && !vm.kind(f)?.editor}
					<span class="dv-field" class:typed={isOverride(d)} data-field={f.id} data-type={f.type} data-set-field={f.id} role="checkbox" aria-checked={d.value === true} aria-label={f.name} tabindex="-1" {@attach hoverTip(names ? null : f.name)}>{@render value(f, d, short, true)}</span>
				{:else}
					<span class="dv-field" class:typed={isOverride(d)} data-field={f.id} data-type={f.type} data-set-field={f.id} role="button" tabindex="-1" {@attach hoverTip(names ? null : f.name)}>{@render value(f, d, short)}</span>
				{/if}
			{:else}
			<span class="dv-field" class:typed={isOverride(d)} data-field={f.id} data-type={f.type} {@attach hoverTip(names ? null : f.name)}>{@render value(f, d, short)}</span>
			{/if}
		{/each}
	</div>
{/if}

<style>
	.dv-fields {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--parasol-space-1) var(--parasol-space-3);
		min-width: 0;
		color: var(--muted-foreground);
		font-size: var(--parasol-type-label);
		/* How far a leading pill hangs past the edge (optical alignment, below). */
		--dv-pill-hang: calc(0.75 * var(--parasol-space-1));
	}
	/* One line: values past the end are cut, never wrapped onto a second line. The cut starts a
	   pill's hang further left, so a pill that opens the line isn't clipped on its round end. */
	.dv-fields.line {
		/* The line's whole width, never its content's: a value's share (max-width: 50%, below) is of
		   the room the line has, not of a box that shrank to the values (which cut a name that fits). */
		flex: 1 1 auto;
		flex-wrap: nowrap;
		overflow: hidden;
		padding-inline-start: var(--dv-pill-hang);
		margin-inline-start: calc(-1 * var(--dv-pill-hang));
	}
		/* Each value but the last keeps its width (up to half the line), and the last takes the cut: a
	   short name before a long preview stays whole ("Priya Natarajan  I think I was charged…"),
	   where shrinking them all alike would cut the name to a few letters. */
	.dv-fields.line > .dv-field {
		flex-shrink: 0;
		max-width: 50%;
	}
	.dv-fields.line > .dv-field:last-child {
		flex-shrink: 1;
		max-width: none;
		min-width: 0;
	}
	/* Slots of set widths (text grows to a limit rather than cut a name that fits), so values line up down the list. */
	.dv-fields.columns > .dv-field {
		flex: none;
		min-width: 7em;
		max-width: 12em;
	}
	.dv-fields.columns > .dv-field:last-child {
		flex-shrink: 1;
		min-width: 7em;
		max-width: 12em;
	}
	.dv-fields.columns > .dv-field:is([data-type='date'], [data-type='number']) {
		justify-content: flex-end;
		min-width: 5em;
		font-variant-numeric: tabular-nums;
	}
	.dv-fields.columns > .dv-field[data-type='checkbox'] {
		min-width: var(--parasol-space-4);
	}
	.dv-fields.stack {
		flex-direction: column;
		align-items: flex-start;
		gap: var(--parasol-space-1);
	}
	.dv-field {
		position: relative;
		display: inline-flex;
		align-items: center;
		gap: var(--parasol-space-1);
		min-width: 0;
		max-width: 100%;
	}
	.dv-field > :global(.dv-text),
	.dv-field > :global(.dv-link) {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	/* Optical alignment: a line that opens with a pill hangs it past the edge to line up with the
	   title above. Values that wrap don't hang, so each of their lines starts at the same x. */
	.dv-fields.line > .dv-field:first-child:has(> :global(.parasol-tag-list)):not(:has(> .dv-name)),
	.dv-fields.stack > .dv-field:has(> :global(.parasol-tag-list)):not(:has(> .dv-name)) {
		translate: calc(-1 * var(--dv-pill-hang)) 0;
	}
	/* An empty property's placeholder: faint, so set values stand out; on hover a rounded background
	   says it's a button. It hangs its padding outside its box, so its text lines up with the values. */
	.dv-ph {
		padding-inline: var(--parasol-space-1);
		margin-inline: calc(-1 * var(--parasol-space-1));
		border-radius: var(--parasol-radius-4);
		color: var(--muted-foreground);
		opacity: 0.6;
		font: inherit;
		line-height: inherit;
		cursor: pointer;
		transition:
			opacity var(--parasol-duration-fast),
			background-color var(--parasol-duration-fast);
	}
	.dv-ph:hover,
	.dv-ph:focus-visible {
		opacity: 1;
		color: var(--foreground);
		background: var(--accent);
	}
	/* A value a click edits: on hover a rounded fill, drawn past its box so nothing moves. */
	.dv-field[data-set-field] {
		border-radius: var(--parasol-radius-4);
		cursor: pointer;
		transition: background-color var(--parasol-duration-fast), box-shadow var(--parasol-duration-fast);
	}
	@media (hover: hover) {
		.dv-field[data-set-field]:hover {
			background: var(--accent);
			box-shadow: 0 0 0 var(--parasol-space-0-5) var(--accent);
		}
	}
	.dv-name {
		flex-shrink: 0;
		opacity: 0.7;
	}
	.dv-field.typed::after {
		content: '';
		position: absolute;
		top: 0;
		right: calc(-1 * var(--parasol-space-1-5));
		width: var(--parasol-space-1);
		height: var(--parasol-space-1);
		border-radius: var(--parasol-radius-full);
		background: var(--parasol-hue-amber);
	}
</style>
