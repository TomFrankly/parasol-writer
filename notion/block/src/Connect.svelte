<!-- The first visit in a browser: asks for the connection's token, which notes' text needs. -->
<script lang="ts">
	import { Button } from '@parasolui/ui/button'
	import { Input } from '@parasolui/ui/input'

	let { onconnect, oncancel }: { onconnect: (token: string) => void; oncancel?: () => void } = $props()
	let typed = $state('')
</script>

<main class="fixed inset-0 z-50 flex flex-col items-center justify-center bg-background p-6">
	<form
		class="flex w-full max-w-sm flex-col gap-3"
		onsubmit={(e) => {
			e.preventDefault()
			if (typed.trim()) onconnect(typed.trim())
		}}
	>
		<h1 class="text-title font-semibold">Connect to Notion</h1>
		<p class="text-body text-muted-foreground">Notion lets a block read a page’s name and properties, not its text. Paste the token of an internal connection that has access to this database only. It stays in this browser.</p>
		<Input type="password" bind:value={typed} placeholder="Connection token" aria-label="Connection token" autocomplete="off" />
		<Button type="submit" disabled={!typed.trim()}>Connect</Button>
		{#if oncancel}<Button type="button" variant="ghost" onclick={oncancel}>Cancel</Button>{/if}
	</form>
</main>
