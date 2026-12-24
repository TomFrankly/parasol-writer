<!--
  A notes list's Sort: the views' Sort panel under an icon that counts the sorts. The first of the
  list's tools in every kind of workspace, before Search and View Options.
-->
<script lang="ts">
	import { PanelButton } from '@parasolui/ui/panel-button'
	import { SortPanel, type ViewModel } from '@parasolui/views'

	let { vm, align = 'start' }: { vm: ViewModel; align?: 'start' | 'end' } = $props()
</script>

<PanelButton icon="lucide:arrow-down-up" label="Sort" labels="hide" count={vm.view.sorts.length} countText={(n) => (n === 1 ? '1 sort' : `${n} sorts`)} {align} class="w-80" data-testid="sort-notes">
	<SortPanel {vm} />
</PanelButton>
