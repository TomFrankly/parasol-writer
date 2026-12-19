<!--
  The record card: slides up while a recording is being made, kept or turned into text
  (lib/recorder). The time, the input level, the words as they're said where the device writes
  them, and Pause, Stop and a way to throw it away. In the phone app the shell draws it as a
  system sheet (ios/App/App/RecordSheet.swift), and this only tells it how far along things are.
-->
<script lang="ts">
	import * as Drawer from '@parasolui/ui/drawer'
	import { Button } from '@parasolui/ui/button'
	import { ParasolIcon } from '@parasolui/ui/icon'
	import { shellTooltip } from '@parasolui/ui/desktop'
	import { LEVELS, recorder } from '../lib/recorder/recorder.svelte'
	import { isNativeApp } from '../lib/native'
	import { toaster } from '../toaster'

	const native = isNativeApp()
	$effect(() => {
		if (native) recorder.card(recorder.state)
	})
	const open = $derived(recorder.state !== 'idle')
	const live = $derived(recorder.state === 'recording' || recorder.state === 'paused')
	const title = $derived(recorder.state === 'paused' ? 'Paused' : recorder.state === 'saving' ? 'Saving' : recorder.state === 'transcribing' ? 'Writing the words' : 'Recording')
	const two = (n: number) => String(n).padStart(2, '0')
	const time = $derived.by(() => {
		const s = Math.floor(recorder.elapsed)
		return `${s >= 3600 ? `${Math.floor(s / 3600)}:` : ''}${two(Math.floor(s / 60) % 60)}:${two(s % 60)}`
	})
	/** The latest levels, right-aligned: the newest bar is at the end and older ones move left. */
	const bars = $derived([...Array<number>(Math.max(0, LEVELS - recorder.levels.length)).fill(0), ...recorder.levels])
	const paragraphs = $derived(recorder.words.split(/\n{2,}/).filter(Boolean))
	/** A draft that starts a new paragraph says so with a blank line before it. */
	const draftBreaks = $derived(recorder.draft.startsWith('\n'))
	/** X asks first once there's something to lose. */
	let asking = $state(false)
	const ASK_AFTER = 5

	function cancel() {
		if (!live) return
		if (recorder.elapsed < ASK_AFTER) void recorder.discard()
		else asking = true
	}
	$effect(() => {
		if (!open) asking = false
	})
	// Why a recording didn't start or wasn't kept, said once.
	$effect(() => {
		const said = recorder.error
		if (!said) return
		recorder.error = null
		toaster.error(said)
	})
	// The keyboard goes away while recording: the card takes its place.
	$effect(() => {
		if (open) (document.activeElement as HTMLElement | null)?.blur?.()
	})
	// The newest words stay in view.
	let words = $state<HTMLElement | null>(null)
	$effect(() => {
		void recorder.words
		void recorder.draft
		words?.scrollTo({ top: words.scrollHeight })
	})
</script>

<!-- It closes only by its own buttons: a tap outside or a drag down asks before a recording is lost. -->
<Drawer.Root bind:open={() => open && !native, (v) => !v && cancel()}>
	<Drawer.Content expandable={false} showCloseButton={false} data-testid="recorder">
		<Drawer.Header class="pw-rec-head">
			<Drawer.Title data-testid="recorder-state">{title}</Drawer.Title>
			<Drawer.Description class="sr-only">{time} recorded</Drawer.Description>
			{#if live}
				<Button variant="ghost" size="icon" class="pw-rec-x" onclick={cancel} aria-label="Discard recording" data-testid="recorder-discard" {@attach shellTooltip({ text: 'Discard recording' })}><ParasolIcon name="lucide:x" class="size-5" /></Button>
			{/if}
		</Drawer.Header>
		<Drawer.Body class="pw-rec-body">
			<div class="pw-rec-time" data-testid="recorder-time" aria-hidden="true">{time}</div>
			<div class="pw-rec-levels" aria-hidden="true" data-paused={recorder.state !== 'recording' || undefined}>
				{#each bars as level, i (i)}
					<span style:--level={Math.max(0.04, level)} data-hue={Math.floor((i * 8) / LEVELS) + 1}></span>
				{/each}
			</div>
			<div class="pw-rec-words" bind:this={words} data-testid="recorder-words" aria-live="off">
				{#if recorder.state === 'transcribing'}
					<p class="pw-rec-hint">{recorder.speech === 'downloading' ? 'The recording is in your note. iOS is downloading its speech model, then the words are written under it.' : 'The recording is in your note. Its words are being written under it.'}</p>
				{:else if paragraphs.length || recorder.draft}
					{#each paragraphs as text, i (i)}
						<p>{text}{#if i === paragraphs.length - 1 && !draftBreaks && recorder.draft}{' '}<span class="pw-rec-draft">{recorder.draft}</span>{/if}</p>
					{/each}
					{#if recorder.draft && (draftBreaks || !paragraphs.length)}<p><span class="pw-rec-draft">{recorder.draft.trim()}</span></p>{/if}
				{:else if recorder.speech === 'downloading'}
					<p class="pw-rec-hint">iOS is downloading its speech model. Keep talking: the words are written when you stop.</p>
				{:else if recorder.speech === 'ready'}
					<p class="pw-rec-hint">Your words show here as you talk.</p>
				{/if}
			</div>
		</Drawer.Body>
		<Drawer.Footer class="pw-rec-foot">
			{#if recorder.state === 'transcribing'}
				<Button variant="outline" onclick={() => recorder.skip()} data-testid="recorder-skip">Skip</Button>
			{:else if asking}
				<span class="pw-rec-ask">Discard this recording?</span>
				<Button variant="outline" onclick={() => (asking = false)} data-testid="recorder-keep">Keep</Button>
				<Button variant="destructive" onclick={() => void recorder.discard()} data-testid="recorder-discard-go">Discard</Button>
			{:else}
				{#if recorder.state === 'paused'}
					<Button variant="outline" size="icon" class="pw-rec-round" onclick={() => recorder.resume()} aria-label="Resume" data-testid="recorder-resume" {@attach shellTooltip({ text: 'Resume' })}><ParasolIcon name="lucide:mic" class="size-5" /></Button>
				{:else}
					<Button variant="outline" size="icon" class="pw-rec-round" disabled={!live} onclick={() => recorder.pause()} aria-label="Pause" data-testid="recorder-pause" {@attach shellTooltip({ text: 'Pause' })}><ParasolIcon name="lucide:pause" class="size-5" /></Button>
				{/if}
				<Button variant="outline" size="icon" class="pw-rec-round pw-rec-stop" disabled={!live} onclick={() => void recorder.finish()} aria-label="Stop and add to the note" data-testid="recorder-done" {@attach shellTooltip({ text: 'Stop and add to the note' })}><span></span></Button>
				<!-- Keeps Stop in the middle, with Pause to its left. -->
				<span class="pw-rec-round" aria-hidden="true"></span>
			{/if}
		</Drawer.Footer>
	</Drawer.Content>
</Drawer.Root>

<style>
	:global(.pw-rec-head) {
		position: relative;
		text-align: center;
		/* The same room on both sides, so the title is centered with the X beside it. */
		padding-inline: var(--parasol-space-12);
	}
	:global(.pw-rec-x) {
		position: absolute;
		inset-block-start: var(--parasol-space-2);
		inset-inline-end: var(--parasol-space-2);
	}
	:global(.pw-rec-body) {
		display: flex;
		flex-direction: column;
		min-height: 0;
		gap: var(--parasol-space-3);
	}
	.pw-rec-time {
		font-family: var(--parasol-font-mono);
		font-size: var(--parasol-space-12);
		line-height: var(--parasol-space-12);
		font-variant-numeric: tabular-nums;
		text-align: center;
		color: var(--foreground);
	}
	.pw-rec-levels {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: var(--parasol-space-0-5);
		flex: none;
		height: var(--parasol-space-12);
	}
	.pw-rec-levels span {
		flex: 0 1 var(--parasol-space-1);
		height: calc(var(--level) * 100%);
		border-radius: var(--parasol-radius-8);
		background: var(--parasol-chart-1);
	}
	.pw-rec-levels span[data-hue='2'] {
		background: var(--parasol-chart-2);
	}
	.pw-rec-levels span[data-hue='3'] {
		background: var(--parasol-chart-3);
	}
	.pw-rec-levels span[data-hue='4'] {
		background: var(--parasol-chart-4);
	}
	.pw-rec-levels span[data-hue='5'] {
		background: var(--parasol-chart-5);
	}
	.pw-rec-levels span[data-hue='6'] {
		background: var(--parasol-chart-6);
	}
	.pw-rec-levels span[data-hue='7'] {
		background: var(--parasol-chart-7);
	}
	.pw-rec-levels span[data-hue='8'] {
		background: var(--parasol-chart-8);
	}
	.pw-rec-levels[data-paused] span {
		background: var(--muted-foreground);
	}
	/* The words: big enough to read at arm's length, the newest at the bottom, older ones fading out at the top. */
	.pw-rec-words {
		flex: 1 1 0;
		min-height: var(--parasol-space-16);
		overflow-y: auto;
		font-size: var(--parasol-type-title);
		line-height: var(--parasol-leading-body);
		color: var(--foreground);
		mask-image: linear-gradient(to bottom, transparent, black var(--parasol-space-10));
	}
	.pw-rec-words p {
		margin: 0 0 var(--parasol-space-3);
	}
	.pw-rec-draft,
	.pw-rec-hint {
		color: var(--muted-foreground);
	}
	:global(.pw-rec-foot) {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: var(--parasol-space-6);
	}
	.pw-rec-ask {
		flex: 1 1 auto;
		color: var(--foreground);
	}
	/* Pause, and the room that balances it: a round button at Apple's 44pt. */
	:global(.pw-rec-round) {
		flex: none;
		width: var(--parasol-field-row-h);
		height: var(--parasol-field-row-h);
		border-radius: var(--parasol-radius-full);
	}
	/* Stop: a ring with a red square in it, as a voice recorder has. */
	:global(.pw-rec-stop) {
		width: var(--parasol-space-16);
		height: var(--parasol-space-16);
		border-width: var(--parasol-space-0-5);
	}
	:global(.pw-rec-stop) span {
		width: var(--parasol-space-6);
		height: var(--parasol-space-6);
		border-radius: var(--parasol-radius-2);
		background: var(--destructive);
	}
</style>
