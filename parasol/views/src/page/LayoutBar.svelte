<!--
  The bar of Customize layout, edited in place (page/layout.ts): while the mode is on, it takes the
  place of the page's top bar (ItemPage's `bar`), so nothing on the page moves or is covered. It
  says what's being changed ("Changes apply to all 12 pages in Projects"), and has Cancel (Esc),
  Apply to all pages (⌘↵, the primary button) and a … menu with Reset to original layout (it still
  needs Apply). As the page narrows the note goes first, then the labels shorten; the bar never
  wraps.

  Esc and ⌘↵ work from anywhere on the page while the mode is on, except inside a menu, a popover
  or a text field (Esc there closes it or puts the text back first).
-->
<script lang="ts">
	import { ParasolIcon } from '@parasolui/ui/icon'
	import { Button } from '@parasolui/ui/button'
	import * as DropdownMenu from '@parasolui/ui/dropdown-menu'
	import { shellTooltip } from '@parasolui/ui/desktop'
	import { bindingKeys } from '@parasolui/ui/actions'
	import { isMacOs } from '@parasolui/ui/shortcut-keys'
	import { quietIcon } from '../parts/button-looks'

	let {
		dbName,
		pages,
		changed = false,
		busy = false,
		onapply,
		oncancel,
		onreset,
	}: {
		/** The database whose pages change. */
		dbName: string
		/** How many pages it has, if known. */
		pages?: number | null
		/** The draft differs from what's applied. */
		changed?: boolean
		/** Applying is on its way. */
		busy?: boolean
		/** Apply to all pages (⌘↵) was chosen. */
		onapply: () => void
		/** Cancel (Esc) was chosen. */
		oncancel: () => void
		/** Reset to original layout was chosen in the ⋯ menu (the draft still needs Apply). */
		onreset: () => void
	} = $props()

	const mac = isMacOs()
	const applyKeys = bindingKeys('Mod+Enter', mac)
	const note = $derived(pages != null ? `Changes apply to all ${pages} ${pages === 1 ? 'page' : 'pages'} in ${dbName}` : `Changes apply to all pages in ${dbName}`)

	/** Inside something with its own Esc and Enter (a menu, a popover, a field, the page's text): those go there. */
	const ownKeys = (t: EventTarget | null) => t instanceof Element && !!t.closest('[role=menu], [role=dialog], [role=listbox], input, textarea, select, [contenteditable=true]')
	function onkeydown(e: KeyboardEvent) {
		if (e.defaultPrevented || e.isComposing) return
		if (e.key === 'Escape' && !ownKeys(e.target)) {
			e.preventDefault()
			e.stopPropagation()
			oncancel()
		} else if (e.key === 'Enter' && (mac ? e.metaKey : e.ctrlKey) && !e.shiftKey && !e.altKey) {
			// ⌘↵ applies from a field too (its text is in the draft as it's typed or on change).
			if (e.target instanceof Element && e.target.closest('[role=menu], [role=dialog]')) return
			e.preventDefault()
			e.stopPropagation()
			;(document.activeElement as HTMLElement | null)?.blur?.()
			if (changed && !busy) onapply()
		}
	}
</script>

<svelte:window onkeydowncapture={onkeydown} />

<div class="dv-lbar" role="toolbar" aria-label="Customize layout" data-testid="layout-bar">
	<ParasolIcon name="lucide:layout-template" class="size-4 shrink-0 text-primary" />
	<span class="dv-lbar-title">Customize layout</span>
	<span class="dv-lbar-note" data-testid="layout-applies">{note}</span>
	<span class="dv-lbar-gap"></span>
	<DropdownMenu.Root>
		<DropdownMenu.Trigger>
			{#snippet child({ props })}
				<Button {...props} variant="ghost" size="icon-sm" class={quietIcon} aria-label="More layout options" data-testid="layout-more" {@attach shellTooltip({ text: 'More' })}><ParasolIcon name="lucide:ellipsis" /></Button>
			{/snippet}
		</DropdownMenu.Trigger>
		<DropdownMenu.Content align="end" class="min-w-72">
			<DropdownMenu.Item onSelect={onreset} data-testid="layout-reset"><ParasolIcon name="lucide:rotate-ccw" />Reset to original layout</DropdownMenu.Item>
			<p class="dv-lbar-menu-note">Puts every property back in one list and leaves only Content. Nothing changes for anyone until you apply.</p>
		</DropdownMenu.Content>
	</DropdownMenu.Root>
	<Button variant="outline" size="sm" onclick={oncancel} data-testid="layout-cancel" {@attach shellTooltip({ text: 'Cancel', keys: 'Esc' })}>Cancel</Button>
	<Button size="sm" disabled={busy || !changed} onclick={onapply} data-testid="layout-apply" {@attach shellTooltip({ text: changed ? 'Apply to all pages' : 'Nothing has changed yet', keys: changed ? applyKeys : undefined })}><span class="dv-lbar-long">Apply to all pages</span><span class="dv-lbar-short">Apply</span></Button>
</div>

<style>
	/* The page's bar, tinted while the mode is on (ItemPage's header holds this). */
	:global(.dv-bar:has(> .dv-lbar)) {
		background: color-mix(in oklab, var(--primary) 8%, var(--background));
		border-bottom-color: color-mix(in oklab, var(--primary) 20%, var(--border));
		padding-inline: var(--parasol-space-3) var(--parasol-space-2);
	}
	.dv-lbar {
		display: flex;
		flex: 1;
		align-items: center;
		gap: var(--parasol-space-2);
		min-width: 0;
		white-space: nowrap;
		container-type: inline-size;
	}
	.dv-lbar-title {
		flex: none;
		font-size: var(--parasol-type-body);
		font-weight: 600;
	}
	.dv-lbar-note {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		color: var(--muted-foreground);
		font-size: var(--parasol-type-label);
	}
	.dv-lbar-gap {
		flex: 1;
	}
	.dv-lbar > :global(*) {
		flex-shrink: 0;
	}
	.dv-lbar > .dv-lbar-note {
		flex-shrink: 1;
	}
	.dv-lbar-short {
		display: none;
	}
	.dv-lbar-menu-note {
		margin: 0;
		padding: var(--parasol-space-1) var(--parasol-space-2) var(--parasol-space-1-5) calc(var(--parasol-space-2) + 1rem + var(--parasol-space-2));
		color: var(--muted-foreground);
		font-size: var(--parasol-type-label);
		white-space: normal;
	}
	/* Narrow: the note goes, then Apply's label shortens. */
	@container (max-width: 520px) {
		.dv-lbar-note {
			display: none;
		}
	}
	@container (max-width: 340px) {
		.dv-lbar-long {
			display: none;
		}
		.dv-lbar-short {
			display: inline;
		}
	}
</style>
