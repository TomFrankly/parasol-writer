<!--
  One tab group of a Block Tree: its page, and its own peek beside it. A group too narrow for a
  side peek beside the page (a thin split) shows the peek over the window instead, as a center peek.
-->
<script lang="ts">
	import type { ShellTip } from '@parasolui/ui/desktop'
	import BlockPage from './BlockPage.svelte'
	import PagePeek from './PagePeek.svelte'

	let { id, group, active, toggle, tip, onside, onadd }: { id: string; group: string; active: boolean; toggle: boolean; tip?: (command: string) => ShellTip; onside?: () => void; onadd?: () => void } = $props()
	let width = $state(0)
	/** The side peek's least width (360) and the room the page keeps (420). */
	const ROOM = 780
</script>

<div class="flex min-h-0 min-w-0 flex-1" bind:clientWidth={width}>
	<BlockPage {id} {active} {toggle} {tip} {onside} {onadd} />
	<PagePeek {group} narrow={width > 0 && width < ROOM} />
</div>
