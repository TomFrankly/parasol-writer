<!--
  A plain page: a PageHeader over the page's content, here an EmptyState. Replace the EmptyState
  with the page's own content; keep it for when there's nothing to show yet.
-->
<script lang="ts">
	import { PageHeader, EmptyState } from '@parasolui/ui/desktop'
	import { Button } from '@parasolui/ui/button'
	import type { IconName } from '@parasolui/ui/icon'
	import { toaster } from './toaster'

	let {
		title,
		icon,
		emptyTitle,
		empty,
		onmenu,
	}: {
		title: string
		icon: IconName
		/** The EmptyState's title and line of help. */
		emptyTitle: string
		empty: string
		/** Opens the sidebar's drawer: given on a phone only, where it shows the menu button before the title. */
		onmenu?: () => void
	} = $props()
</script>

<PageHeader {title} {onmenu} />
<EmptyState {icon} title={emptyTitle} description={empty}>
	{#snippet actions()}
		<Button variant="outline" onclick={() => toaster.success('It works', { description: 'A toast from the starter.' })}>Show a toast</Button>
	{/snippet}
</EmptyState>
