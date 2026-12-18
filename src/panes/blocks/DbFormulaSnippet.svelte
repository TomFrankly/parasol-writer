<!-- Every Block Tree database view's `formulaEditor` (ViewHost, and the database blocks' host): DbFormula for the property. -->
<script lang="ts" module>
	import type { Field } from '@parasolui/views/core'
	import DbFormula from './DbFormula.svelte'
	export { dbFormulaEditor }
</script>

{#snippet dbFormulaEditor(p: { field: Field; close: () => void })}
	<DbFormula field={p.field} close={p.close} />
{/snippet}
