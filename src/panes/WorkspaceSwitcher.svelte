<!--
  The workspace switcher at the bottom of the sidebar: the workspace's icon (or its initial) and name, and a menu
  of the others, with New Workspace, Rename Workspace and Remove Workspace under them. In the Flush
  layout a divider crosses the sidebar above it (the other layouts have no edge-to-edge line). A
  rail shows the initial alone, with Settings above it.
-->
<script lang="ts">
	import * as DropdownMenu from '@parasolui/ui/dropdown-menu'
	import { Button } from '@parasolui/ui/button'
	import { ParasolIcon } from '@parasolui/ui/icon'
	import { shellTooltip } from '@parasolui/ui/desktop'
	import type { Snippet } from 'svelte'
	import type { Workspaces } from '../lib/workspace/workspaces.svelte'
	import WorkspaceMark from './WorkspaceMark.svelte'

	let {
		spaces,
		onswitch,
		onnew,
		onrename,
		onremove,
		onbackup,
		onrestore,
		compact = false,
		end,
	}: {
		spaces: Workspaces
		onswitch: (id: string) => void
		onnew: () => void
		onrename: () => void
		onremove: () => void
		/** Download Backup: only for a database workspace. */
		onbackup?: () => void
		onrestore: () => void
		/** On a screen with no sidebar (an empty workspace's first screen): opens downward. */
		compact?: boolean
		/** On the switcher's right, in its row (Settings). */
		end?: Snippet
	} = $props()
</script>

<div class="pw-ws-box" class:foot={!compact}>
	<DropdownMenu.Root>
		<DropdownMenu.Trigger>
			{#snippet child({ props })}
				<Button {...props} variant="ghost" size="sm" class="pw-ws-trigger" data-testid="workspace-switcher" {@attach shellTooltip({ text: `${spaces.info.name} · Switch Workspace` })}>
					<WorkspaceMark space={spaces.info} />
					<span class="pw-ws-name">{spaces.info.name}</span>
					<ParasolIcon name="lucide:chevrons-up-down" class="pw-ws-chevron size-3.5" />
				</Button>
			{/snippet}
		</DropdownMenu.Trigger>
		<DropdownMenu.Content side={compact ? 'bottom' : 'top'} align="start" class="min-w-60" data-testid="workspace-menu">
			<DropdownMenu.Group>
				<DropdownMenu.GroupHeading>Workspaces</DropdownMenu.GroupHeading>
				<DropdownMenu.RadioGroup value={spaces.current} onValueChange={(id) => id !== spaces.current && onswitch(id)}>
					{#each spaces.list as w (w.id)}
						<!-- The check is drawn here, at the row's end: the kit's own indicator comes first in the row, and the mark then isn't read as the row's icon (it sat a column in). -->
						<DropdownMenu.RadioItem value={w.id} indicator="none" data-testid="workspace-item">
							<span class="pw-ws-lead" data-menu-icon><WorkspaceMark space={w} menu /></span>
							<span class="min-w-0 flex-1 truncate">{w.name}</span>
							{#if w.id === spaces.current}<ParasolIcon name="lucide:check" class="pw-ws-check" data-menu-trailing="" />{/if}
						</DropdownMenu.RadioItem>
					{/each}
				</DropdownMenu.RadioGroup>
			</DropdownMenu.Group>
			<DropdownMenu.Separator />
			<DropdownMenu.Item onSelect={onnew} data-testid="workspace-new"><ParasolIcon name="lucide:plus" />New Workspace…</DropdownMenu.Item>
			<DropdownMenu.Item onSelect={onrename} data-testid="workspace-rename"><ParasolIcon name="lucide:pencil" />Rename Workspace…</DropdownMenu.Item>
			<DropdownMenu.Item onSelect={onremove} disabled={spaces.list.length < 2} data-testid="workspace-remove"><ParasolIcon name="lucide:circle-minus" />Remove Workspace…</DropdownMenu.Item>
			<DropdownMenu.Separator />
			{#if onbackup}<DropdownMenu.Item onSelect={onbackup} data-testid="workspace-backup"><ParasolIcon name="lucide:download" />Download Backup</DropdownMenu.Item>{/if}
			<DropdownMenu.Item onSelect={onrestore} data-testid="workspace-restore"><ParasolIcon name="lucide:upload" />Restore from Backup…</DropdownMenu.Item>
		</DropdownMenu.Content>
	</DropdownMenu.Root>
	{#if end}<span class="pw-ws-end">{@render end()}</span>{/if}
</div>

<style>
	/* The footer's room for the switcher: a rail drops the name. */
	.pw-ws-box.foot {
		container-type: inline-size;
		width: 100%;
		min-width: 0;
		/* In line with the rows above, whose own padding is the button's. */
		padding-inline: 0;
		display: flex;
		align-items: center;
		gap: var(--parasol-space-1);
	}
	.pw-ws-end {
		display: flex;
		flex: none;
	}
	/* Flush only: a line across the whole sidebar, out past the footer's own padding. */
	:global(html:not([data-parasol-layout])) .pw-ws-box.foot {
		margin-block-start: var(--parasol-sidebar-pad);
		margin-inline: calc(-1 * var(--parasol-sidebar-pad));
		padding: var(--parasol-sidebar-pad) var(--parasol-sidebar-pad) 0;
		border-block-start: 1px solid var(--border);
		width: auto;
	}
	.pw-ws-box :global(.pw-ws-trigger) {
		max-width: 100%;
		min-width: 0;
		justify-content: flex-start;
		gap: var(--parasol-space-2);
		/* The mark is 4px wider than a sidebar row's icon: it sits centered on the icons' column, and the name starts where the rows' names do. */
		padding-inline: var(--parasol-space-1-5) var(--parasol-space-2);
		border: 0;
		font-size: inherit;
		font-weight: var(--parasol-font-weight-semibold);
		color: var(--foreground-strong);
	}
	.pw-ws-box.foot :global(.pw-ws-trigger) {
		flex: 1;
		height: var(--parasol-row-h);
		/* The mark is centered on the icons of the rows above (sidebar-rows.css), and the name starts where theirs do, whatever the mark's size (a touch screen's is larger). */
		--pw-ws-side: calc(var(--parasol-space-3) - (var(--parasol-control-h-xs) - var(--parasol-icon-md)) / 2);
		gap: var(--pw-ws-side);
		padding-inline-start: var(--pw-ws-side);
	}
	.pw-ws-box:not(.foot) :global(.pw-ws-trigger .pw-ws-mark) {
		margin-inline-end: -2px;
	}
	/* In the menu: the mark in the icons' column, the current workspace's check at the row's end. */
	.pw-ws-lead {
		display: flex;
		flex: none;
		width: var(--parasol-space-4);
		justify-content: center;
	}
	:global(.pw-ws-check) {
		flex: none;
		margin-inline-start: auto;
	}
	.pw-ws-name {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-align: start;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	/* The chevron shows on hover and while the menu is open, so a narrow sidebar has room for the name. */
	.pw-ws-box :global(.pw-ws-chevron) {
		flex: none;
		display: none;
		color: var(--muted-foreground);
	}
	.pw-ws-box:not(.foot) :global(.pw-ws-chevron),
	.pw-ws-box :global(.pw-ws-trigger:is(:hover, :focus-visible, [data-state='open']) .pw-ws-chevron) {
		display: block;
	}
	/* A touch screen has no hover: the chevron always shows there. */
	@media (hover: none) {
		.pw-ws-box :global(.pw-ws-chevron) {
			display: block;
		}
	}
	/* A rail: the initial alone, centered. */
	@container (width < 4rem) {
		.pw-ws-name,
		.pw-ws-box :global(.pw-ws-chevron) {
			display: none !important;
		}
		.pw-ws-box.foot {
			flex-direction: column-reverse;
		}
		.pw-ws-box.foot :global(.pw-ws-trigger) {
			width: 100%;
			justify-content: center;
			padding-inline: 0;
		}
	}
</style>
