<!--
  While a view loads (ViewHost's `loading`): a live region that says it's loading to a screen
  reader, and once the load is slow, a short line at the view's foot, "Taking longer than usual".
  It passes with the load: a line over the skeleton, not a Notice (a banner that lasts).
  While rows come in parts (`progress`, once the first are drawn) the line says how many are in
  ("40,000 of 100,000 rows loaded"), so a sort, filter, count or group reads as so far.
-->
<script lang="ts">
	let { slow = false, progress = null, rows = 'rows' }: { slow?: boolean; progress?: { loaded: number; total: number | null } | null; /** The view's word for its rows (ViewModel.words). */ rows?: string } = $props()
	const loaded = $derived(progress ? (progress.total !== null && progress.total >= progress.loaded ? `${progress.loaded.toLocaleString()} of ${progress.total.toLocaleString()} ${rows} loaded` : `${progress.loaded.toLocaleString()} ${rows} loaded so far`) : '')
</script>

<div class="dv-slow" role="status" data-testid="view-slow">
	<!-- The count changes with every part: a screen reader hears "Loading rows" once, not each number. -->
	{#if progress}<span class="dv-slow-line" aria-hidden="true" data-testid="view-progress">{loaded}</span><span class="sr-only">Loading {rows}</span>{:else if slow}<span class="dv-slow-line" data-testid="view-slow-line">Taking longer than usual…</span>{:else}<span class="sr-only">Loading {rows}</span>{/if}
</div>

<style>
	.dv-slow {
		position: absolute;
		inset-inline: 0;
		bottom: var(--parasol-space-4);
		z-index: 6;
		display: flex;
		justify-content: center;
		pointer-events: none;
	}
	/* It fades in (opacity only, rule 12; at once with reduced motion, the duration token is 0). */
	.dv-slow-line {
		padding: var(--parasol-space-1) var(--parasol-space-3);
		border-radius: var(--parasol-radius-full, 999px);
		/* Afloat over the skeleton's rules, so it reads as one passing line, not a cut-off row. */
		background: var(--popover, var(--background));
		box-shadow:
			0 0 0 1px var(--border),
			0 2px 6px -2px var(--parasol-edge-hair);
		color: var(--muted-foreground);
		font-size: var(--parasol-type-caption);
		line-height: var(--parasol-leading-caption);
		animation: dv-slow-in var(--parasol-duration-reveal, 150ms) var(--parasol-ease-out, ease-out) both;
	}
	@keyframes dv-slow-in {
		from {
			opacity: 0;
		}
	}
</style>
