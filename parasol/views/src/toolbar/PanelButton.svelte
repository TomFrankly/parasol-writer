<!--
  A toolbar button that opens one of the view's panels (Properties, Filter, Sort…): the kit's
  PanelButton, icon-only (the label is its tooltip and name) and opening at its end, as the
  panels sit at the right of the toolbar, with its `open` mapped onto the view model. Which panel is open lives there, so
  only one is open at a time and a column's menu can open Filter too.
-->
<script lang="ts">
	import type { Snippet } from 'svelte'
	import { PanelButton } from '@parasolui/ui/panel-button'
	import type { IconName } from '@parasolui/ui/icon'
	import type { Panel, ViewModel } from '../view-model.svelte'

	let { vm, id, icon, label, count = 0, countText, active = false, width = 'w-80', keys, children }: { vm: ViewModel; id: Exclude<Panel, null>; icon: IconName; label: string; count?: number; countText?: (n: number) => string; /** On, with nothing to count (Group). */ active?: boolean; width?: string; /** The key that opens it, for its tooltip. */ keys?: string; children: Snippet } = $props()
</script>

<PanelButton {icon} {label} {count} {countText} {active} {keys} labels="hide" align="end" class={width} data-testid="panel-{id}" bind:open={() => vm.panel === id, (o) => (vm.panel = o ? id : vm.panel === id ? null : vm.panel)}>
	{@render children()}
</PanelButton>
