<!--
  A picker in a toolbar panel (a property, a test, a choice): the kit Combobox, so it keeps the
  kit's list look, fades, ↑ ↓ Home End PageUp PageDown ↵ Esc and type-to-filter (rules 20–22, 26).
  With `search` a field above the list filters it; without, a typed letter jumps to a row. The
  closed picker is an outline button with the value and a chevron; pass `button` for another
  trigger (the panels' "Add a filter").

    <PanelPick items={fields} key={(f) => f.id} label={(f) => f.name} icon={fieldIcon}
      selected={(f) => f.id === rule.field} onSelect={(f) => setField(rule, f)}
      name="Property" value={current.name} valueIcon={fieldIcon(current)} />
-->
<script lang="ts" generics="T">
	import type { Snippet } from 'svelte'
	import { Combobox } from '@parasolui/ui/combobox'
	import { Button } from '@parasolui/ui/button'
	import { ParasolIcon } from '@parasolui/ui/icon'
	import type { IconName } from '@parasolui/ui/icon'
	import { pick } from '../parts/button-looks'
	import { shellTooltip } from '@parasolui/ui/desktop'

	let {
		open = $bindable(false),
		items,
		key,
		label,
		icon,
		selected = () => false,
		disabled,
		onSelect,
		search = true,
		multiple = false,
		placeholder = 'Find a property',
		listLabel,
		align = 'start',
		itemTestid,
		name,
		value = '',
		valueIcon,
		class: className = '',
		testid,
		content,
		row,
		button,
	}: {
		/** Whether the list is open (bind it to open the list from code). */
		open?: boolean
		items: T[]
		key: (item: T) => string
		label: (item: T) => string
		/** Each row's icon (a field's type icon). */
		icon?: (item: T) => IconName | undefined
		selected?: (item: T) => boolean
		/** Rows that show but can't be picked (grayed out). */
		disabled?: (item: T) => boolean
		onSelect: (item: T) => void
		/** A search field above the list (rows filter as you type); without it a letter jumps. */
		search?: boolean
		/** Several can be picked: a pick toggles its row (`onSelect` says which) and the list stays open. */
		multiple?: boolean
		/** What the search finds (rule 43). */
		placeholder?: string
		/** The list's accessible name ("Properties"). */
		listLabel: string
		align?: 'start' | 'center' | 'end'
		itemTestid?: (item: T) => string | undefined
		/** What the closed picker picks ("Property"); with `value` it names the button. */
		name?: string
		/** The closed picker's text. */
		value?: string
		valueIcon?: IconName
		class?: string
		testid?: string
		/** The closed picker's inside, instead of `valueIcon` + `value` (a tag). */
		content?: Snippet
		/** One row's inside, instead of its icon and label. */
		row?: Snippet<[T]>
		/** Another trigger: spread `props` on a kit Button. */
		button?: Snippet<[{ props: Record<string, unknown> }]>
	} = $props()

	let query = $state('')
	const shown = $derived.by(() => {
		const q = query.trim().toLowerCase()
		return q ? items.filter((item) => label(item).toLowerCase().includes(q)) : items
	})
</script>

<Combobox
	bind:open
	bind:query
	{search}
	{multiple}
	searchPlaceholder={placeholder}
	emptyText={search ? 'Nothing by that name' : 'Nothing to pick'}
	{listLabel}
	items={shown}
	{key}
	{label}
	{selected}
	{disabled}
	{onSelect}
	{align}
>
	{#snippet trigger({ props })}
		{#if button}
			{@render button({ props })}
		{:else}
			<Button {...props} variant="outline" size="sm" class="rounded-lg {pick} {className}" aria-label={name ? `${name}: ${value}` : undefined} data-testid={testid}>
				{#if content}{@render content()}{:else}
					{#if valueIcon}<ParasolIcon name={valueIcon} class="size-3.5 shrink-0 opacity-60" />{/if}
					<span>{value}</span>
				{/if}
				<ParasolIcon name="lucide:chevron-down" class="ms-auto size-3.5 shrink-0 text-muted-foreground" />
			</Button>
		{/if}
	{/snippet}
	{#snippet item(it)}
		{#if row}{@render row(it)}{:else}
			{@const i = icon?.(it)}
			{#if i}<ParasolIcon name={i} class="text-muted-foreground" />{/if}
			<span class="truncate" data-slot="menu-item-text" data-testid={itemTestid?.(it)} {@attach shellTooltip({ text: label(it), truncated: true })}>{label(it)}</span>
		{/if}
	{/snippet}
</Combobox>
