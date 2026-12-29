<!-- The monitor button in a page's bar while CRT Mode is on: its settings, beside the page so each change shows as it's made. -->
<script lang="ts">
	import { Button } from '@parasolui/ui/button'
	import { shellTooltip } from '@parasolui/ui/desktop'
	import { ParasolIcon } from '@parasolui/ui/icon'
	import * as Popover from '@parasolui/ui/popover'
</script>

<Popover.Root>
	<Popover.Trigger>
		{#snippet child({ props })}
			<Button {...props} variant="ghost" size="icon-sm" aria-label="CRT Mode Options" data-testid="crt-options" {@attach shellTooltip('CRT Mode Options')}><ParasolIcon name="lucide:monitor" class="size-4" /></Button>
		{/snippet}
	</Popover.Trigger>
	<Popover.Content side="bottom" align="end" class="max-h-[min(40rem,80vh)] w-96 overflow-x-hidden overflow-y-auto" aria-label="CRT Mode Options" data-testid="crt-popover">
		{#await import('./CrtSettings.svelte') then { default: CrtSettings }}<CrtSettings />{/await}
	</Popover.Content>
</Popover.Root>
