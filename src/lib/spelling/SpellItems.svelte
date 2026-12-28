<!--
  A misspelled word's rows at the top of the page's right-click menu: what it might be (pick one to
  put it in), Add to Dictionary, Ignore Spelling, and Spelling Settings. The spelling extension
  gives them to the editor's own menu (`contextItems`), so a right-click has one menu.
-->
<script lang="ts">
	import * as ContextMenu from '@parasolui/ui/context-menu'
	import { ParasolIcon } from '@parasolui/ui/icon'
	import type { EditorView } from 'prosemirror-view'
	import type { Speller } from './speller.svelte'

	let {
		speller,
		view,
		word,
		from,
		to,
		suggestions,
		choose,
	}: {
		speller: Speller
		view: EditorView
		word: string
		from: number
		to: number
		suggestions: Promise<string[]>
		/** Closes the menu, then runs the action with the page focused. */
		choose: (run: () => void) => () => void
	} = $props()

	/** Only if the word is still there (the note didn't change under the menu). */
	function replace(s: string) {
		if (view.isDestroyed || to > view.state.doc.content.size || view.state.doc.textBetween(from, to) !== before) return
		view.dispatch(view.state.tr.insertText(s, from, to))
	}
	/** The text as it was written (a curly apostrophe isn't in `word`). */
	// svelte-ignore state_referenced_locally
	const before = view.state.doc.textBetween(from, to)
</script>

{#await suggestions}
	<ContextMenu.Item disabled>Looking up…</ContextMenu.Item>
{:then found}
	{#each found as s (s)}
		<ContextMenu.Item onSelect={choose(() => replace(s))} data-testid="spell-suggestion"><span class="font-medium">{s}</span></ContextMenu.Item>
	{:else}
		<ContextMenu.Item disabled>No suggestions</ContextMenu.Item>
	{/each}
{:catch}
	<ContextMenu.Item disabled>No suggestions</ContextMenu.Item>
{/await}
<ContextMenu.Separator />
<ContextMenu.Item onSelect={choose(() => speller.add(word))} data-testid="spell-add"><ParasolIcon name="lucide:book-plus" />Add to Dictionary</ContextMenu.Item>
<ContextMenu.Item onSelect={choose(() => speller.ignore(word))} data-testid="spell-ignore"><ParasolIcon name="lucide:eye-off" />Ignore Spelling</ContextMenu.Item>
<ContextMenu.Item onSelect={choose(() => speller.openSettings?.())} data-testid="spell-settings"><ParasolIcon name="lucide:settings" />Spelling Settings…</ContextMenu.Item>
