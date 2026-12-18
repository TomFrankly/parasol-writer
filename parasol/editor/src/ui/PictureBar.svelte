<!--
  @component
  A picture's bar in the page editor (picture-bar.svelte.ts mounts it into the picture's
  frame when PageEditor's `pictureBar` is on): the kit's ActionBar in the top-right corner, shown on
  hover or focus, with **Caption** (while there is none), **Expand** (the lightbox), **Link**,
  **Copy image** and **Download**, and a ⋯ menu that lists them again with **Alt text**, **Open
  link** (when it has one), **Duplicate** and **Delete**, as Notion's picture menu does.

  - Alt text and Link each open a small flyout under the bar: a field saved with Enter or Done (one
    undo step), Escape leaves it as it was. Alt text goes into the Markdown as `![alt](src)`, a link
    around it as `[![alt](src)](href)`.
  - Delete moves the picture's file to the app's trash too, when the app can (`MediaPaths.trash`);
    Backspace on the selected picture only takes it out of the page.
  - On a read-only page only Expand, Copy image, Download and Open link work.

  Built on the kit's ActionBar and Popover.
-->
<script lang="ts">
	import { ActionBar, type BarAction } from '@parasolui/ui/action-bar'
	import * as DropdownMenu from '@parasolui/ui/dropdown-menu'
	import { ParasolIcon } from '@parasolui/ui/icon'
	import * as Popover from '@parasolui/ui/popover'
	import { Textarea } from '@parasolui/ui/textarea'
	import { Input } from '@parasolui/ui/input'
	import { Button } from '@parasolui/ui/button'
	import { copyPicture, downloadPicture } from '@parasolui/ui/picture'
	import { openLightbox } from '@parasolui/ui/lightbox'
	import type { PictureControl, PictureLook } from '../extensions/media'
	import { safeHref } from '../extensions/link'

	let { look, control, anchor }: { look: PictureLook; control: PictureControl; anchor: HTMLElement } = $props()

	/** The open flyout. */
	let flyout = $state<'alt' | 'link' | null>(null)
	let draft = $state('')
	/** Escape closes without saving. */
	let cancelled = false
	/** Copy image just worked: its icon is a check for a moment. */
	let copied = $state(false)
	let copiedTimer: ReturnType<typeof setTimeout> | undefined

	function openFlyout(which: 'alt' | 'link') {
		if (!control.look().editable) return
		draft = which === 'alt' ? look.alt : look.link
		cancelled = false
		flyout = which
	}
	function save(which: 'alt' | 'link') {
		if (which === 'alt') {
			if (draft.replace(/\s+/g, ' ').trim() !== look.alt) control.setAlt(draft)
		} else if (draft.trim() !== look.link) control.setLink(draft.trim() || null)
	}
	/** Enter or Done saves; Escape doesn't. Either way it's closed once. */
	function close(keep: boolean) {
		if (keep && !cancelled && flyout) save(flyout)
		cancelled = true
		flyout = null
	}
	function removeLink() {
		cancelled = true
		flyout = null
		control.setLink(null)
	}

	async function copy() {
		if (!(await copyPicture({ src: look.file, title: look.alt }))) return
		copied = true
		clearTimeout(copiedTimer)
		copiedTimer = setTimeout(() => (copied = false), 1500)
	}
	const openLink = () => {
		const href = safeHref(look.link)
		if (href) window.open(href, '_blank', 'noopener,noreferrer')
	}

	const actions = $derived.by((): BarAction[] => {
		const list: BarAction[] = []
		if (!look.caption) list.push({ id: 'caption', label: 'Caption', icon: 'lucide:captions', enabled: () => look.editable, run: () => control.caption() })
		list.push({ id: 'expand', label: 'Expand', icon: 'lucide:maximize-2', enabled: () => !!control.img().currentSrc, run: () => void openLightbox(control.img()) })
		list.push({ id: 'link', label: look.link ? 'Edit link' : 'Add link', icon: 'lucide:link', enabled: () => look.editable, run: () => openFlyout('link') })
		list.push({ id: 'copy', label: copied ? 'Copied' : 'Copy image', icon: copied ? 'lucide:check' : 'lucide:copy', enabled: () => !!look.file, run: () => void copy() })
		list.push({ id: 'download', label: 'Download', icon: 'lucide:download', enabled: () => !!look.file, run: () => void downloadPicture({ src: look.file, title: look.alt }) })
		return list
	})
	const more = $derived.by((): BarAction[] => {
		const list: BarAction[] = [{ id: 'alt', label: look.alt ? 'Edit alt text' : 'Add alt text', icon: 'lucide:text-quote', enabled: () => look.editable, run: () => openFlyout('alt') }]
		if (look.link) list.push({ id: 'open-link', label: 'Open link', icon: 'lucide:external-link', run: openLink })
		return list
	})
</script>

<ActionBar label="Image" {actions} {more} menuAll data-testid="picture-bar">
	{#snippet menuEnd()}
		<DropdownMenu.Item disabled={!look.editable} onSelect={() => control.duplicate()} data-testid="picture-bar-duplicate"><ParasolIcon name="lucide:copy-plus" />Duplicate</DropdownMenu.Item>
		<DropdownMenu.Item variant="destructive" disabled={!look.editable} onSelect={() => void control.remove(true)} data-testid="picture-bar-delete"><ParasolIcon name="lucide:trash-2" />Delete</DropdownMenu.Item>
	{/snippet}
</ActionBar>

<Popover.Root
	bind:open={
		() => flyout !== null,
		(v) => {
			if (v) return
			// Closed by a click outside: what's typed is kept, as Notion's and Google Docs' alt fields do.
			close(true)
		}
	}
>
	<Popover.Content
		customAnchor={anchor}
		align="end"
		class="w-72"
		data-testid={flyout === 'link' ? 'picture-link' : 'picture-alt'}
		onCloseAutoFocus={(e) => {
			e.preventDefault()
			control.select()
		}}
	>
		{#if flyout === 'link'}
			<label class="flex flex-col gap-1.5">
				<span class="text-label font-medium">Link</span>
				<Input
					bind:value={draft}
					type="url"
					placeholder="Paste a link"
					data-testid="picture-link-field"
					onkeydown={(e: KeyboardEvent) => {
						if (e.key === 'Enter' && !e.isComposing) {
							e.preventDefault()
							close(true)
						} else if (e.key === 'Escape') {
							e.preventDefault()
							close(false)
						}
					}}
				/>
			</label>
			<div class="flex justify-end gap-2">
				{#if look.link}<Button size="sm" variant="ghost" onclick={removeLink} data-testid="picture-link-remove">Remove link</Button>{/if}
				<Button size="sm" onclick={() => close(true)} data-testid="picture-link-done">Done</Button>
			</div>
		{:else}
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
		{/if}
	</Popover.Content>
</Popover.Root>
