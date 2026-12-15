<!-- A CellEditor that goes as soon as it keeps an edit, as a row page's property does, its field
     written anew as a source's write gives it: for choice-close.svelte.test.ts. -->
<script lang="ts">
	import { untrack } from 'svelte'
	import CellEditor from './CellEditor.svelte'
	import type { Field, Value } from '../core/model'

	let { field: start, value = null }: { field: Field; value?: Value } = $props()
	let field = $state(untrack(() => start))
	let open = $state(true)
	let kept = $state<string | null>(null)
</script>

{#if open}
	<CellEditor {field} {value} oncommit={(t) => ((kept = t), (field = { ...field }), (open = false))} oncancel={() => (open = false)} />
{/if}
<p data-testid="kept">{kept ?? ''}</p>
