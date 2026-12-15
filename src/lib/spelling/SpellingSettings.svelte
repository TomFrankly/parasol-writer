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

	const s = appSettings.current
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
	$effect(() => {
		const words = speller.custom.current
		untrack(() => {
			if (JSON.stringify(words) !== JSON.stringify(wordsIn())) source.load(rowsOf(words), fields)
		})
	})
</script>

<SettingRow label="Check spelling" description="A red underline under words the dictionary doesn’t know. Right-click one for suggestions.">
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
	<h2 class="pw-words-heading" id="pw-words-heading">Your Dictionary</h2>
	<p class="pw-words-note">Words you added. They’re never underlined, in any language.</p>
	<div class="pw-words-table" data-testid="custom-words">
		<ViewHost {source} {view} toolbar="compact" newRow="top" newLabel="New word" searchPlaceholder="Find words" />
	</div>
</section>

<style>
	.pw-words {
		display: flex;
		flex-direction: column;
		gap: var(--parasol-space-1);
		margin-top: var(--parasol-space-6);
	}
	.pw-words-heading {
		margin: 0;
		font-size: var(--parasol-type-caption);
		font-weight: var(--parasol-font-weight-semibold);
		color: var(--subtle-foreground);
	}
	.pw-words-note {
		margin: 0;
		font-size: var(--parasol-type-caption);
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
