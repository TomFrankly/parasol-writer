<!--
  The right end of the Filter and Sort panels' footer: Clear as an icon button (when there is
  something to clear), then a ⋯ menu whose "Copy … from" submenu lists the source's other saved
  views; picking one replaces this view's rules with a copy of that view's. A view with none is
  greyed out with "None".
-->
<script lang="ts">
	import { ParasolIcon } from '@parasolui/ui/icon'
	import { Button } from '@parasolui/ui/button'
	import * as DropdownMenu from '@parasolui/ui/dropdown-menu'
	import { shellTooltip } from '@parasolui/ui/desktop'
	import type { ViewConfig } from '../core/view'
	import { layoutOf } from '../layouts'
	import type { SavedViews } from '../saved-views'
	import type { ViewModel } from '../view-model.svelte'
	import { quietIcon } from '../parts/button-looks'

	let {
		vm,
		views,
		what,
		count,
		clear,
		copy,
		testid,
	}: {
		vm: ViewModel
		views?: SavedViews
		/** "filters" or "sorts", for the labels. */
		what: string
		/** How many rules a view has. */
		count: (v: ViewConfig) => number
		clear: () => void
		copy: (from: ViewConfig) => void
		testid: string
	} = $props()

	const others = $derived(views?.all.filter((v) => v.id !== vm.view.id) ?? [])
	const nameOf = (v: ViewConfig) => v.name || layoutOf(v.kind).label
	const counted = (v: ViewConfig) => {
		const n = count(v)
		return n ? String(n) : 'None'
	}
</script>

<span class="flex items-center gap-0.5">
	{#if count(vm.view)}
		<Button variant="ghost" size="icon-sm" class={quietIcon} aria-label="Clear all {what}" onclick={clear} data-testid="{testid}-clear" {@attach shellTooltip({ text: `Clear all ${what}` })}><ParasolIcon name="lucide:trash-2" class="size-3.5" /></Button>
	{/if}
	{#if others.length}
		<DropdownMenu.Root>
			<DropdownMenu.Trigger>
				{#snippet child({ props })}
					<Button {...props} variant="ghost" size="icon-sm" class={quietIcon} aria-label="More {what} options" data-testid="{testid}-menu" {@attach shellTooltip({ text: 'More' })}><ParasolIcon name="lucide:ellipsis" class="size-3.5" /></Button>
				{/snippet}
			</DropdownMenu.Trigger>
			<DropdownMenu.Content align="end" class="min-w-52">
				<DropdownMenu.Sub>
					<DropdownMenu.SubTrigger data-testid="{testid}-copy"><ParasolIcon name="lucide:copy" />Copy {what} from</DropdownMenu.SubTrigger>
					<DropdownMenu.SubContent class="min-w-52">
						{#each others as v (v.id)}
							<DropdownMenu.Item disabled={!count(v)} onSelect={() => copy(v)} data-testid="{testid}-copy-{v.id}"><ParasolIcon name={layoutOf(v.kind).icon} /><DropdownMenu.ItemText text={nameOf(v)} class="flex-1" /><span class="ms-auto text-caption text-muted-foreground">{counted(v)}</span></DropdownMenu.Item>
						{/each}
					</DropdownMenu.SubContent>
				</DropdownMenu.Sub>
			</DropdownMenu.Content>
		</DropdownMenu.Root>
	{/if}
</span>
