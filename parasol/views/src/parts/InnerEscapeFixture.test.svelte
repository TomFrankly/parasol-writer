<!-- A dialog holding a page, as ViewHost's modal and the centre peek do: the page sits in the inner-escape box, the Close button outside it. -->
<script lang="ts">
	import * as Dialog from '@parasolui/ui/dialog'
	import { innerEscape } from './inner-escape'

	let { open = $bindable(true) }: { open?: boolean } = $props()
	const esc = innerEscape()
</script>

<Dialog.Root bind:open>
	<Dialog.Content onEscapeKeydown={esc.onEscapeKeydown} look="surface" size="lg" growCard={false} aria-label="Row" data-testid="dialog">
		<div style="display: contents" {@attach esc.attach}>
			<input data-testid="plain" aria-label="Plain" />
			<!-- A property that lets go of its edit: it takes the Escape (Svelte's delegated handler). -->
			<input data-testid="takes" aria-label="Takes Escape" onkeydown={(e) => e.key === 'Escape' && e.preventDefault()} />
			<!-- A picker that closes itself and keeps the key from everything above it. -->
			<input data-testid="stops" aria-label="Stops Escape" {@attach (el) => { const h = (e: KeyboardEvent) => e.key === 'Escape' && (e.preventDefault(), e.stopPropagation()); el.addEventListener('keydown', h); return () => el.removeEventListener('keydown', h) }} />
		</div>
	</Dialog.Content>
</Dialog.Root>
