<!--
  Asks before Temporary Notes closes: its notes live only in this window, so closing deletes them,
  with no Trash and no undo. Export Folder keeps a copy first.
-->
<script lang="ts" module></script>

<script lang="ts">
	import * as Dialog from '@parasolui/ui/dialog'
	import { Button } from '@parasolui/ui/button'

	export type CloseAsk = { notes: number; exportFirst: () => void; go: () => void }

	let { ask = $bindable(null) }: { ask?: CloseAsk | null } = $props()

	function run(pick: 'exportFirst' | 'go') {
		const a = ask
		ask = null
		a?.[pick]()
	}
</script>

<Dialog.Root bind:open={() => !!ask, (v) => !v && (ask = null)}>
	<Dialog.Content placement="card" variant="confirm" showCloseButton={false} growCard={false} data-testid="close-temporary">
		<Dialog.Title>Delete Temporary Notes?</Dialog.Title>
		<Dialog.Description>
			{ask?.notes === 1 ? 'Its note is' : `Its ${ask?.notes.toLocaleString()} notes are`} kept only in this window, so closing deletes {ask?.notes === 1 ? 'it' : 'them'}. This can’t be undone.
		</Dialog.Description>
		<Dialog.Footer>
			<Button variant="outline" onclick={() => (ask = null)}>Cancel</Button>
			<Button variant="outline" onclick={() => run('exportFirst')} data-testid="close-temporary-export">Export Folder</Button>
			<Dialog.Action destructive onclick={() => run('go')} data-testid="close-temporary-go">Delete Notes</Dialog.Action>
		</Dialog.Footer>
	</Dialog.Content>
</Dialog.Root>
