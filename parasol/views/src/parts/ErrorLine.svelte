<!--
  A reload that failed while the view already has rows (ViewHost's `error`): the rows stay, and a
  line at the view's foot says what happened, with Retry. A first load that fails draws the view's
  error state in place of the layout instead.
-->
<script lang="ts">
	import { Button } from '@parasolui/ui/button'

	let { error, onretry }: { error: string; onretry?: () => void } = $props()
</script>

<div class="dv-error" role="alert" data-testid="view-error-line">
	<span class="dv-error-line"
		>{error}{#if onretry}<Button variant="ghost" size="sm" onclick={onretry} data-testid="view-retry">Retry</Button>{/if}</span
	>
</div>

<style>
	.dv-error {
		position: absolute;
		inset-inline: 0;
		bottom: var(--parasol-space-4);
		z-index: 6;
		display: flex;
		justify-content: center;
		pointer-events: none;
	}
	.dv-error-line {
		display: inline-flex;
		align-items: center;
		gap: var(--parasol-space-2);
		padding: var(--parasol-space-1) var(--parasol-space-1) var(--parasol-space-1) var(--parasol-space-3);
		border-radius: var(--parasol-radius-full, 999px);
		background: var(--popover, var(--background));
		box-shadow:
			0 0 0 1px var(--border),
			0 2px 6px -2px var(--parasol-edge-hair);
		color: var(--foreground);
		font-size: var(--parasol-type-caption);
		line-height: var(--parasol-leading-caption);
		pointer-events: auto;
	}
</style>
