<!--
  Asks before a big folder goes to the Trash: one with many notes in it, or files Parasol Writer
  doesn't show (pictures, code, anything not a note), which go with it. It can be put back from
  the Trash, so ↵ confirms. A small folder of notes goes without asking (the toast has Undo).
-->
<script lang="ts" module></script>

<script lang="ts">
	import * as Dialog from '@parasolui/ui/dialog'
	import { Button } from '@parasolui/ui/button'

	export type TrashAsk = { name: string; notes: number; folders: number; other: number; go: () => void }

	let { ask = $bindable(null) }: { ask?: TrashAsk | null } = $props()

	const plural = (n: number, one: string, many: string) => `${n.toLocaleString()} ${n === 1 ? one : many}`
	const parts = $derived(
		ask
			? [
					ask.notes && plural(ask.notes, 'note', 'notes'),
					ask.folders && plural(ask.folders, 'folder', 'folders'),
					ask.other && plural(ask.other, 'other file', 'other files'),
				].filter(Boolean)
			: [],
	)
	function confirm() {
		const go = ask?.go
		ask = null
		go?.()
	}
</script>

<Dialog.Root bind:open={() => !!ask, (v) => !v && (ask = null)}>
	<Dialog.Content placement="card" variant="confirm" showCloseButton={false} growCard={false} data-testid="trash-confirm">
		<Dialog.Title>Move “{ask?.name}” to the Trash?</Dialog.Title>
		<Dialog.Description>
			It has {parts.join(', ')} in it{ask?.other ? ', some of which Parasol Writer doesn’t show' : ''}. You can put it back from the Trash for 30 days.
		</Dialog.Description>
		<Dialog.Footer>
			<Button variant="outline" onclick={() => (ask = null)}>Cancel</Button>
			<Dialog.Action destructive undoable onclick={confirm} data-testid="trash-confirm-go">Move to Trash</Dialog.Action>
		</Dialog.Footer>
	</Dialog.Content>
</Dialog.Root>
