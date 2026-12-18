<script lang="ts">
	import type { FormulaValue } from '../types'
	import FormulaValueText from './FormulaValueText.svelte'
	import { formulaExampleKind } from './exampleValue'

	let { value }: { value: FormulaValue } = $props()

	const kind = $derived(formulaExampleKind(value))
</script>

{#if kind === 'text'}
	<div class="rich">
		<FormulaValueText {value} delimitLists={value.type === 'list'} docLinks />
	</div>
{/if}

<style>
	.rich {
		font-family: var(--formula-font-mono, 'Space Mono', ui-monospace, monospace);
		font-size: 1em;
		line-height: 1.45;
	}
</style>
