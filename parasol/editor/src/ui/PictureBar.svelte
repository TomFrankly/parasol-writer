<!--
  @component
  A picture's bar in the page editor (picture-bar.svelte.ts mounts it into the picture's
  frame when PageEditor's `pictureBar` is on): the kit's ActionBar in the top-right corner, shown on
  hover or focus, with **Caption** (while there is none), **Alt text** and **Download**. Alt text
  opens a small flyout under the bar: a field holding the picture's alt text, saved with Enter or
  Done (one undo step, "Alt text"), Escape leaves it as it was. Alt text goes into the Markdown as
  `![alt](src)`. On a read-only page only Download works.

  After Bifocal's picture tools (floating-toolbar.ts: the imageAlt flyout, onDownloadImage), on the
  kit's ActionBar and Popover.
-->
<script lang="ts">
	import { ActionBar, type BarAction } from '@parasolui/ui/action-bar'
	import * as Popover from '@parasolui/ui/popover'
	import { Textarea } from '@parasolui/ui/textarea'
	import { Button } from '@parasolui/ui/button'
	import { downloadPicture } from '@parasolui/ui/picture'
	import type { PictureControl, PictureLook } from '../extensions/media'

	let { look, control, anchor }: { look: PictureLook; control: PictureControl; anchor: HTMLElement } = $props()

	let open = $state(false)
	let draft = $state('')
	/** Escape closes without saving. */
	let cancelled = false

	function openAlt() {
		if (!control.look().editable) return
		draft = look.alt
		cancelled = false
		open = true
	}
	function save() {
		if (draft.replace(/\s+/g, ' ').trim() !== look.alt) control.setAlt(draft)
	}
	/** Enter or Done saves; Escape doesn't. Either way it's closed once. */
	function close(keep: boolean) {
		if (keep && !cancelled) save()
		cancelled = true
		open = false
	}

	const actions = $derived.by((): BarAction[] => {
		const list: BarAction[] = []
		if (!look.caption) list.push({ id: 'caption', label: 'Caption', icon: 'lucide:captions', enabled: () => look.editable, run: () => control.caption() })
		list.push({ id: 'alt', label: look.alt ? 'Edit alt text' : 'Add alt text', icon: 'lucide:text-quote', enabled: () => look.editable, run: openAlt })
		list.push({ id: 'download', label: 'Download', icon: 'lucide:download', enabled: () => !!look.file, run: () => void downloadPicture({ src: look.file, title: look.alt }) })
		return list
	})
</script>

<ActionBar label="Image" {actions} data-testid="picture-bar" />

<Popover.Root
	bind:open={
		() => open,
		(v) => {
			if (v) return void (open = true)
			// Closed by a click outside: what's typed is kept, as Notion's and Google Docs' alt fields do.
			close(true)
		}
	}
>
	<Popover.Content
		customAnchor={anchor}
		align="end"
		class="w-72"
		data-testid="picture-alt"
		onCloseAutoFocus={(e) => {
			e.preventDefault()
			control.select()
		}}
	>
		<label class="flex flex-col gap-1.5">
			<span class="text-label font-medium">Alt text</span>
			<Textarea
				bind:value={draft}
				rows={2}
				class="min-h-0"
				placeholder="Describe the image"
				data-testid="picture-alt-field"
				onkeydown={(e: KeyboardEvent) => {
					if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
						e.preventDefault()
						close(true)
					} else if (e.key === 'Escape') {
						e.preventDefault()
						close(false)
					}
				}}
			/>
		</label>
		<p class="text-label text-muted-foreground">Read out by screen readers, and shown when the image can't load.</p>
		<div class="flex justify-end">
			<Button size="sm" onclick={() => close(true)} data-testid="picture-alt-done">Done</Button>
		</div>
	</Popover.Content>
</Popover.Root>
