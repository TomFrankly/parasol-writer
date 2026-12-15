<!--
  A value's save state, from a source that saves elsewhere (`source.sync`, syncWrites): nothing
  once saved; while saving, the value beside it dims (after 300ms, so a quick save never flickers);
  once it saved, a small green tick in the corner for a moment (it fades in and out; the tracker
  drops it after SAVED_MARK_MS); when the save failed, a red corner like Google Sheets' error mark,
  with "Couldn't save" in its tooltip. Placed last inside a cell, a card line or a field, which must be `position: relative`.
-->
<script lang="ts">
	import { shellTooltip } from '@parasolui/ui/desktop'
	import { ParasolIcon } from '@parasolui/ui/icon'
	import type { DataSource } from '../core/model'

	let { source, row, field }: { source: DataSource; row: string; field: string } = $props()

	const state = $derived(source.sync?.cellState(row, field))

	/**
	 * While saving, marks the value's box (`data-sync-pending`) so the CSS dims what's beside the
	 * mark. A `:has(> .dv-sync…) > :not(.dv-sync)` rule did this before, but a :has() rule ending
	 * in a bare `:not()` made Chromium restyle every row of a scrolling table each time a row was
	 * added (about 4,000 elements a frame).
	 */
	const pending = (el: HTMLElement) => {
		const host = el.parentElement
		host?.setAttribute('data-sync-pending', '')
		return () => host?.removeAttribute('data-sync-pending')
	}
</script>

{#if state === 'saved'}
	<span class="dv-sync" data-sync="saved" data-testid="sync-mark"><ParasolIcon name="lucide:check" class="dv-sync-tick" /><span class="sr-only">Saved</span></span>
{:else if state === 'pending'}
	<span class="dv-sync" data-sync={state} data-testid="sync-mark" {@attach pending}><span class="sr-only">Saving</span></span>
{:else if state}
	<span class="dv-sync" data-sync={state} data-testid="sync-mark" {@attach shellTooltip(state === 'failed' ? 'Couldn’t save this value. Retry or Revert from the message.' : null)}
		><span class="sr-only">{state === 'failed' ? 'Couldn’t save' : 'Saving'}</span></span
	>
{/if}

<style>
	.dv-sync[data-sync='failed'] {
		position: absolute;
		top: 0;
		right: 0;
		z-index: 1;
		width: 0;
		height: 0;
		border-top: 7px solid var(--color-parasol-status-error);
		border-left: 7px solid transparent;
	}
	/* The corner is tiny; its tooltip answers over a 15px square (rule 44). */
	.dv-sync[data-sync='failed']::after {
		content: '';
		position: absolute;
		top: -7px;
		right: 0;
		width: 15px;
		height: 15px;
	}
	/* In the corner a failure marks, inset from the cell's edge; it never takes the pointer. */
	.dv-sync[data-sync='saved'] {
		position: absolute;
		top: var(--parasol-space-0-5);
		right: var(--parasol-space-0-5);
		z-index: 1;
		display: flex;
		color: var(--color-parasol-status-ok);
		pointer-events: none;
		animation: dv-sync-tick 1500ms var(--parasol-ease-standard) both;
	}
	.dv-sync :global(.dv-sync-tick) {
		width: 10px;
		height: 10px;
		stroke-width: 3;
	}
	@keyframes dv-sync-tick {
		0% {
			opacity: 0;
			transform: scale(0.6);
		}
		12%,
		70% {
			opacity: 1;
			transform: none;
		}
		100% {
			opacity: 0;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.dv-sync[data-sync='saved'] {
			animation: none;
		}
	}
	:global([data-sync-pending] > :not(.dv-sync)) {
		animation: dv-sync-dim var(--parasol-duration-fast) var(--parasol-ease-standard) 300ms both;
	}
	@keyframes -global-dv-sync-dim {
		to {
			opacity: 0.55;
		}
	}
</style>
