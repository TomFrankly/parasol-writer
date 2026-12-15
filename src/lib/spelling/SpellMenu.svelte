<!--
  The menu for a misspelled word, where it was right-clicked: what it might be (pick one to put it
  in), Add to Dictionary, Ignore, and Spelling Settings. The editor's spelling extension opens it
  by setting `speller.menu`.
-->
<script lang="ts">
	import * as ContextMenu from '@parasolui/ui/context-menu'
	import type { ContextMenuOpen } from '@parasolui/ui/context-menu'
	import * as DropdownMenu from '@parasolui/ui/dropdown-menu'
	import { ParasolIcon } from '@parasolui/ui/icon'
	import type { Speller } from './speller.svelte'

	let { speller, onsettings }: { speller: Speller; onsettings: () => void } = $props()

	let suggestions = $state<string[] | null>(null)
	const at = $derived<ContextMenuOpen | null>(speller.menu ? { at: { x: speller.menu.x, y: speller.menu.y }, value: speller.menu.word } : null)
	$effect(() => {
		const m = speller.menu
		suggestions = null
		if (!m) return
		let live = true
		void speller.suggest(m.word).then((s) => live && (suggestions = s))
		return () => (live = false)
	})

	function replace(word: string) {
		const m = speller.menu
		if (!m || m.view.isDestroyed) return
		// Only if the word is still there (the note didn't change under the menu).
		if (m.view.state.doc.textBetween(m.from, m.to) !== m.word) return
		m.view.dispatch(m.view.state.tr.insertText(word, m.from, m.to))
		m.view.focus()
	}
</script>

<ContextMenu.Root onOpenChange={(open) => !open && (speller.menu = null)}>
	<ContextMenu.Open {at} />
	<ContextMenu.Content class="min-w-48" data-testid="spell-menu">
		{#if speller.menu}
			{@const word = speller.menu.word}
			{#if suggestions === null}
				<DropdownMenu.Item disabled>Looking up…</DropdownMenu.Item>
			{:else if suggestions.length}
				{#each suggestions as s (s)}
					<DropdownMenu.Item onSelect={() => replace(s)} data-testid="spell-suggestion"><span class="font-medium">{s}</span></DropdownMenu.Item>
				{/each}
			{:else}
				<DropdownMenu.Item disabled>No suggestions</DropdownMenu.Item>
			{/if}
			<DropdownMenu.Separator />
			<DropdownMenu.Item onSelect={() => speller.add(word)} data-testid="spell-add"><ParasolIcon name="lucide:book-plus" />Add to Dictionary</DropdownMenu.Item>
			<DropdownMenu.Item onSelect={() => speller.ignore(word)} data-testid="spell-ignore"><ParasolIcon name="lucide:eye-off" />Ignore</DropdownMenu.Item>
			<DropdownMenu.Separator />
			<DropdownMenu.Item onSelect={onsettings}><ParasolIcon name="lucide:settings" />Spelling Settings…</DropdownMenu.Item>
		{/if}
	</ContextMenu.Content>
</ContextMenu.Root>
