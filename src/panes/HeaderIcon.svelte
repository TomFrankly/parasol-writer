<!--
  The notes list's icon, before its name: a folder's or a tag's on its color's tile, a click on
  which changes it; All Notes' and Bookmarks' (no `onchange`) stay as they are. Every kind of
  workspace's list has it.
-->
<script lang="ts">
	import { EditableIcon } from '@parasolui/ui/icon-picker'
	import type { IconValue } from '@parasolui/ui/icon-value'
	import { tileStyle } from '../lib/workspace/icons.svelte'

	let { icon, label = 'Icon', onchange }: { icon: IconValue; label?: string; onchange?: (icon: IconValue | null) => void } = $props()
</script>

<span class="pw-header-icon" style={tileStyle(icon)}>
	<EditableIcon value={icon} {label} tip="Change Icon" backgrounds {onchange} data-testid="header-icon" />
</span>

<style>
	/* workaround: the kit has no icon tile outside the palette, so this draws one on its icon's classes. */
	/* The header's icon at its full 1rem on a tile of its color's tint, 0.25rem round it (the palette
	   tile's size and corner). */
	.pw-header-icon {
		display: flex;
		flex: none;
		align-items: center;
		padding-inline: var(--parasol-space-1);
	}
	.pw-header-icon :global(.parasol-icon-value[data-icon-type='emoji']) {
		border-radius: var(--parasol-radius-2);
		background: var(--pw-tile, transparent);
		box-shadow: 0 0 0 var(--parasol-space-1) var(--pw-tile, transparent);
	}
	.pw-header-icon :global(.parasol-icon-value[data-icon-type='icon']) {
		border-radius: var(--parasol-radius-2);
		background: var(--pw-tile);
		box-shadow: 0 0 0 var(--parasol-space-1) var(--pw-tile);
		color: var(--pw-tile-ink);
	}
	/* workaround: EditableIcon can't be given its shape, so its fill hides under the tile: pointed at
	   or focused, the tile itself deepens. */
	.pw-header-icon :global(.parasol-editable-icon:is(:hover, :focus-visible, [aria-expanded='true']) .parasol-icon-value[data-icon-type='icon']) {
		--pw-tile-hover: color-mix(in oklch, var(--pw-tile), var(--pw-tile-ink) 18%);
		background: var(--pw-tile-hover);
		box-shadow: 0 0 0 var(--parasol-space-1) var(--pw-tile-hover);
	}
</style>
