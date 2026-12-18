<!--
  What "Edit formula" opens on a Block Tree database's property: the kit's formula editor for a
  formula, or a rollup's three choices (the relation it reads through, the related rows' property,
  and what to work out). `dbFormulaEditor` (DbFormulaSnippet.svelte) is every database view's `formulaEditor`.
-->
<script lang="ts">
	import type { Field } from '@parasolui/views/core'
	import { FormulaPropertyEditor } from '@parasolui/formula/views'
	import * as Dialog from '@parasolui/ui/dialog'
	import * as Select from '@parasolui/ui/select'
	import { Button } from '@parasolui/ui/button'
	import { blockTree } from '../../lib/blocks/block-tree.svelte'
	import { ROLLUP_FNS, dbOfKind, rollupFormula, rollupOf, type Rollup } from '../../lib/blocks/db-source.svelte'

	let { field, close }: { field: Field; close: () => void } = $props()
	const db = $derived(blockTree.dbs.ofField(field))
	const source = $derived(db?.source)
	const now = $derived(rollupOf(field))

	// A rollup's choices, kept on Done.
	let pick = $state<Rollup>({ via: '', prop: '', fn: 'show' })
	$effect(() => {
		if (now) pick = { ...now }
	})
	const relations = $derived(source?.fields.filter((f) => f.type === 'ref') ?? [])
	const via = $derived(relations.find((f) => f.id === pick.via))
	const target = $derived(via ? blockTree.dbs.world.source(dbOfKind(via.refKinds?.[0] ?? '') ?? '') : null)
	const theirs = $derived(target?.fields.filter((f) => !f.pageIcon && !f.pageCover) ?? [])
	const prop = $derived(theirs.find((f) => f.id === pick.prop))
	const fn = $derived(ROLLUP_FNS.find((f) => f.id === pick.fn)!)
	function done() {
		source?.setFormula(field.id, rollupFormula(pick))
		close()
	}
</script>

{#if source && now}
	<Dialog.Root open onOpenChange={(o) => !o && close()}>
		<Dialog.Content class="pw-rollup" data-testid="rollup-editor">
			<Dialog.Header>
				<Dialog.Title>Rollup: {field.name}</Dialog.Title>
				<Dialog.Description>Shows a property of the pages a relation links to, or a number worked out from it.</Dialog.Description>
			</Dialog.Header>
			<div class="pw-rollup-rows">
				<span id="pw-rollup-via">Relation</span>
				<Select.Root type="single" value={pick.via} onValueChange={(v) => (pick = { ...pick, via: v, prop: '' })}>
					<Select.Trigger class="w-full" aria-labelledby="pw-rollup-via" data-testid="rollup-relation">{via?.name ?? (relations.length ? 'Pick a relation' : 'No relations yet')}</Select.Trigger>
					<Select.Content>
						{#each relations as f (f.id)}<Select.Item value={f.id}>{f.name}</Select.Item>{/each}
					</Select.Content>
				</Select.Root>
				<span id="pw-rollup-prop">Property</span>
				<Select.Root type="single" value={pick.prop} onValueChange={(v) => (pick = { ...pick, prop: v })} disabled={!via}>
					<Select.Trigger class="w-full" aria-labelledby="pw-rollup-prop" data-testid="rollup-property">{prop?.name ?? 'Pick a property'}</Select.Trigger>
					<Select.Content>
						{#each theirs as f (f.id)}<Select.Item value={f.id}>{f.name}</Select.Item>{/each}
					</Select.Content>
				</Select.Root>
				<span id="pw-rollup-fn">Calculate</span>
				<Select.Root type="single" value={pick.fn} onValueChange={(v) => (pick = { ...pick, fn: v as Rollup['fn'] })}>
					<Select.Trigger class="w-full" aria-labelledby="pw-rollup-fn" data-testid="rollup-calculate">{fn.label}</Select.Trigger>
					<Select.Content>
						{#each ROLLUP_FNS as f (f.id)}<Select.Item value={f.id}>{f.label}</Select.Item>{/each}
					</Select.Content>
				</Select.Root>
			</div>
			<Dialog.Footer>
				<Button variant="outline" onclick={close}>Cancel</Button>
				<Button onclick={done} disabled={!via} data-testid="rollup-done">Done</Button>
			</Dialog.Footer>
		</Dialog.Content>
	</Dialog.Root>
{:else if source}
	<FormulaPropertyEditor {source} {field} {close} />
{/if}

<style>
	.pw-rollup-rows {
		display: grid;
		grid-template-columns: max-content minmax(0, 1fr);
		align-items: center;
		gap: var(--parasol-space-2) var(--parasol-space-3);
	}
	.pw-rollup-rows > span {
		color: var(--muted-foreground);
	}
</style>
