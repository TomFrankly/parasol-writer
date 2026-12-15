<!--
  The open note's headings (the kit's PageOutline). A heading's name goes to it; its arrow zooms the
  page into its section (the heading and what's under it), with a path bar above the page to zoom
  back out.
-->
<script lang="ts">
	import { tick } from 'svelte'
	import { PageOutline } from '@parasolui/views'
	import { EmptyState } from '@parasolui/ui/desktop'
	import type { PluginApp } from '../../lib/plugins/plugin.svelte'
	import { headingsOf, pathTo, shownHeading } from './headings'

	let { app }: { app: PluginApp } = $props()

	const heads = $derived(headingsOf(app.page))
	const active = $derived(shownHeading(heads, app.section))

	async function jump(i: number) {
		app.section = []
		app.showPage()
		await tick()
		requestAnimationFrame(() => app.editor?.reveal({ block: heads[i].at }))
	}
	function drill(i: number) {
		app.section = i < 0 ? [] : pathTo(heads, i)
		app.showPage()
	}
</script>

{#if app.session}
	<PageOutline headings={heads} {active} onjump={(i) => void jump(i)} ondrill={drill} empty="Headings in this note show here." data-testid="headings" />
{:else}
	<EmptyState icon="lucide:list" title="No note selected" />
{/if}
