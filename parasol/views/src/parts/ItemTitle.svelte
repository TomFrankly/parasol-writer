<!--
  An item's title (its primary value) in a card or a list row, typed in place (the kit's
  InlineEdit) while vm.renaming is this row: F2, a double-click on the title, the menu's Rename,
  or a new row. Enter or leaving keeps it, Esc drops it; then the focus goes back to the layout
  so the keys keep working. Esc on a row New just made keeps what was typed (there is nothing to go
  back to), and with nothing typed drops the row (vm.escapeTitle). Shift+Enter keeps it and starts a
  new row below; ⌘Enter keeps it and opens the row's page (vm.afterTitle).

  Shown, the whole title wraps (no clamp), breaking a long unbroken run (a file
  name, a slug) at its separators (the kit's BreakText), so it never widens its card or row. An app
  that wants a clamp passes `lines` (then an ellipsis). One line (`lines={1}`: a calendar event, a
  list's one-line rows) fades out at its end instead (flourish 61, the kit's fadeTruncate), and a
  title that is cut off shows in full in a tooltip.

  Titles are medium weight (500), shown or typed, so a row's name reads as the thing it names, not
  as one more value beside it (the look gallery, 2026-11-25).
-->
<script lang="ts">
	import { InlineEdit } from '@parasolui/ui/inline-edit'
	import { BreakText } from '@parasolui/ui/value'
	import { shellTooltip } from '@parasolui/ui/desktop'
	import { fadeTruncate } from '@parasolui/ui/text'
	import type { ViewModel } from '../view-model.svelte'

	let { vm, id, lines, look = 'field', class: cls = '' }: { vm: ViewModel; id: string; lines?: number; /** 'quiet': the title is typed in where a click lands, with no field edge or fill (a list set to rename on click). */ look?: 'field' | 'quiet'; class?: string } = $props()
	const text = $derived(vm.title(id))
</script>

{#snippet shown()}
	{#if lines === 1}<span class="dv-title-text one" data-testid="title-text" {@attach fadeTruncate()} {@attach shellTooltip({ text, truncated: true })}>{text}</span>
	{:else}<span class="dv-title-text" class:clamp={!!lines} style:-webkit-line-clamp={lines ? String(lines) : undefined} data-testid="title-text" {@attach shellTooltip(lines ? { text, truncated: true } : null)}><BreakText {text} /></span>{/if}
{/snippet}

<!-- An empty title keeps InlineEdit's own muted placeholder. -->
<InlineEdit
	value={text}
	bind:editing={() => vm.renaming === id, (on) => (on ? (vm.renaming = id) : vm.renaming === id && (vm.renaming = null))}
	oncommit={(t, enter) => {
		vm.keepNew(id)
		vm.setTitle(id, t)
		if (enter?.metaKey || enter?.ctrlKey) vm.afterTitle(id, 'open')
		else if (enter?.shiftKey) vm.afterTitle(id, 'new')
	}}
	oncancel={(typed) => vm.escapeTitle(id, typeof typed === 'string' ? typed : '')}
	label="Title"
	clickThrough
	{look}
	class="font-medium {cls}"
	textProps={{ 'data-title': '' }}
	data-testid="title-input"
	children={text ? shown : undefined}
/>

<style>
	/* The shown title wraps (the field, while typing, stays one line); `lines` clamps it. */
	.dv-title-text {
		white-space: normal;
		overflow-wrap: anywhere;
	}
	/* One line, faded at its end when cut off (fadeTruncate sets the line and the mask). */
	.dv-title-text.one {
		display: block;
	}
	.dv-title-text.clamp {
		display: -webkit-box;
		-webkit-box-orient: vertical;
		overflow: hidden;
	}
</style>
