<!--
  A relation's picker: the related database's rows to tick, with a field to find one by name. It
  floats over the value, as the kit's own pickers. ↑ ↓ move, Enter or Space ticks, Esc keeps what
  was there; a press outside (or Tab) keeps what's ticked. A relation limited to one row keeps the
  row picked and closes.
-->
<script lang="ts">
	import { untrack } from 'svelte'
	import { ParasolIcon } from '@parasolui/ui/icon'
	import { SearchField } from '@parasolui/ui/desktop'
	import { clickAway, pointerIntent } from '@parasolui/ui/pointer'
	import { refResolver } from '@parasolui/views/core'
	import type { FieldEditorMove, FieldEditorProps } from '@parasolui/views'

	let { field, value, seed = null, count = 1, oncommit, oncancel }: FieldEditorProps = $props()

	let picked = $state<string[]>(untrack(() => (Array.isArray(value) ? value.map(String) : typeof value === 'string' && value ? [value] : [])))
	let query = $state(untrack(() => seed ?? ''))
	let at = $state(0)
	let done = false
	const hits = $derived(refResolver()?.search?.(query, field.refKinds) ?? [])
	const shown = $derived(hits.slice(0, 100))
	const named = $derived(!!field.refKinds?.length)

	function keep(move: FieldEditorMove = null) {
		if (done) return
		done = true
		oncommit(picked.join(', '), move)
	}
	function drop() {
		if (done) return
		done = true
		oncancel()
	}
	// The double-click that opened the picker ends over it: its second click isn't a pick.
	const opened = Date.now()
	const pick = (id: string) => Date.now() - opened > 300 && toggle(id)
	function toggle(id: string) {
		if (!field.many) {
			picked = picked.includes(id) ? [] : [id]
			return keep()
		}
		picked = picked.includes(id) ? picked.filter((p) => p !== id) : [...picked, id]
	}
	function onkeydown(e: KeyboardEvent) {
		// The table's own keys mustn't see a key the picker used.
		e.stopPropagation()
		if (e.key === 'ArrowDown') at = Math.min(shown.length - 1, at + 1)
		else if (e.key === 'ArrowUp') at = Math.max(0, at - 1)
		else if (e.key === 'Enter') {
			if (shown[at]) toggle(shown[at]!.id)
		} else if (e.key === 'Tab') keep(e.shiftKey ? 'left' : 'right')
		else if (e.key === 'Escape') drop()
		else return
		e.preventDefault()
	}
	// The field takes the keys from the start, and again once the click that opened the picker has finished (its mouseup puts focus back on the cell).
	function focusField(node: HTMLElement) {
		const go = () => node.querySelector('input')?.focus()
		go()
		const frame = requestAnimationFrame(go)
		const later = setTimeout(go, 120)
		return () => {
			cancelAnimationFrame(frame)
			clearTimeout(later)
		}
	}
	$effect(() => {
		void query
		at = 0
	})
</script>

<div class="pw-rel" {@attach clickAway(() => keep())} {onkeydown} role="dialog" aria-label={field.name} tabindex="-1" data-testid="relation-picker">
	<div {@attach focusField} data-testid="relation-search">
		<SearchField bind:value={query} placeholder="Find a page" label="Find a page to link" />
	</div>
	{#if !named}
		<p class="pw-rel-note">Pick the database in Edit property › Related to.</p>
	{:else if shown.length}
		<!-- At most 100 rows are drawn; the field narrows a longer list. -->
		<ul role="listbox" aria-label="Pages" aria-multiselectable={!!field.many} {@attach pointerIntent({ onhover: (row) => (at = Number((row as HTMLElement).dataset.index)), resetOn: () => shown })}>
			{#each shown as h, i (h.id)}
				{@const on = picked.includes(h.id)}
				<!-- svelte-ignore a11y_click_events_have_key_events (the keys are the field's above: ↑ ↓ and Enter) -->
				<li role="option" aria-selected={on} class:at={i === at} data-index={i} onclick={() => pick(h.id)} data-testid="relation-option">
					<span class="pw-rel-tick">{#if on}<ParasolIcon name="lucide:check" class="size-3.5" />{/if}</span>
					<span class="pw-rel-name">{h.name}</span>
				</li>
			{/each}
		</ul>
	{:else}
		<p class="pw-rel-note">{query ? 'No pages match.' : 'No pages yet.'}</p>
	{/if}
	{#if hits.length > shown.length}<p class="pw-rel-note">Showing the first {shown.length}. Type to find the rest.</p>{/if}
	{#if count > 1}<p class="pw-rel-note">Sets {count} values</p>{/if}
</div>

<style>
	.pw-rel {
		display: flex;
		flex-direction: column;
		gap: var(--parasol-space-1);
		width: calc(var(--parasol-space-12) * 5.5);
		max-width: 80vw;
		padding: var(--parasol-space-1);
		border-radius: var(--parasol-radius-6);
		background: var(--popover);
		box-shadow: var(--parasol-elevation-popover-ring);
	}
	ul {
		margin: 0;
		padding: 0;
		list-style: none;
		max-height: calc(var(--parasol-row-h) * 8);
		overflow-y: auto;
	}
	li {
		display: flex;
		align-items: center;
		gap: var(--parasol-space-1-5);
		min-height: var(--parasol-row-h);
		padding-inline: var(--parasol-space-1-5);
		border-radius: var(--parasol-radius-4);
		cursor: pointer;
	}
	li.at {
		background: var(--color-parasol-menu-highlight);
	}
	.pw-rel-tick {
		display: inline-flex;
		flex: none;
		width: var(--parasol-space-4);
	}
	.pw-rel-name {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.pw-rel-note {
		margin: var(--parasol-space-1) var(--parasol-space-1-5);
		color: var(--muted-foreground);
		font-size: var(--parasol-type-caption);
	}
</style>
