<!--
  Every Block Tree database view's `formulaEditor` (ViewHost, and the database blocks' host): DbFormula for the property.
  DbFormula loads when a formula is first edited: with it comes the formula editor, which no page needs to draw.
-->
<script lang="ts" module>
	import type { Field } from '@parasolui/views/core'
	export { dbFormulaEditor }
</script>

{#snippet dbFormulaEditor(p: { field: Field; close: () => void })}
	{#await import('./DbFormula.svelte') then { default: DbFormula }}<DbFormula field={p.field} close={p.close} />{/await}
{/snippet}
