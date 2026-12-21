<!-- A phone screen's Back: a chevron and the name of the screen it goes to. -->
<script lang="ts">
	import { Button } from '@parasolui/ui/button'
	import { ParasolIcon } from '@parasolui/ui/icon'

	let { to, onclick, testid = 'phone-back', inert = false }: { /** The screen it goes to, by name. */ to: string; onclick?: () => void; testid?: string; /** Drawn, not pressed (a screen's copy). */ inert?: boolean } = $props()
</script>

<Button variant="ghost" size="sm" class="pw-phone-back" aria-label="Back to {to}" {onclick} tabindex={inert ? -1 : undefined} data-testid={testid}>
	<ParasolIcon name="lucide:chevron-left" class="size-5" /><span class="pw-phone-back-to">{to}</span>
</Button>

<style>
	:global(.pw-phone-back) {
		/* It keeps its name whole beside a note's breadcrumb, which gives way first; a long folder name is cut at 40% of the bar. */
		flex: none;
		max-width: 40%;
		gap: 0;
		padding-inline: var(--parasol-space-1) var(--parasol-space-2);
		color: var(--foreground-strong);
		font-size: var(--parasol-type-body);
	}
	.pw-phone-back-to {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
</style>
