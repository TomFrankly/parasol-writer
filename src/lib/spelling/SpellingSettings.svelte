<!--
  Settings › Spelling: spell check on or off, the dictionary's language, and your own words (the
  ones you added with Add to Dictionary) as a table from the data views, where a word is added,
  corrected or deleted as any row is.
-->
<script lang="ts">
	import { SettingRow } from '@parasolui/ui/desktop'
	import { Switch } from '@parasolui/ui/switch'
	import * as Select from '@parasolui/ui/select'
	import { MemorySource, ViewHost } from '@parasolui/views'
	import { makeView, type Field } from '@parasolui/views/core'
	import { untrack } from 'svelte'
	import { appSettings } from '../app-settings.svelte'
	import { DICTIONARIES, speller } from './speller.svelte'
	import { Button } from '@parasolui/ui/button'
	import * as Dialog from '@parasolui/ui/dialog'
	import { ParasolIcon } from '@parasolui/ui/icon'
	import WordListEditor from './WordListEditor.svelte'
	import { keyboardSpells } from './spell-extension'

	const s = appSettings.current
	/** A touch screen: the keyboard checks spelling and autocorrects, so Writer's checker steps aside (spell-extension.ts). */
	const touch = keyboardSpells()
	const WORD = 'word'
	const fields: Field[] = [{ id: WORD, name: 'Word', type: 'text', primary: true }]
	const rowsOf = (words: string[]) => words.map((w, i) => ({ id: `w${i}`, values: { [WORD]: w } }))
	const source = new MemorySource(fields, rowsOf(speller.custom.current))
	source.can = { ...source.can, editFields: false, moveRows: false }
	const view = $state(makeView(fields, { name: 'Words', sorts: [{ field: WORD, dir: 'asc' }] }))

	/** The table's words, as the dictionary keeps them: trimmed, one of each. */
	const wordsIn = () => {
		const seen = new Set<string>()
		const out: string[] = []
		for (const r of source.data) {
			const w = String(r.values[WORD] ?? '').trim()
			if (!w || seen.has(w.toLowerCase())) continue
			seen.add(w.toLowerCase())
			out.push(w)
		}
		return out.sort((a, b) => a.localeCompare(b))
	}
	// The table was edited: the dictionary takes it. Added elsewhere (the editor's menu): the table does.
	$effect(() =>
		source.subscribe((c) => {
			if (c.outside) return
			speller.custom.current = wordsIn()
			speller.changed()
		}),
	)
	// Import Words: a list pasted or typed one to a line (commas and spaces split words too).
	let importing = $state(false)
	let list = $state('')
	const listed = $derived([...new Set(list.split(/[\s,;]+/).map((w) => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '')).filter(Boolean))])
	const fresh = $derived(listed.filter((w) => !speller.custom.current.some((c) => c.toLowerCase() === w.toLowerCase())))
	function openImport() {
		list = ''
		importing = true
	}
	function importWords() {
		if (!fresh.length) return
		speller.addAll(fresh)
		importing = false
	}

	$effect(() => {
		const words = speller.custom.current
		untrack(() => {
			if (JSON.stringify(words) !== JSON.stringify(wordsIn())) source.load(rowsOf(words), fields)
		})
	})
</script>

<SettingRow label="Check spelling" description="A red underline under words the dictionary doesn’t know. Right-click one for suggestions." disabled={touch} reason="On a touch screen, your keyboard checks spelling and corrects words as you type.">
	<Switch bind:checked={s.spellcheck} onCheckedChange={() => speller.changed()} aria-label="Check spelling" data-testid="settings-spellcheck" />
</SettingRow>
<SettingRow label="Dictionary" description="The language words are checked in.">
	<Select.Root type="single" value={s.dictionary} onValueChange={(v) => v && ((s.dictionary = v), speller.changed())}>
		<Select.Trigger size="sm" aria-label="Dictionary" data-testid="settings-dictionary">{DICTIONARIES.find((d) => d.id === s.dictionary)?.label ?? s.dictionary}</Select.Trigger>
		<Select.Content align="end">
			{#each DICTIONARIES as d (d.id)}<Select.Item value={d.id} label={d.label} />{/each}
		</Select.Content>
	</Select.Root>
</SettingRow>
<section class="pw-words" aria-labelledby="pw-words-heading">
	<div class="pw-words-head">
		<div class="pw-words-text">
			<h2 class="pw-words-heading" id="pw-words-heading">Your Dictionary</h2>
			<p class="pw-words-note">Words you added. They’re never underlined, in any language.</p>
		</div>
		<Button variant="outline" size="sm" onclick={openImport} data-testid="words-import"><ParasolIcon name="lucide:list-plus" class="size-4" />Import Words…</Button>
	</div>
	<div class="pw-words-table" data-testid="custom-words">
		<ViewHost {source} {view} toolbar="compact" newRow="top" newLabel="New word" searchPlaceholder="Find words" />
	</div>
</section>

<Dialog.Root bind:open={importing}>
	<Dialog.Content look="surface" size="sm" data-testid="words-import-dialog">
		<Dialog.Header>
			<Dialog.Title>Import Words</Dialog.Title>
			<Dialog.Description>Paste or type words, one on each line.</Dialog.Description>
		</Dialog.Header>
		<Dialog.Body>
			{#if importing}<WordListEditor bind:value={list} label="Words to import" placeholder="One word on each line" onsubmit={importWords} data-testid="words-import-text" />{/if}
			<p class="pw-words-count" aria-live="polite">{fresh.length ? `${fresh.length} new ${fresh.length === 1 ? 'word' : 'words'}` : listed.length ? 'Already in your dictionary' : ''}</p>
		</Dialog.Body>
		<Dialog.Footer>
			<Dialog.Cancel>Cancel</Dialog.Cancel>
			<Button disabled={!fresh.length} onclick={importWords} data-testid="words-import-go">{fresh.length > 1 ? `Add ${fresh.length} Words` : 'Add Word'}</Button>
		</Dialog.Footer>
	</Dialog.Content>
</Dialog.Root>

<style>
	.pw-words-head {
		display: flex;
		align-items: flex-end;
		gap: var(--parasol-space-3);
	}
	.pw-words-text {
		display: flex;
		flex: 1;
		flex-direction: column;
		gap: var(--parasol-space-1);
		min-width: 0;
	}
	.pw-words-count {
		min-height: 1lh;
		margin: var(--parasol-space-2) 0 0;
		font-size: var(--parasol-type-label);
		color: var(--muted-foreground);
	}
	.pw-words {
		display: flex;
		flex-direction: column;
		gap: var(--parasol-space-1);
		margin-top: var(--parasol-space-6);
	}
	/* Named as a setting row is (the table is its control, under it), not as a page's section. */
	.pw-words-heading {
		margin: 0;
		font-size: var(--parasol-type-body);
		font-weight: var(--parasol-font-weight-medium);
		color: var(--foreground);
	}
	.pw-words-note {
		margin: 0;
		font-size: var(--parasol-type-label);
		color: var(--muted-foreground);
	}
	.pw-words-table {
		height: calc(var(--parasol-space-12) * 7);
		margin-top: var(--parasol-space-2);
		border: 1px solid var(--border);
		border-radius: var(--parasol-radius-8);
		overflow: hidden;
	}
</style>
