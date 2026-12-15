<!--
  A field's formula: a template that names other fields in braces ({Area} · {Feature}). When some
  rows have a typed value in that field, it asks whether those stay (typed beats the formula) or
  the formula replaces them, which is the one-step answer to "get rid of my typed captions".
-->
<script lang="ts">
	import * as Dialog from '@parasolui/ui/dialog'
	import { Button } from '@parasolui/ui/button'
	import { Input } from '@parasolui/ui/input'
	import type { ViewModel } from './view-model.svelte'

	let {
		vm,
		container = null,
	}: {
		vm: ViewModel
		/** Draws the dialog inside this element instead of over the window (ViewHost's `container`). */
		container?: HTMLElement | null
	} = $props()

	const f = $derived(vm.formulaFor ? vm.field(vm.formulaFor) : undefined)
	/** Rows with a typed value in this field (a value or a blank on purpose). */
	const typed = $derived(f ? vm.source.rows.filter((r) => vm.cell(r, f.id).origin === 'typed').length : 0)
	let text = $state('')
	let keep = $state<'keep' | 'replace'>('keep')
	let input = $state<HTMLInputElement | null>(null)

	$effect(() => {
		if (!f) return
		text = f.formula ?? ''
		keep = 'keep'
	})

	const others = $derived(f ? vm.source.fields.filter((x) => x.id !== f.id && x.type !== 'image') : [])

	function insert(name: string) {
		const el = input
		const token = `{${name}}`
		if (!el) return (text += token)
		const a = el.selectionStart ?? text.length
		const b = el.selectionEnd ?? text.length
		text = text.slice(0, a) + token + text.slice(b)
		queueMicrotask(() => {
			el.focus()
			el.setSelectionRange(a + token.length, a + token.length)
		})
	}

	function save() {
		if (!f) return
		vm.source.setFormula?.(f.id, text.trim() || undefined, keep)
		vm.tell(text.trim() ? (keep === 'replace' && typed ? `Formula set; ${typed} typed values replaced` : 'Formula set') : 'Formula removed')
		vm.formulaFor = null
	}
</script>

<Dialog.Root open={!!f} onOpenChange={(o) => !o && (vm.formulaFor = null)}>
	<Dialog.Content look="surface" size="md" growCard={false} {container} data-testid="formula-dialog">
		{#if f}
			<Dialog.Header>
				<Dialog.Title>{f.formula ? 'Edit the formula' : 'Fill from a formula'}: {f.name}</Dialog.Title>
				<Dialog.Description>Name other properties in braces. Empty removes the formula.</Dialog.Description>
			</Dialog.Header>
			<Dialog.Body>
				<Input bind:ref={input} class="font-mono text-label" bind:value={text} placeholder={'{Area} · {Feature}'} aria-label="Formula" data-testid="formula-input" onkeydown={(e) => e.key === 'Enter' && (e.preventDefault(), save())} />
				<div class="dv-tokens">
					{#each others as o (o.id)}
						<Button variant="secondary" size="xs" class="rounded-full font-normal text-caption" onclick={() => insert(o.name)}>{o.name}</Button>
					{/each}
				</div>
				{#if typed}
					<fieldset class="dv-keep">
						<legend class="font-medium">{typed === 1 ? 'A row has' : `${typed} rows have`} a typed value here</legend>
						<label><input type="radio" name="keep" value="keep" bind:group={keep} /> Keep typed values (they beat the formula)</label>
						<label><input type="radio" name="keep" value="replace" bind:group={keep} data-testid="formula-replace" /> Replace them with the formula</label>
					</fieldset>
				{/if}
			</Dialog.Body>
			<Dialog.Footer>
				<Dialog.Cancel>Cancel</Dialog.Cancel>
				<Dialog.Action onclick={save} data-testid="formula-save">Save</Dialog.Action>
			</Dialog.Footer>
		{/if}
	</Dialog.Content>
</Dialog.Root>

<style>
	.dv-tokens {
		display: flex;
		flex-wrap: wrap;
		gap: var(--parasol-space-1);
		margin-top: var(--parasol-space-2);
	}
	.dv-keep {
		display: flex;
		flex-direction: column;
		gap: var(--parasol-space-1-5);
		margin: var(--parasol-space-4) 0 0;
		padding: var(--parasol-space-2-5) var(--parasol-space-3);
		border: 1px solid var(--border);
		border-radius: var(--parasol-radius-8);
		font-size: var(--parasol-type-label);
	}
	.dv-keep legend {
		padding: 0 var(--parasol-space-1);
	}
	.dv-keep label {
		display: flex;
		align-items: center;
		gap: var(--parasol-space-2);
	}
</style>
