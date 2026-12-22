<!--
  One filter rule as a chip in the filter bar (FilterChips), as Notion's: a pill naming the rule
  ("Status: Done", "Due: This week") with a caret, which opens the rule's editor in a popover
  (FilterRuleCard's `editor`): the property and the test at the top, the value below with what its
  type needs (an option list, a month to pick a day on, a field), and a ⋯ menu with Add to advanced
  filter and Delete filter. A `quick` chip (ViewConfig.quickFilters) is the app's to keep: its menu
  clears the value and the chip stays. A rule just added opens its editor, so its value is the next
  thing picked.
-->
<script lang="ts">
	import { ParasolIcon } from '@parasolui/ui/icon'
	import { Button } from '@parasolui/ui/button'
	import * as Popover from '@parasolui/ui/popover'
	import { freshRules, type FilterRule } from '../core/view'
	import type { ViewModel } from '../view-model.svelte'
	import { chip } from '../parts/button-looks'
	import PanelWait from './PanelWait.svelte'
	import { toolbarPanels } from '../host-later'
	import { ruleSummary } from './rule-summary'

	let { vm, rule, quick = false }: { vm: ViewModel; rule: FilterRule; quick?: boolean } = $props()

	const f = $derived(vm.field(rule.field))
	const ops = $derived(f ? vm.typeOf(f).ops : [])
	const op = $derived(ops.find((o) => o.id === rule.op) ?? ops[0])
	let open = $state(false)

	// A rule just added (+ Filter, a column's Filter) asks for its value as it shows: here, unless
	// the Filter panel is open and asks there.
	$effect(() => {
		if (vm.panel === 'filter' || vm.settings === 'filter') return
		if (freshRules.delete(rule.id)) open = true
	})
</script>

{#if f && op}
	<Popover.Root bind:open>
		<Popover.Trigger>
			{#snippet child({ props })}
				<Button {...props} variant="ghost" size="xs" class={chip} data-boxed data-testid="filter-chip" data-rule={rule.id}>
					<ParasolIcon name={vm.icon(f)} class="size-3.5 opacity-85" /><span class="max-w-64 truncate">{ruleSummary(f, ops, op, rule.value ?? null, vm.kinds)}</span><ParasolIcon name="lucide:chevron-down" class="size-3 opacity-60" />
				</Button>
			{/snippet}
		</Popover.Trigger>
		<Popover.Content align="start" class="w-auto min-w-64 p-0" data-testid="filter-chip-content">
			{#if toolbarPanels.current}<toolbarPanels.current.FilterRuleCard {vm} {rule} editor {quick} onclose={() => (open = false)} />{:else}<PanelWait label="Filter rule" />{/if}
		</Popover.Content>
	</Popover.Root>
{/if}
