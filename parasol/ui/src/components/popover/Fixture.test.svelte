<script lang="ts">
	import * as Popover from './index'
	let { title = false, label }: { title?: boolean; label?: string } = $props()
</script>

<Popover.Root open>
	<Popover.Trigger>Filter</Popover.Trigger>
	<Popover.Content aria-label={label}>
		{#if title}<Popover.Title>Sort by</Popover.Title>{/if}
		<button>Name</button>
	</Popover.Content>
</Popover.Root>
