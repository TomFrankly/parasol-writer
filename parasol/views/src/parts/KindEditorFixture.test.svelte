<!-- A field kind's editor, for tests: five numbers to pick from and Cancel. It notes what it was opened with. -->
<script lang="ts" module>
	export const opened: { field: string; value: unknown; seed?: string | null; count?: number; rows?: string[] }[] = []
</script>

<script lang="ts">
	import { untrack } from 'svelte'
	import type { FieldEditorProps } from './field-kinds'

	let { field, value, seed, count, rows, oncommit, oncancel }: FieldEditorProps = $props()
	untrack(() => opened.push({ field: field.id, value, seed, count, rows }))
</script>

<div class="kind-editor" role="group" aria-label="{field.name} picker" data-testid="kind-editor">
	{#each [1, 2, 3, 4, 5] as n (n)}
		<button type="button" data-testid="kind-pick-{n}" onclick={() => oncommit(String(n), null)}>{n}</button>
	{/each}
	<button type="button" data-testid="kind-cancel" onclick={() => oncancel()}>Cancel</button>
</div>
