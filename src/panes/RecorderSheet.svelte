<!--
  The record screen: shown while a recording is being made, kept or turned into text
  (lib/recorder). The time, the input level, and Pause, Done and Discard.
-->
<script lang="ts">
	import * as Dialog from '@parasolui/ui/dialog'
	import { Button } from '@parasolui/ui/button'
	import { ParasolIcon } from '@parasolui/ui/icon'
	import { LEVELS, recorder } from '../lib/recorder/recorder.svelte'
	import { toaster } from '../toaster'

	const open = $derived(recorder.state !== 'idle')
	const busy = $derived(recorder.state === 'saving' || recorder.state === 'transcribing')
	const title = $derived(recorder.state === 'paused' ? 'Paused' : recorder.state === 'saving' ? 'Saving' : recorder.state === 'transcribing' ? 'Transcribing' : 'Recording')
	const two = (n: number) => String(n).padStart(2, '0')
	const time = $derived.by(() => {
		const s = Math.floor(recorder.elapsed)
		return `${s >= 3600 ? `${Math.floor(s / 3600)}:` : ''}${two(Math.floor(s / 60) % 60)}:${two(s % 60)}`
	})
	/** The latest levels, right-aligned: the newest bar is at the end and older ones move left. */
	const bars = $derived([...Array<number>(Math.max(0, LEVELS - recorder.levels.length)).fill(0), ...recorder.levels])

	// Why a recording didn't start or wasn't kept, said once.
	$effect(() => {
		const said = recorder.error
		if (!said) return
		recorder.error = null
		toaster.error(said)
	})
	// The keyboard goes away while recording: the screen takes its place.
	$effect(() => {
		if (open) (document.activeElement as HTMLElement | null)?.blur?.()
	})
</script>

<!-- It closes only by its own buttons: a tap outside mustn't end a recording. -->
<Dialog.Root bind:open={() => open, () => {}}>
	<Dialog.Content placement="card" showCloseButton={false} growCard={false} data-testid="recorder">
		<Dialog.Title data-testid="recorder-state">{title}</Dialog.Title>
		{#if recorder.state === 'transcribing'}
			<Dialog.Description>The recording is in your note. Its words are being written on this device.</Dialog.Description>
			<Dialog.Footer>
				<Button variant="outline" onclick={() => recorder.skip()} data-testid="recorder-skip">Skip</Button>
			</Dialog.Footer>
		{:else}
			<Dialog.Description class="sr-only">{time} recorded</Dialog.Description>
			<div class="pw-rec-time" data-testid="recorder-time" aria-hidden="true">{time}</div>
			<div class="pw-rec-levels" aria-hidden="true" data-paused={recorder.state === 'paused' || undefined}>
				{#each bars as level, i (i)}
					<span style:--level={Math.max(0.04, level)}></span>
				{/each}
			</div>
			<Dialog.Footer>
				<Button variant="ghost" class="hover:text-destructive" disabled={busy} onclick={() => void recorder.discard()} data-testid="recorder-discard">Discard</Button>
				{#if recorder.state === 'paused'}
					<Button variant="outline" onclick={() => recorder.resume()} data-testid="recorder-resume"><ParasolIcon name="lucide:mic" class="size-4" />Resume</Button>
				{:else}
					<Button variant="outline" disabled={busy} onclick={() => recorder.pause()} data-testid="recorder-pause"><ParasolIcon name="lucide:pause" class="size-4" />Pause</Button>
				{/if}
				<Button disabled={busy} onclick={() => void recorder.finish()} data-testid="recorder-done">Done</Button>
			</Dialog.Footer>
		{/if}
	</Dialog.Content>
</Dialog.Root>

<style>
	.pw-rec-time {
		font-size: var(--parasol-space-12);
		line-height: var(--parasol-space-12);
		font-weight: var(--parasol-font-weight-semibold);
		font-variant-numeric: tabular-nums;
		text-align: center;
		color: var(--foreground);
		padding-block: var(--parasol-space-4) var(--parasol-space-2);
	}
	.pw-rec-levels {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: var(--parasol-space-0-5, var(--parasol-space-1));
		height: var(--parasol-space-12);
		margin-bottom: var(--parasol-space-4);
	}
	.pw-rec-levels span {
		flex: 0 1 var(--parasol-space-1);
		height: calc(var(--level) * 100%);
		border-radius: var(--parasol-radius-8);
		background: var(--destructive);
	}
	.pw-rec-levels[data-paused] span {
		background: var(--muted-foreground);
	}
</style>
