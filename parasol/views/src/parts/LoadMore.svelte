<!--
  Load more: the button under a view's rows, or under one group's, while its load limit keeps some
  back (ViewConfig.loadLimit, as Notion's). A press shows the limit's number of rows more, in that
  group only (`group` is its key; left out for a view without groups). The layouts draw it where
  the rows end: a table and a list as a row of their own, a board at the foot of a column (on a
  board with sub-groups, at the foot of each sub-group's column: `subgroup` is its key).
-->
<script lang="ts">
	import { ParasolIcon } from '@parasolui/ui/icon'
	import { Button } from '@parasolui/ui/button'
	import type { ViewModel } from '../view-model.svelte'

	let { vm, group, subgroup, class: cls = '' }: {
		/** The view model whose rows it loads. */
		vm: ViewModel
		/** The group whose rows it loads; left out for a view without groups. */
		group?: string
		/** On a board with sub-groups: the sub-group whose part of the group it loads. */
		subgroup?: string
		/** Classes added to the button. */
		class?: string
	} = $props()
</script>

<Button variant="ghost" size="sm" class={['gap-1.5 font-normal text-muted-foreground', cls]} onclick={() => vm.loadMore(group, subgroup)} data-testid="load-more" data-group={group} data-subgroup={subgroup}><ParasolIcon name="lucide:arrow-down" class="size-3.5" />Load more</Button>
