<!--
  Sorts: cards that read "Priority · P1 first"; later ones break ties in earlier ones. Drag a
  card's grip to reorder. Sorting changes this view only, never the rows' own order. Shared by the
  toolbar's Sort popover and the settings panel's Sort page.
-->
<script lang="ts">
	import { barEdges } from '@parasolui/ui/toolbar'
	import { ParasolIcon } from '@parasolui/ui/icon'
	import { Button } from '@parasolui/ui/button'
	import { shellTooltip } from '@parasolui/ui/desktop'
	import { dragFrom, dropIndex } from '@parasolui/ui/drag'
	import { copySorts, moveSortBefore } from '../core/view'
	import type { SavedViews } from '../saved-views'
	import type { ViewModel } from '../view-model.svelte'
	import { quiet, quietIcon } from '../parts/button-looks'
	import { liftGhost } from '../parts/ghost'
	import PanelPick from './PanelPick.svelte'
	import { dirLabel } from './rule-words'
	import PanelFootActions from './PanelFootActions.svelte'

	let {
		vm,
		views,
	}: {
		/** The view model whose sorts the panel edits. Its view must be `$state` for changes to show. */
		vm: ViewModel
		/** The saved views, so the footer can copy another view's sorts into this one. Leave it out to hide that. */
		views?: SavedViews
	} = $props()

	const sortable = $derived(vm.source.fields.filter((f) => vm.canSortBy(f)))
	const unused = $derived(sortable.filter((f) => !vm.view.sorts.some((s) => s.field === f.id)))
	const DIRS = ['asc', 'desc'] as const

	let box = $state<HTMLElement>()
	let drag = $state<{ id: string; at: number; y: number } | null>(null)
	function grab(e: PointerEvent, id: string) {
		if (e.button !== 0) return
		e.preventDefault()
		let ghost: ReturnType<typeof liftGhost> | null = null
		dragFrom(e, {
			slop: 2,
			start: () => {
				drag = { id, at: -1, y: 0 }
				const el = box?.querySelector<HTMLElement>(`[data-sort-row="${CSS.escape(id)}"]`)
				if (el) ghost = liftGhost([el], e, { axis: 'y' })
			},
			move: (ev) => {
				ghost?.move(ev)
				const els = [...(box?.querySelectorAll<HTMLElement>('[data-sort-row]') ?? [])]
				const at = dropIndex(els, ev.clientY, 'y')
				const ref = els[Math.min(at, els.length - 1)]?.getBoundingClientRect()
				const b = box?.getBoundingClientRect()
				if (!ref || !b || !box) return
				drag = { id, at, y: (at >= els.length ? ref.bottom : ref.top) - b.top + box.scrollTop }
			},
			end: (_, __, cancelled) => {
				const d = drag
				drag = null
				if (!d || d.at < 0 || cancelled) return ghost?.drop('start')
				ghost?.drop(() => box?.querySelector(`[data-sort-row="${CSS.escape(id)}"]`))
				moveSortBefore(vm.view, id, vm.view.sorts[d.at]?.field ?? null)
			},
		})
	}
</script>

<div class="dvp-panel" data-testid="sort-panel">
	<div class="dvp-panel-body relative" bind:this={box}>
		{#each vm.view.sorts as s (s.field)}
			{@const f = vm.field(s.field)}
			{#if f}
				<div class="dvp-card" class:moving={drag?.id === s.field} data-sort-row={s.field} data-testid="sort-rule">
					<!-- svelte-ignore a11y_no_static_element_interactions -->
					<span class="dvp-grip" onpointerdown={(e) => grab(e, s.field)} data-testid="sort-grip-{s.field}"><ParasolIcon name="lucide:grip-vertical" class="size-3.5" /></span>
					<div class="dvp-sentence">
						<PanelPick items={sortable.filter((g) => g.id === s.field || !vm.view.sorts.some((x) => x.field === g.id))} key={(g) => g.id} label={(g) => g.name} icon={vm.icon} selected={(g) => g.id === s.field} onSelect={(g) => (s.field = g.id)} listLabel={vm.words.Properties} placeholder="Find {vm.words.aProperty}">
							{#snippet button({ props })}
								<Button {...props} variant="ghost" size="xs" class="dvp-part dvp-part-prop" aria-label="Sort by: {f.name}" data-testid="sort-field"><ParasolIcon name={vm.icon(f)} class="size-3.5 opacity-60" />{f.name}</Button>
							{/snippet}
						</PanelPick>
						<PanelPick items={[...DIRS]} key={(d) => d} label={(d) => dirLabel(f, d)} search={false} selected={(d) => d === s.dir} onSelect={(d) => (s.dir = d)} listLabel="Direction">
							{#snippet button({ props })}
								<Button {...props} variant="ghost" size="xs" class="dvp-part dvp-part-op" aria-label="Direction: {dirLabel(f, s.dir)}" data-testid="sort-dir">{dirLabel(f, s.dir)}</Button>
							{/snippet}
						</PanelPick>
					</div>
					<Button variant="ghost" size="icon-xs" class={quietIcon} aria-label="Remove this sort" onclick={() => (vm.view.sorts = vm.view.sorts.filter((x) => x !== s))} data-testid="sort-remove" {@attach shellTooltip({ text: 'Remove' })}><ParasolIcon name="lucide:x" class="size-3.5" /></Button>
				</div>
			{/if}
		{:else}
			<p class="dvp-panel-empty">{vm.words.Rows} show in the source's order.</p>
		{/each}
		{#if drag && drag.at >= 0}<div class="dvp-drop" style:top="{drag.y - 3}px"></div>{/if}
	</div>
	<div class="dvp-panel-foot" {@attach barEdges()}>
		<PanelPick items={unused} key={(f) => f.id} label={(f) => f.name} icon={vm.icon} onSelect={(f) => vm.view.sorts.push({ field: f.id, dir: 'asc' })} listLabel={vm.words.Properties} placeholder="Find {vm.words.aProperty}" itemTestid={(f) => `sort-add-${f.id}`}>
			{#snippet button({ props })}
				<Button {...props} variant="ghost" size="sm" class={quiet} disabled={!unused.length} data-testid="sort-add"><ParasolIcon name="lucide:plus" class="size-3.5" />Add a sort</Button>
			{/snippet}
		</PanelPick>
		<span class="flex items-center gap-1">
		{#if vm.view.sorts.length && vm.canSortOnce}
			<!-- Sort once: the sort becomes the rows' own order and goes, so they can be dragged. -->
			<Button variant="ghost" size="sm" class={quiet} onclick={() => vm.sortViewOnce()} data-testid="sort-once" {@attach shellTooltip({ text: 'Keep this order as the manual order and remove the sort' })}><ParasolIcon name="lucide:arrow-down-to-line" class="size-3.5" />Sort once</Button>
		{/if}
		<PanelFootActions {vm} {views} what="sorts" testid="sorts" count={(v) => v.sorts.length} clear={() => (vm.view.sorts = [])} copy={(from) => copySorts(vm.view, from)} />
		</span>
	</div>
</div>
