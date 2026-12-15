<!--
  New group: a button that turns into a name field; Enter makes the group (ViewModel.addGroup, a
  new option on the property the view groups by), Esc or leaving the field empty puts the button
  back. At the end of a grouped list, and in the Group panel.
-->
<script lang="ts">
	import { ParasolIcon } from '@parasolui/ui/icon'
	import { Button } from '@parasolui/ui/button'
	import { Input } from '@parasolui/ui/input'
	import type { ViewModel } from '../view-model.svelte'
	import { panelField, quiet } from './button-looks'

	let { vm, class: cls = '' }: {
		/** The view model the group is added to (ViewModel.addGroup). */
		vm: ViewModel
		/** Classes added to the button and to the name field that takes its place. */
		class?: string
	} = $props()

	let naming = $state(false)
	let name = $state('')
	const focus = (el: HTMLInputElement) => {
		queueMicrotask(() => el.focus())
	}
	function done(make: boolean) {
		if (make && name.trim()) vm.addGroup(name)
		naming = false
		name = ''
	}
</script>

{#if naming}
	<Input class="{panelField} {cls}" bind:value={name} placeholder="Group name" aria-label="New group name" data-testid="new-group-name" {@attach focus} onkeydown={(e) => (e.key === 'Enter' ? (e.preventDefault(), done(true)) : e.key === 'Escape' && (e.preventDefault(), e.stopPropagation(), done(false)))} onblur={() => done(true)} />
{:else}
	<Button variant="ghost" size="sm" class="{quiet} {cls}" onclick={() => (naming = true)} data-testid="new-group"><ParasolIcon name="lucide:plus" class="size-3.5" />New group</Button>
{/if}
