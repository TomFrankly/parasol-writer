<!--
  The ⋯ button at the end of a page's bar and its menu, in every type of workspace. In the phone app
  the same rows open on iOS's own card.
-->
<script lang="ts">
	import * as DropdownMenu from '@parasolui/ui/dropdown-menu'
	import { Button } from '@parasolui/ui/button'
	import { ParasolIcon } from '@parasolui/ui/icon'
	import { shellTooltip } from '@parasolui/ui/desktop'
	import { TableOfContentsMenu } from '@parasolui/ui/table-of-contents'
	import { PaperMenu, TextMenu } from '@parasolui/ui/writing'
	import { statusTimer } from '../../lib/blocks/status-timer.svelte'
	import { pageRows, pageTools, type PageActions } from '../../lib/menus/page-rows'
	import type { MenuRow } from '../../lib/phone/native-cards'
	import { pageMenu } from '../../lib/phone/page-card.svelte'
	import MenuRows from './MenuRows.svelte'
	import CrtOptions from '../../lib/crt/CrtOptions.svelte'
	import { crtMode } from '../../lib/crt/crt-settings.svelte'

	let { title, actions }: { title: string; actions: PageActions } = $props()

	const menu = pageMenu(
		() => title,
		() => pageRows(actions, true),
	)
	/** The kit's TextMenu draws all three of the text rows, in the first one's place. */
	const rows = $derived(pageRows(actions, statusTimer.phone).filter((row) => row.id !== 'font' && row.id !== 'width'))
</script>

{#snippet text()}<TextMenu id={actions.id} store={actions.store} appWidth={actions.appWidth} />{/snippet}
{#snippet contents()}<TableOfContentsMenu />{/snippet}
{#snippet paper(row: MenuRow)}
	<DropdownMenu.Sub>
		<DropdownMenu.SubTrigger data-testid="paper-options"><ParasolIcon name="lucide:sliders-horizontal" />{row.label}</DropdownMenu.SubTrigger>
		<DropdownMenu.SubContent class="min-w-60"><PaperMenu page={actions.id} onmore={() => pageTools.paperBackground(actions.id)} /></DropdownMenu.SubContent>
	</DropdownMenu.Sub>
{/snippet}

{#if crtMode.on(actions.id) && !actions.peek && !statusTimer.phone}<CrtOptions />{/if}
<DropdownMenu.Root bind:open={menu.open}>
	<DropdownMenu.Trigger>
		{#snippet child({ props })}
			<Button {...props} variant="ghost" size="icon-sm" class="text-muted-foreground" aria-label="Page menu" data-testid="page-more" {@attach shellTooltip('Page menu')}><ParasolIcon name="lucide:ellipsis" /></Button>
		{/snippet}
	</DropdownMenu.Trigger>
	<DropdownMenu.Content align="end" class="min-w-60" data-testid="page-more-menu">
		<MenuRows {rows} testid="more" own={{ size: text, toc: contents, 'paper-options': paper }} />
	</DropdownMenu.Content>
</DropdownMenu.Root>
