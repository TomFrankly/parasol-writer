<!--
  A value as a view shows it, read-only: text, a number, a date, choice tags, a checkbox, a link,
  a picture. Every kind of view draws values with it, so they look the same everywhere. It maps a
  field and its value onto the kit's value parts (@parasolui/ui/value); only text and the thumbnail are
  drawn here. `lightbox` is for a picture that is the thing itself (a page's property list): a
  double-click opens it large (rule 96). A card or a row leaves it off, so a double-click there
  opens the row; the table opens its pictures from its own grid.

  A field kind with a cell of its own (`kinds`, the source's registry; parts/field-kinds) draws its
  values with it instead, given the row's id and this drawing as a snippet to fall back on.
-->
<script lang="ts">
	import { ParasolIcon } from '@parasolui/ui/icon'
	import { Icon } from '@parasolui/ui/icon-picker'
	import { checkedIcon } from './field-ui'
	import { BreakText, CheckMark, HoverPeek, LinkValue, RefChip, RelativeTime, RichText, TagList } from '@parasolui/ui/value'
	import RefPeekCard from './RefPeekCard.svelte'
	import { lightbox as opensLarge } from '@parasolui/ui/lightbox'
	import type { Hue } from '@parasolui/tokens/hues'
	import { isIconCell, type Field, type Value } from '../core/model'
	import { formatValue, givesNumber, isEmail, optionOf, telHref, typeOf } from '../core/types'
	import { LINE_REFS, openRef, refInfo, refLimit, refResolver } from '../core/refs'
	import { isRich } from '../core/rich'
	import { clipLength, frameStyle, isClip, pictureOf, stillOf } from '@parasolui/ui/picture'
	import { unitAt, unitSpaced } from '../core/units'
	import type { FieldKinds } from '../core/kinds'
	import { kindOf } from './field-kinds'
	import CellValue from './CellValue.svelte'
	import { shellTooltip } from '@parasolui/ui/desktop'

	let {
		field,
		value,
		wrap = false,
		muted = false,
		ontoggle,
		lightbox = false,
		kinds,
		row,
		grid = false,
		plain = false,
		error,
	}: {
		/** The property the value belongs to: its type, options and format. */
		field: Field
		/** The value to draw. */
		value: Value
		/** Wraps text, tags and links onto more lines and lists more related rows, instead of cutting them at one line. */
		wrap?: boolean
		/** Draws the value in the muted text color (a calculated property). */
		muted?: boolean
		/** Makes a checkbox clickable: called when it's ticked or cleared. Without it, a checkbox only shows. */
		ontoggle?: () => void
		/** A picture opens in the lightbox on a double-click (it is the thing itself, rule 96). */
		lightbox?: boolean
		/** The source's field kinds (`vm.kinds`): a kind's cell and its `format` are read from it. Left out, the stored type's drawing. */
		kinds?: FieldKinds
		/** The row the value is in, for a kind's cell. */
		row?: string
		/** In a table's grid, where the cell around the value takes the keyboard: a kind's cell is told. */
		grid?: boolean
		/** Drawn the stored type's way even when the field's kind has a cell of its own: what that cell's `builtin` renders. */
		plain?: boolean
		/** Why a formula has no value here (CellData.error): shown in place of the value, the whole sentence on hover when it's cut off. */
		error?: string
	} = $props()

	// The field's kind may draw its own cell; it can render `builtin` to fall back on this drawing.
	const Cell = $derived(plain || field.pageIcon ? undefined : kindOf(kinds, field)?.cell)

	const ids = $derived(Array.isArray(value) ? value : typeof value === 'string' && value ? [value] : [])
	const tags = $derived(
		field.type === 'choice' || field.type === 'multi'
			? ids.map((id) => {
					const o = optionOf(field, id)
					return { label: o?.label ?? id, hue: (o?.hue ?? 'gray') as Hue }
				})
			: [],
	)
	/**
	 * A ref value with hundreds or thousands of refs (an artist with a thousand works) draws the
	 * first `refLimit()` and a "Show N more" button that draws the rest, as Notion, Airtable and
	 * Linear do. On one line (a table cell) the chips past what any cell can show are not drawn.
	 */
	const where = $derived(row != null ? `${row}\u0000${field.id}` : value)
	let allFor = $state<unknown>(undefined)
	const refCap = $derived(field.type !== 'ref' ? Infinity : wrap ? (allFor !== undefined && allFor === where ? Infinity : refLimit()) : LINE_REFS)
	const refIds = $derived(ids.length > refCap ? ids.slice(0, refCap) : ids)
	const pic = $derived(field.type === 'image' ? pictureOf(value) : null)
	/** No value to show: what Field.emptyText stands in for. */
	const blank = $derived(value == null || value === '' || (Array.isArray(value) && !value.length))
	// Digits of the same width, and the end edge, for a Number, a kind that says so, and a formula's number.
	const num = $derived(typeOf(field, kinds).align === 'end' || givesNumber(value, field))
	const unit = $derived(field.unit && typeof value === 'number' ? { before: unitAt(field) === 'before', gap: unitSpaced(field) ? '\u00a0' : '' } : null)
	// A table draws this tens of thousands of times as it scrolls, so a kind's cell and each type
	// are branches of one chain, and the common ones (text, a number, a date) are one element with
	// one effect: no nested blocks for a unit or wrapping they don't have.
</script>

<!-- What a kind's cell renders to fall back on: this drawing, without the kind's cell. -->
{#snippet builtin()}<CellValue {field} {value} {wrap} {muted} {ontoggle} {lightbox} {kinds} {row} {grid} plain />{/snippet}

{#if error}<span class="dv-text dv-formula-error" class:wrap role="note" data-testid="formula-error" {@attach shellTooltip({ text: error, truncated: true })}>{error}</span>
{:else if Cell}<Cell {field} {value} {row} {wrap} {muted} {grid} {builtin} />
{:else if field.pageIcon}
	<!-- The page icon field shown as a property: the icon itself, as before the title. -->
	<Icon value={typeof value === 'string' || isIconCell(value) ? value : null} size="1.25em" class="dv-icon-value" />
{:else if field.emptyText && blank && field.type !== 'checkbox' && field.type !== 'image'}
	<!-- No value: the field's own text for one (Field.emptyText), muted. -->
	<span class="dv-text muted" class:num data-testid="empty-text">{field.emptyText}</span>
{:else if field.type === 'choice' || field.type === 'multi'}
	<TagList class="dv-tags" items={tags} {wrap} />
{:else if field.type === 'ref'}
	<span class="dv-tags" class:wrap>
		{#each refIds as id (id)}
			{@const info = refInfo(id)}
			{#snippet chip()}
				<!-- The cell around a chip or a tick box takes the keyboard, so they are out of the Tab order. -->
				<RefChip class="dv-ref" label={info.name} icon={info.gone ? null : info.icon} gone={info.gone} data-kind={info.kind} tabindex={-1} onopen={refResolver()?.open ? () => openRef(id) : undefined} />
			{/snippet}
			<!-- Resting the pointer on a ref shows what it points at (hover peek), when the app's resolver can say. -->
			{#if refResolver()?.peek && !info.gone}
				<HoverPeek children={chip}>
					{#snippet peek()}{@const p = refResolver()?.peek?.(id)}{#if p}<RefPeekCard peek={p} name={info.name} />{:else}<span class="text-muted-foreground">{info.name}</span>{/if}{/snippet}
				</HoverPeek>
			{:else}
				{@render chip()}
			{/if}
		{/each}
		{#if wrap && refIds.length < ids.length}
			<!-- In a table's grid the cell takes the keyboard (Enter edits it), so the button is out of the Tab order there, as the chips are. -->
			<button type="button" class="dv-ref-more" data-testid="ref-more" tabindex={grid ? -1 : undefined} onclick={(e) => (e.stopPropagation(), (allFor = where))} onpointerdown={(e) => e.stopPropagation()}>Show {(ids.length - refIds.length).toLocaleString()} more</button>
		{/if}
	</span>
{:else if field.type === 'checkbox' && !ontoggle && value === true}
	<!-- Read-only: a value, not a control. Ticked shows the property's icon (as on cards); not ticked, nothing. -->
	<ParasolIcon name={checkedIcon(field)} label={field.name} class="dv-check-value size-4" />
{:else if field.type === 'checkbox' && !ontoggle}
	<!-- Not ticked: nothing. -->
{:else if field.type === 'checkbox'}
	<CheckMark class="dv-check" checked={value === true} label={field.name} tabindex={-1} {ontoggle} />
{:else if field.type === 'image' && pic && isClip(pic)}
	<!-- A clip: its still and its length, no player (a double-click plays it in the lightbox). -->
	{@const still = stillOf(pic)}
	<span class="dv-clip"
		><span class="dv-thumb" class:empty={!still}
			>{#if still}<img src={still} alt="" draggable="false" style={frameStyle(pic)} data-lightbox-src={pic.poster ?? still} data-lightbox-video={pic.src} {@attach lightbox ? opensLarge() : undefined} />{/if}</span
		>{#if pic.duration}<span class="dv-clip-length" data-testid="clip-length">{clipLength(pic.duration)}</span>{/if}</span
	>
{:else if field.type === 'image' && pic}
	<!-- A URL, or a Picture cropped on its focal point and zoom as the page's cover frames it: its
	     thumbnail here (the full picture opens in the lightbox). -->
	<span class="dv-thumb"><img src={stillOf(pic)} alt="" draggable="false" style={frameStyle(pic)} data-lightbox-src={pic.thumb ? pic.src : undefined} {@attach lightbox ? opensLarge() : undefined} /></span>
{:else if field.type === 'image'}
	<!-- No picture: nothing. -->
{:else if field.type === 'url' && typeof value === 'string' && value}
	<LinkValue class="dv-link" href={value} {wrap} />
{:else if field.type === 'email' && typeof value === 'string' && value}
	<!-- An address opens the mail app; text that isn't one is kept as typed, marked. -->
	{#if isEmail(value)}<LinkValue class="dv-link" href="mailto:{value.trim()}" {wrap} />{:else}<span class="dv-text dv-invalid" class:wrap data-testid="invalid-email" {@attach shellTooltip({ text: 'Not an email address' })}>{value}</span>{/if}
{:else if field.type === 'phone' && typeof value === 'string' && value}
	<!-- A number calls from a phone; shown as typed. -->
	{@const tel = telHref(value)}
	{#if tel}<LinkValue class="dv-link" href={tel} label={value} {wrap} />{:else}<span class="dv-text" class:wrap>{value}</span>{/if}
{:else if field.type === 'date' && field.dateFormat === 'relative' && typeof value === 'string' && value}
	<!-- Notion's Relative date format: from now, kept current, the exact date on hover. -->
	<span class="dv-text" class:muted><RelativeTime {value} /></span>
{:else if isRich(value)}
	<!-- Rich text (core/rich): its marks, its links through the guard. -->
	<RichText class="dv-text" value={value.rich} {wrap} {muted} />
{:else if typeof value === 'number' && unit}
	<!-- A number with its unit (Field.unit): a currency before it, anything else after. -->
	<span class="dv-text" class:wrap class:muted class:num>{#if unit.before}<span class="dv-unit" data-testid="unit">{field.unit}{unit.gap}</span>{/if}{#if wrap}<BreakText text={formatValue(value, field, kinds)} />{:else}{formatValue(value, field, kinds)}{/if}{#if !unit.before}<span class="dv-unit" data-testid="unit">{unit.gap}{field.unit}</span>{/if}</span>
{:else if wrap}
	<span class="dv-text wrap" class:muted class:num><BreakText text={formatValue(value, field, kinds)} /></span>
{:else}
	<span class="dv-text" class:muted class:num>{formatValue(value, field, kinds)}</span>
{/if}

<style>
	/* Ref chips in a row; choice tags are a TagList, which lays itself out. */
	.dv-tags {
		display: flex;
		gap: var(--parasol-space-1);
		overflow: hidden;
		min-width: 0;
	}
	.dv-tags.wrap {
		flex-wrap: wrap;
	}
	/* "Show N more" after a long ref value's first chips: quiet, the size of a chip's label. */
	.dv-ref-more {
		flex-shrink: 0;
		padding: 0 var(--parasol-space-1);
		border-radius: var(--parasol-radius-4);
		color: var(--muted-foreground);
		font-size: var(--parasol-type-label);
		line-height: var(--parasol-leading-label);
		white-space: nowrap;
	}
	.dv-ref-more:hover {
		color: var(--foreground);
		text-decoration: underline;
	}
	.dv-text {
		display: block;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		min-width: 0;
	}
	.dv-text.wrap {
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}
	/* A formula that has no value in this row: why, in the error color. */
	.dv-formula-error {
		color: var(--destructive-text);
	}
	/* Text in an Email property that isn't an address: kept, with a wavy line under it. */
	.dv-invalid {
		text-decoration: underline wavy var(--destructive-text);
		text-decoration-thickness: 1px;
		text-underline-offset: var(--parasol-space-0-5);
	}
	.dv-text.muted {
		color: var(--muted-foreground);
	}
	.dv-text.num {
		text-align: end;
		font-variant-numeric: tabular-nums;
	}
	/* In a vertical list of properties (DetailFields: a page, a pane, a dialog) every value starts at
	   the same edge, numbers too; end-aligned numbers are for table columns. */
	:global(.parasol-fields) .dv-text.num {
		text-align: start;
	}
	/* A number's unit (Field.unit) beside it, muted: a currency before, anything else after. */
	.dv-unit {
		color: var(--muted-foreground);
	}
	/* A clip in a cell: its still, then its length. */
	.dv-clip {
		display: inline-flex;
		align-items: center;
		gap: var(--parasol-space-1-5);
		min-width: 0;
	}
	.dv-clip .dv-thumb.empty {
		background: var(--muted);
	}
	.dv-clip-length {
		color: var(--muted-foreground);
		font-variant-numeric: tabular-nums;
	}
	.dv-thumb {
		height: var(--parasol-space-6);
		width: var(--parasol-space-8);
		border-radius: var(--parasol-radius-4);
		display: block;
		overflow: hidden;
		& img {
			display: block;
			width: 100%;
			height: 100%;
		}
	}
</style>
