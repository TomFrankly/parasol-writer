<!--
  The writing timer in the side pane: the dial to set a length and Start; while it runs, the time
  left with Pause (Resume) and Stop. Under it, this note's finished sessions.
-->
<script lang="ts">
	import { Button } from '@parasolui/ui/button'
	import { ParasolIcon } from '@parasolui/ui/icon'
	import { TimerDial, sessionText, sessionsSummary } from '@parasolui/ui/writing'
	import type { PluginApp } from '../../lib/plugins/plugin.svelte'
	import { sessionLog } from './timer'

	let { app }: { app: PluginApp } = $props()
	const timer = $derived(app.timer)
	const sessions = $derived(app.note ? sessionLog.of(app.note.id) : [])
</script>

<div class="pw-timer" data-testid="timer-tab">
	{#if timer.state === 'idle'}
		<TimerDial
			bind:seconds={() => timer.duration, (s) => timer.setDuration(s)}
			bind:sound={() => timer.sound, (on) => timer.setSound(!!on)}
			onstart={(s) => timer.start(s)}
			label="Timer length"
			data-testid="timer-tab-dial"
		/>
	{:else}
		<TimerDial seconds={timer.remaining} readonly label="Time left" data-testid="timer-tab-dial" />
		<div class="pw-timer-actions">
			{#if timer.state === 'running'}
				<Button size="sm" variant="outline" onclick={() => timer.pause()} data-testid="timer-tab-pause"><ParasolIcon name="lucide:pause" />Pause</Button>
			{:else}
				<Button size="sm" onclick={() => timer.resume()} data-testid="timer-tab-resume"><ParasolIcon name="lucide:play" />Resume</Button>
			{/if}
			<Button size="sm" variant="outline" onclick={() => timer.stop()} data-testid="timer-tab-stop"><ParasolIcon name="lucide:square" />Stop</Button>
		</div>
	{/if}

	{#if app.note}
		<section class="pw-timer-log" aria-label="Sessions on this note">
			<h3>This note</h3>
			<p class="pw-timer-sum">{sessionsSummary(sessions)}</p>
			<ol>
				{#each [...sessions].reverse().slice(0, 20) as s (s.startedAt)}
					<li>{sessionText(s, 'en-US')}</li>
				{/each}
			</ol>
		</section>
	{/if}
</div>

<style>
	.pw-timer {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: var(--parasol-space-4);
		padding: var(--parasol-inset);
	}
	.pw-timer-actions {
		display: flex;
		gap: var(--parasol-space-2);
	}
	.pw-timer-log {
		align-self: stretch;
		font-size: var(--parasol-type-caption);
		color: var(--muted-foreground);
	}
	.pw-timer-log h3 {
		margin: 0 0 var(--parasol-space-1);
		font-size: var(--parasol-type-caption);
		font-weight: var(--parasol-font-weight-semibold);
		color: var(--subtle-foreground);
	}
	.pw-timer-sum {
		margin: 0 0 var(--parasol-space-2);
	}
	.pw-timer-log ol {
		display: flex;
		flex-direction: column;
		gap: var(--parasol-space-1);
		margin: 0;
		padding: 0;
		list-style: none;
	}
</style>
