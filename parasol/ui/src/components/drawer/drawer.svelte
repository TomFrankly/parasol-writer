<!--
  Parasol UI: Drawer.Root. The kit Dialog's root (Bits UI), with the close its Content calls when
  the card is dragged past the close point. `bind:open` as on a Dialog.
-->
<script lang="ts">
	import { Dialog as DialogPrimitive } from 'bits-ui'
	import { setDrawerRoot } from './drawer-context'

	let { open = $bindable(false), ...restProps }: DialogPrimitive.RootProps = $props()

	setDrawerRoot({
		close: () => {
			open = false
			restProps.onOpenChange?.(false)
		},
	})
</script>

<DialogPrimitive.Root bind:open {...restProps} />
