<!--
  A relation's picker, opened by a click on the value: the pages it links to now, then the related
  database's other pages to link, with a field to find one by name. A linked page's name opens it
  (⌘-click: a new tab); the button at its end unlinks it. A page below links with a click. It
  floats over the value, as the kit's own pickers. ↑ ↓ move, Enter opens a linked page or links
  another, Esc keeps what was there; a press outside (or Tab) keeps the changes. A relation limited
  to one page keeps the page picked and closes.
-->
<script lang="ts">
	import { untrack } from 'svelte'
	import { Button } from '@parasolui/ui/button'
	import { ParasolIcon } from '@parasolui/ui/icon'
	import { SearchField, shellTooltip } from '@parasolui/ui/desktop'
	import { clickAway, pointerIntent } from '@parasolui/ui/pointer'
	import { refInfo, refResolver } from '@parasolui/views/core'
	import type { FieldEditorMove, FieldEditorProps } from '@parasolui/views'
	import { blockTree } from '../../lib/blocks/block-tree.svelte'
	import { refParts } from '../../lib/blocks/db-source.svelte'

	let { field, value, seed = null, count = 1, oncommit, oncancel }: FieldEditorProps = $props()

	let picked = $state<string[]>(untrack(() => (Array.isArray(value) ? value.map(String) : typeof value === 'string' && value ? [value] : [])))
	let query = $state(untrack(() => seed ?? ''))
	let at = $state(0)
	let done = false
	const q = $derived(query.trim().toLowerCase())
	/** The linked pages (those the search matches), then the others it finds. */
	const linked = $derived(picked.map((id) => ({ id, name: refInfo(id)?.name || 'Untitled', gone: !!refInfo(id)?.gone })).filter((l) => !q || l.name.toLowerCase().includes(q)))
	const hits = $derived((refResolver()?.search?.(query, field.refKinds) ?? []).filter((h) => !picked.includes(h.id)))
	const others = $derived(hits.slice(0, 100))
	const rows = $derived([...linked.map((l) => ({ ...l, on: true })), ...others.map((o) => ({ id: o.id, name: o.name, gone: false, on: false }))])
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
	// The click that opened the picker can end over it: that one isn't a pick.
	const opened = Date.now()
	const fresh = () => Date.now() - opened < 300
	function link(id: string) {
		if (fresh()) return
		picked = field.many ? [...picked, id] : [id]
		if (!field.many) keep()
	}
	function unlink(id: string) {
		picked = picked.filter((p) => p !== id)
	}
	/** Opens a linked page: the changes are kept first. A peek, or a new tab with ⌘. */
	function open(id: string, e?: { metaKey: boolean; ctrlKey: boolean }) {
		if (fresh()) return
		const to = refParts(id)
		keep()
		if (!to) return
		if (e?.metaKey || e?.ctrlKey) blockTree.goRow(to.db, to.row, { newTab: true })
		else blockTree.openRow(to.db, to.row)
	}
	function onkeydown(e: KeyboardEvent) {
		// The table's own keys mustn't see a key the picker used.
		e.stopPropagation()
		const row = rows[at]
		if (e.key === 'ArrowDown') at = Math.min(rows.length - 1, at + 1)
		else if (e.key === 'ArrowUp') at = Math.max(0, at - 1)
		else if (e.key === 'Enter') {
			if (e.target instanceof HTMLButtonElement) return // a button's own press
			if (row?.on) open(row.id, e)
			else if (row) link(row.id)
		} else if (e.key === 'Backspace' && !query && row?.on) unlink(row.id)
		else if (e.key === 'Tab') keep(e.shiftKey ? 'left' : 'right')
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
	{:else if rows.length}
		<!-- At most 100 unlinked rows are drawn; the field narrows a longer list. -->
		<div class="pw-rel-rows" {@attach pointerIntent({ onhover: (row) => (at = Number(row.dataset.index)), rows: '[data-index]', resetOn: () => rows })}>
			{#if linked.length}
				<!-- The linked pages: each a link to its page with a button to unlink it, so a list, not a listbox. -->
				<p class="pw-rel-head" id="pw-rel-linked">Linked</p>
				<ul aria-labelledby="pw-rel-linked">
					{#each linked as r, i (r.id)}
						<li class="pw-rel-row" class:at={i === at} class:gone={r.gone} data-index={i}>
							<!-- button-ok: a row of the picker's list, drawn as its other rows are -->
							<button type="button" class="pw-rel-open parasol-focus-inset" tabindex={-1} onclick={(e) => open(r.id, e)} data-testid="relation-linked">
								<ParasolIcon name="lucide:arrow-up-right" class="size-3.5 shrink-0 opacity-60" />
								<span class="pw-rel-name">{r.name}</span>
							</button>
							<Button variant="ghost" size="icon-xs" tabindex={-1} aria-label="Unlink {r.name}" onclick={() => unlink(r.id)} data-testid="relation-unlink" {@attach shellTooltip('Unlink')}><ParasolIcon name="lucide:minus" /></Button>
						</li>
					{/each}
				</ul>
			{/if}
			{#if others.length}
				<!-- At most 100 rows are drawn; the field narrows a longer list. -->
				<p class="pw-rel-head" id="pw-rel-others">Link another page</p>
				<ul role="listbox" aria-labelledby="pw-rel-others">
					{#each others as r, k (r.id)}
						{@const i = linked.length + k}
						<!-- svelte-ignore a11y_click_events_have_key_events (the keys are the field's above: ↑ ↓ and Enter) -->
						<li role="option" aria-selected="false" class="pw-rel-row pw-rel-add" class:at={i === at} data-index={i} onclick={() => link(r.id)} data-testid="relation-option">
							<ParasolIcon name="lucide:plus" class="size-3.5 shrink-0 opacity-60" />
							<span class="pw-rel-name">{r.name}</span>
						</li>
					{/each}
				</ul>
			{/if}
		</div>
	{:else}
		<p class="pw-rel-note">{query ? 'No pages match.' : 'No pages yet.'}</p>
	{/if}
	{#if hits.length > others.length}<p class="pw-rel-note">Showing the first {others.length}. Type to find the rest.</p>{/if}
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
	.pw-rel-rows {
		max-height: calc(var(--parasol-row-h) * 11);
		overflow-y: auto;
	}
	ul {
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.pw-rel-row {
		display: flex;
		align-items: center;
		gap: var(--parasol-space-1);
		min-height: var(--parasol-row-h);
		padding-inline-end: var(--parasol-space-1);
		border-radius: var(--parasol-radius-4);
	}
	.pw-rel-add,
	.pw-rel-open {
		display: flex;
		flex: 1;
		align-items: center;
		gap: var(--parasol-space-1-5);
		min-width: 0;
		padding-inline-start: var(--parasol-space-1-5);
		cursor: pointer;
	}
	.pw-rel-open {
		align-self: stretch;
		border: 0;
		background: none;
		color: inherit;
		font: inherit;
		text-align: start;
	}
	.pw-rel-row.at {
		background: var(--color-parasol-menu-highlight);
	}
	.gone .pw-rel-name {
		color: var(--muted-foreground);
		text-decoration: line-through;
	}
	.pw-rel-head {
		margin: 0;
		padding: var(--parasol-space-1) var(--parasol-space-1-5) 0;
		color: var(--muted-foreground);
		font-size: var(--parasol-type-caption);
	}
	.pw-rel-name {
		flex: 1;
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
