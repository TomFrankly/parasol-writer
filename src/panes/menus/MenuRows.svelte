<!--
  A menu's rows (src/lib/menus), in a DropdownMenu.Content or a ContextMenu.Content, with a line
  between groups. `own` draws a row another way, by its id: the kit has menus of its own for a page's
  text, Paper Mode and the table of contents.
-->
<script lang="ts">
	import type { Snippet } from 'svelte'
	import * as DropdownMenu from '@parasolui/ui/dropdown-menu'
	import { ParasolIcon, type IconName } from '@parasolui/ui/icon'
	import { Icon } from '@parasolui/ui/icon-picker'
	import type { MenuRow } from '../../lib/phone/native-cards'

	let { rows, testid, own = {} }: { rows: MenuRow[]; /** Each row's test id is this and the row's id. */ testid: string; own?: Record<string, Snippet<[MenuRow]>> } = $props()
	const name = (row: MenuRow) => `lucide:${row.icon}` as IconName
	const idOf = (row: MenuRow) => row.testid ?? `${testid}-${row.id}`
</script>

{#each rows as row, i (row.id)}
	{#if i && row.group !== rows[i - 1]!.group}<DropdownMenu.Separator />{/if}
	{#if own[row.id]}
		{@render own[row.id]!(row)}
	{:else if row.on !== undefined}
		<!-- A row that shows a check carries no shortcut (the check and the keys would share the row's end). -->
		<DropdownMenu.CheckboxItem bind:checked={() => !!row.on, () => row.run?.()} disabled={row.disabled} data-testid={idOf(row)}>
			<ParasolIcon name={name(row)} />{row.label}
		</DropdownMenu.CheckboxItem>
	{:else if row.items}
		<DropdownMenu.Sub>
			<DropdownMenu.SubTrigger disabled={row.disabled} data-testid={idOf(row)}><ParasolIcon name={name(row)} />{row.label}</DropdownMenu.SubTrigger>
			<DropdownMenu.SubContent class="max-h-80 min-w-48 overflow-y-auto">
				{#each row.items as item (item.id)}
					<DropdownMenu.Item onSelect={() => item.run?.()} data-testid="{idOf(row)}-to">
						{#if item.picture}<Icon value={item.picture} size="1rem" />{:else}<ParasolIcon name={name(item)} />{/if}<DropdownMenu.ItemText text={item.label} />
					</DropdownMenu.Item>
				{/each}
			</DropdownMenu.SubContent>
		</DropdownMenu.Sub>
	{:else}
		<DropdownMenu.Item variant={row.destructive ? 'destructive' : 'default'} disabled={row.disabled} closeOnSelect={!row.stays} onSelect={() => row.run?.()} data-testid={idOf(row)}>
			<ParasolIcon name={name(row)} />{row.label}
			{#if row.value}<span class="ml-auto text-muted-foreground tabular-nums">{row.value}</span>{/if}
			{#if row.shortcut}<DropdownMenu.Shortcut keys={row.shortcut} />{/if}
		</DropdownMenu.Item>
	{/if}
{/each}
