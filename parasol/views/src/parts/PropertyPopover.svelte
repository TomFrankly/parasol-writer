<!--
  Edit property as a popover (a column's header menu, a page's property name, an app's command:
  vm.editProperty), and Delete property's question for a delete the source can't undo or a
  two-way relation (vm.deleteProperty): one place for both, mounted once by ViewHost.

  It scrolls up and down only: a switch's larger hit area (the kit Switch's ::after) at the
  content's right edge reached past the popover and gave it a sideways scroll bar.
-->
<script lang="ts">
	import * as Popover from '@parasolui/ui/popover'
	import * as Dialog from '@parasolui/ui/dialog'
	import { Button } from '@parasolui/ui/button'
	import type { ViewModel } from '../view-model.svelte'
	import PropertyEditor from './PropertyEditor.svelte'

	let {
		vm,
		container = null,
	}: {
		vm: ViewModel
		/** Draws Delete property's question inside this element instead of over the window (ViewHost's `container`). */
		container?: HTMLElement | null
	} = $props()

	const at = $derived(vm.propertyFor)
	function close() {
		vm.propertyFor = null
	}

	const doomed = $derived(vm.deletingField ? vm.field(vm.deletingField) : undefined)
	let asking = $state(false)
	$effect(() => {
		asking = !!doomed
	})
	$effect(() => {
		if (!asking && vm.deletingField) vm.deletingField = null
	})
	const otherDb = $derived(doomed?.reverse ? (vm.source.relationTargets?.().find((t) => doomed.refKinds?.length === 1 && t.kind === doomed.refKinds[0])?.name ?? 'the related database') : '')
	function removeNow(reverse?: 'delete' | 'keep') {
		const f = doomed
		if (!f) return
		vm.deletingField = null
		if (vm.propertyFor?.field === f.id) close()
		if (vm.settings === 'property' && vm.settingsField === f.id) vm.settings = 'fields'
		vm.source.removeField?.(f.id, f.reverse ? { reverse: reverse ?? 'keep' } : undefined)
		vm.tell(`Deleted ${f.name}`, null)
	}
</script>

{#if at && vm.field(at.field)}
	<Popover.Root open onOpenChange={(o) => !o && close()}>
		<Popover.Content customAnchor={at.anchor ?? undefined} side="bottom" align="start" collisionPadding={8} class="parasol-scroll-inset max-h-[calc(var(--bits-popover-content-available-height)/var(--parasol-ui-scale,1))] w-76 overflow-x-hidden overflow-y-auto" aria-label="Edit {vm.words.property}" data-testid="property-popover">
			<PropertyEditor {vm} field={at.field} ondone={close} />
		</Popover.Content>
	</Popover.Root>
{/if}

{#if doomed?.reverse}
	<Dialog.Danger
		bind:open={asking}
		{container}
		title="Delete {doomed.name}?"
		description="{doomed.reverse.name} on {otherDb} lists the same links. Delete it too, or keep it as a one-way relation."
		actionLabel="Delete both"
		onconfirm={() => removeNow('delete')}
		data-testid="prop-delete-confirm"
	>
		{#snippet footerStart()}
			<Button variant="outline" size="sm" onclick={() => removeNow('keep')} data-testid="prop-delete-keep">Keep {doomed.reverse?.name}</Button>
		{/snippet}
	</Dialog.Danger>
{:else if doomed}
	<Dialog.Danger bind:open={asking} {container} title="Delete {doomed.name}?" description="Its values in every {vm.words.row} go with it. This can’t be undone." actionLabel="Delete {vm.words.property}" onconfirm={() => removeNow()} data-testid="prop-delete-confirm" />
{/if}
