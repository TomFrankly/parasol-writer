<!--
  Change Icon from a sidebar row's menu: the icon picker beside the row (FolderNav's folders and tags, PageTree's folders,
  pages and tags). `pick` opens it once the menu has closed.
-->
<script lang="ts" module>
	import type { IconValue } from '@parasolui/ui/icon-value'
	export type IconAsk = { label: string; /** The row it opens beside. */ row: () => HTMLElement | null; value: () => IconValue; set: (icon: IconValue | null) => void; /** The picker closed on a pick: focus goes back to the row. */ done?: () => void }
</script>

<script lang="ts">
	import { tick } from 'svelte'
	import * as Popover from '@parasolui/ui/popover'
	import { sameIcon } from '@parasolui/ui/icon-value'
	import { picker } from '@parasolui/ui/icon-picker/picker'

	// workaround: IconPicker opens only from its own button, so a row's menu anchors one in a Popover.
	let ask = $state.raw<IconAsk | null>(null)
	/** Fetches the picker's code (its own chunk), as a menu with Change Icon opens. */
	export const preload = () => picker.preload()
	export function pick(what: IconAsk) {
		// After the menu has closed and put focus back on its row, so the picker's search keeps it, and once the picker's code is in.
		const loaded = picker.load()
		requestAnimationFrame(() => requestAnimationFrame(() => void loaded.then((ok) => ok && (ask = what))))
	}
	function picked(icon: IconValue | null) {
		const now = ask
		if (!now) return
		const was = now.value()
		now.set(icon)
		// Color recolors the icon shown, and Background gives an emoji its tile: the picker stays open
		// for the icon itself (as EditableIcon's).
		if (icon && sameIcon(icon, was)) return
		ask = null
		void tick().then(() => now.done?.())
	}
	let content = $state<HTMLElement | null>(null)
	/** Its search takes focus (not the popover's first button). */
	function focusSearch(e: Event) {
		e.preventDefault()
		requestAnimationFrame(() => content?.querySelector<HTMLInputElement>('input')?.focus())
	}
</script>

<Popover.Root bind:open={() => !!ask, (v) => !v && (ask = null)}>
	<Popover.Content bind:ref={content} customAnchor={ask?.row() ?? null} side="right" align="start" class="h-[min(26rem,70vh)] w-[min(24rem,calc(100vw-1rem))] p-0" trapFocus={false} onOpenAutoFocus={focusSearch} aria-label="Change the {ask?.label.toLowerCase()}" data-testid="icon-picker">
		{#if ask && picker.current}
			{@const IconPicker = picker.current}
			<IconPicker value={ask.value()} label={ask.label} backgrounds onpick={(icon) => picked(icon)} onremove={() => picked(null)} />
		{/if}
	</Popover.Content>
</Popover.Root>
