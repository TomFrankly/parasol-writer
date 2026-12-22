<!--
  The note's (or file's) title in a phone's bar. A tap shows where it is: Home, its folders and the
  note itself as a tree, each folder a way to its notes. In the phone app that is iOS's own card.
-->
<script lang="ts">
	import * as DropdownMenu from '@parasolui/ui/dropdown-menu'
	import { ParasolIcon, type IconName } from '@parasolui/ui/icon'
	import { pageMenu } from '../../lib/phone/page-card.svelte'

	let { path, onhome, onfolder, inert = false }: { /** Its folders, outermost first, then itself. */ path: { id: string; label: string; icon?: unknown }[]; onhome?: () => void; onfolder?: (id: string) => void; /** Drawn, not pressed (a screen's copy). */ inert?: boolean } = $props()

	const title = $derived(path.at(-1)?.label ?? 'Untitled')
	const rows = $derived([
		{ id: 'home', label: 'Home', icon: 'house', level: 0, run: onhome },
		...path.map((p, i) => ({ id: p.id, label: p.label, icon: i === path.length - 1 ? 'file-text' : 'folder', level: i + 1, pressed: i === path.length - 1, stays: false, run: i === path.length - 1 ? () => {} : () => onfolder?.(p.id) })),
	])
	const menu = pageMenu(() => 'Location', () => rows)
</script>

<DropdownMenu.Root bind:open={menu.open}>
	<DropdownMenu.Trigger>
		{#snippet child({ props })}
			<!-- button-ok: a bar's title, as wide as its text -->
			<button {...props} type="button" class="pw-phone-title parasol-focus-inset" aria-label="{title}, location" tabindex={inert ? -1 : undefined} data-testid="phone-title">
				<span>{title}</span><ParasolIcon name="lucide:chevron-down" class="size-4 text-muted-foreground" />
			</button>
		{/snippet}
	</DropdownMenu.Trigger>
	<DropdownMenu.Content align="start" class="min-w-56" data-testid="phone-path">
		{#each rows as row (row.id)}
			<DropdownMenu.Item onSelect={row.run} data-testid="phone-path-row" aria-current={row.level === path.length || undefined}>
				<span class="pw-phone-path-row" style:--pw-level={row.level}><ParasolIcon name={`lucide:${row.icon}` as IconName} />{row.label}</span>
			</DropdownMenu.Item>
		{/each}
	</DropdownMenu.Content>
</DropdownMenu.Root>

<style>
	.pw-phone-title {
		display: flex;
		align-items: center;
		gap: var(--parasol-space-1);
		min-width: 0;
		min-height: var(--parasol-touch-target);
		padding-inline: var(--parasol-space-1);
		border-radius: var(--parasol-radius-8);
		color: var(--foreground-strong);
		font-size: var(--parasol-type-body);
		font-weight: var(--parasol-font-weight-medium);
	}
	.pw-phone-title > span {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.pw-phone-title :global(svg) {
		flex: none;
	}
	.pw-phone-path-row {
		display: flex;
		align-items: center;
		gap: var(--parasol-space-2);
		padding-inline-start: calc(var(--pw-level) * var(--parasol-space-5));
	}
</style>
