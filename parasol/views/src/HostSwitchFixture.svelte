<!-- A test app (host-switch.svelte.test.ts): two databases, each with two saved views, one ViewHost
     showing the open database's current view through a $derived, as an app's shell does; `keyed` mounts a new ViewHost for each database. -->
<script lang="ts">
	import ViewHost from './ViewHost.svelte'
	import { MemorySource } from './sources/memory.svelte'
	import { makeView, type Field, type ViewKind } from './core'
	import { persistedViews } from './persisted-views.svelte'

	let { kinds, keyed = false, api }: { kinds: [ViewKind, ViewKind]; keyed?: boolean; api: { go?: (id: string) => void; select?: (db: string, view: string) => void; shown?: string } } = $props()
	const F: Field[] = [
		{ id: 'name', name: 'Name', type: 'text', primary: true },
		{ id: 'when', name: 'When', type: 'date' },
	]
	const db = (id: string) => {
		const source = new MemorySource(structuredClone(F), [{ id: `${id}1`, values: { name: id.toUpperCase(), when: '2026-12-14' } }])
		const saved = persistedViews(`host-switch:${id}`, () => F, () => kinds.map((kind, i) => makeView(F, { id: `${id}${i}`, kind })))
		return { id, source, saved }
	}
	const D = [db('a'), db('b')]
	let open = $state('a')
	// The test's handles on the app (the api object is the test's own, never replaced).
	// svelte-ignore state_referenced_locally
	api.go = (id) => (open = id)
	// svelte-ignore state_referenced_locally
	api.select = (d, v) => D.find((x) => x.id === d)!.saved.select(v)
	const dataset = $derived(D.find((d) => d.id === open)!)
	const shown = $derived(dataset.saved.view)
	$effect(() => {
		api.shown = shown.id
	})
</script>

{#if keyed}
	{#key open}<ViewHost source={dataset.source} view={shown} history="none" />{/key}
{:else}
	<ViewHost source={dataset.source} view={shown} history="none" />
{/if}
