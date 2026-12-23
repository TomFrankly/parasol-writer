<!--
  Custom sort…: sort rules for a Sort once, as the Sort panel builds them (a
  property and a direction each, later ones breaking ties), and Sort, which puts the rows asked for
  (`vm.sortAsk`: a parent's sub-items, a group's rows, or the view's) in that order once. The view's
  own sorts don't change.
-->
<script lang="ts">
	import * as Dialog from '@parasolui/ui/dialog'
	import { ParasolIcon } from '@parasolui/ui/icon'
	import { Button } from '@parasolui/ui/button'
	import { Checkbox } from '@parasolui/ui/checkbox'
	import { shellTooltip } from '@parasolui/ui/desktop'
	import type { SortRule } from './core/view'
	import type { ViewModel } from './view-model.svelte'
	import { quiet, quietIcon } from './parts/button-looks'
	import PanelPick from './toolbar/PanelPick.svelte'
	import { dirLabel } from './toolbar/rule-words'

	let {
		vm,
		container = null,
	}: {
		/** The view's model: the rows it asks to sort (`vm.sortAsk`) and their properties. */
		vm: ViewModel
		/** Draws the dialog inside this element instead of over the window (ViewHost's `container`). */
		container?: HTMLElement | null
	} = $props()

	const ask = $derived(vm.sortAsk)
	const sortable = $derived(vm.source.fields.filter((f) => f.type !== 'image'))
	const DIRS = ['asc', 'desc'] as const
	let rules = $state<SortRule[]>([])
	let deep = $state(true)
	$effect(() => {
		if (!ask) return
		rules = vm.primary ? [{ field: vm.primary.id, dir: 'asc' }] : []
		deep = ask.subitems ?? true
	})
	const unused = $derived(sortable.filter((f) => !rules.some((r) => r.field === f.id)))
	const deepens = $derived(!!ask && !!vm.view.subitems && ask.parent === undefined)
	const what = $derived(!ask ? '' : ask.parent !== undefined ? `the sub-items of ${vm.title(ask.parent) || 'Untitled'}` : ask.group !== undefined ? `the ${vm.result.groups?.find((g) => g.key === ask.group)?.label ?? ''} group` : 'this view')

	function sort() {
		if (!ask) return
		vm.sortOnce($state.snapshot(rules), { ...ask, subitems: deepens && deep })
		vm.sortAsk = null
	}
</script>

<Dialog.Root open={!!ask} onOpenChange={(o) => !o && (vm.sortAsk = null)}>
	<Dialog.Content look="surface" size="md" growCard={false} {container} data-testid="sort-once-dialog">
		{#if ask}
			<Dialog.Header>
				<Dialog.Title>Custom sort</Dialog.Title>
				<Dialog.Description>Puts {what} in this order once. The view stays in manual order, so you can still drag them.</Dialog.Description>
			</Dialog.Header>
			<Dialog.Body>
				<ul class="dv-rules">
					{#each rules as r, i (r.field)}
						{@const f = vm.field(r.field)}
						{#if f}
							<li data-testid="sort-once-rule">
								<span class="dv-then">{i ? 'then' : 'Sort by'}</span>
								<PanelPick items={sortable.filter((g) => g.id === r.field || !rules.some((x) => x.field === g.id))} key={(g) => g.id} label={(g) => g.name} icon={vm.icon} selected={(g) => g.id === r.field} onSelect={(g) => (r.field = g.id)} listLabel={vm.words.Properties} placeholder="Find {vm.words.aProperty}">
									{#snippet button({ props })}
										<Button {...props} variant="outline" class="min-w-0 flex-1 justify-start gap-1.5 font-normal" aria-label="Sort by: {f.name}" data-testid="sort-once-field"><ParasolIcon name={vm.icon(f)} class="size-3.5 opacity-60" />{f.name}</Button>
									{/snippet}
								</PanelPick>
								<PanelPick items={[...DIRS]} key={(d) => d} label={(d) => dirLabel(f, d)} search={false} selected={(d) => d === r.dir} onSelect={(d) => (r.dir = d)} listLabel="Direction">
									{#snippet button({ props })}
										<Button {...props} variant="outline" class="w-36 justify-start font-normal" aria-label="Direction: {dirLabel(f, r.dir)}" data-testid="sort-once-dir">{dirLabel(f, r.dir)}</Button>
									{/snippet}
								</PanelPick>
								<Button variant="ghost" size="icon-sm" class={quietIcon} aria-label="Remove this rule" disabled={rules.length === 1} onclick={() => rules.splice(i, 1)} {@attach shellTooltip({ text: 'Remove' })}><ParasolIcon name="lucide:x" class="size-4" /></Button>
							</li>
						{/if}
					{/each}
				</ul>
				<PanelPick items={unused} key={(f) => f.id} label={(f) => f.name} icon={vm.icon} onSelect={(f) => rules.push({ field: f.id, dir: 'asc' })} listLabel={vm.words.Properties} placeholder="Find {vm.words.aProperty}">
					{#snippet button({ props })}
						<Button {...props} variant="ghost" size="sm" class="{quiet} mt-1" disabled={!unused.length} data-testid="sort-once-add"><ParasolIcon name="lucide:plus" class="size-4" />Add a rule</Button>
					{/snippet}
				</PanelPick>
				{#if deepens}
					<label class="dv-deep"><Checkbox bind:checked={deep} data-testid="sort-once-deep" />Sort sub-items too</label>
				{/if}
			</Dialog.Body>
			<Dialog.Footer>
				<Dialog.Cancel>Cancel</Dialog.Cancel>
				<Dialog.Action onclick={sort} disabled={!rules.length} data-testid="sort-once-go">Sort</Dialog.Action>
			</Dialog.Footer>
		{/if}
	</Dialog.Content>
</Dialog.Root>

<style>
	.dv-rules {
		display: flex;
		flex-direction: column;
		gap: var(--parasol-space-1-5);
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.dv-rules li {
		display: flex;
		align-items: center;
		gap: var(--parasol-space-1-5);
	}
	.dv-then {
		flex: none;
		width: 4rem;
		color: var(--muted-foreground);
		font-size: var(--parasol-text-label);
	}
	.dv-deep {
		display: flex;
		align-items: center;
		gap: var(--parasol-space-2);
		margin-top: var(--parasol-space-3);
		font-size: var(--parasol-text-label);
	}
</style>
