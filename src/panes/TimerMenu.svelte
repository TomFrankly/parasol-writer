<!--
  @component
  The writing timer in a note's three-dot menu, on a phone, where the note has no status bar:
  Start, Pause or Resume with the time left, and Stop while a session is going.
-->
<script lang="ts">
	import * as DropdownMenu from '@parasolui/ui/dropdown-menu'
	import { ParasolIcon } from '@parasolui/ui/icon'
	import { formatDuration } from '@parasolui/ui/writing'
	import { statusTimer } from '../lib/blocks/status-timer.svelte'

	const timer = $derived(statusTimer.menu)
</script>

{#if timer}
	{@const state = timer.state}
	<DropdownMenu.Item closeOnSelect={false} onSelect={() => timer.toggle()} data-testid="menu-timer">
		<ParasolIcon name={state === 'running' ? 'lucide:pause' : 'lucide:timer'} />{state === 'running' ? 'Pause Timer' : state === 'paused' ? 'Resume Timer' : 'Start Timer'}
		<span class="ml-auto text-muted-foreground tabular-nums">{formatDuration(state === 'idle' ? timer.duration : timer.remaining)}</span>
	</DropdownMenu.Item>
	{#if state !== 'idle'}
		<DropdownMenu.Item onSelect={() => timer.stop()} data-testid="menu-timer-stop"><ParasolIcon name="lucide:square" />Stop Timer</DropdownMenu.Item>
	{/if}
	<DropdownMenu.Separator />
{/if}
