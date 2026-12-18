<script lang="ts">
	import { Popover } from './host'
	import { sheetAnchor } from './sheetAnchor'
	import { Button } from './host'
	import { ParasolIcon as Icon } from '@parasolui/ui/icon'

	type Props = {
		type: string
		/** The formula sheet the popover hangs from. */
		sheet: HTMLElement | null
		onClose: () => void
	}

	let { type, sheet, onClose }: Props = $props()

	const NOTES: Record<string, { title: string; lead: string; more: string }> =
		{
			number: {
				title: 'Type will be coerced to text',
				lead: 'This formula returns a number, but the field containing it only accepts text. Therefore, the number will be converted to text.',
				more: 'In a number field, the formula would return a number.',
			},
			boolean: {
				title: 'Type will be coerced to text',
				lead: 'This formula returns a boolean, but the field containing it only accepts text. Therefore, the boolean will be converted to text.',
				more: 'In a checkbox field, the formula would return a boolean.',
			},
			date: {
				title: 'Type will be coerced to text',
				lead: 'This formula returns a date, but the field containing it only accepts text. Therefore, the date will be converted to text.',
				more: 'In a date field, the formula would return a date.',
			},
			list: {
				title: 'Type will be coerced to text',
				lead: 'This formula returns a list, but the field containing it only accepts text. Therefore, the list will be converted to text.',
				more: 'In a multi-select field, the formula would return a list.',
			},
		}

	const note = $derived(
		NOTES[type] ?? {
			title: 'Type will be coerced to text',
			lead: 'This formula returns a value the field cannot store. The field only accepts text, so the result will be converted to text.',
			more: 'In a field of the matching type, the formula would return that value.',
		},
	)

	const anchor = sheetAnchor(() => sheet)
	/** Layout px: no wider than the sheet it hangs from (the content is zoomed to the card's scale). */
	const width = Math.min(380, (sheet?.getBoundingClientRect().width ?? 380) - 32)
</script>

<Popover.Root
	open
	onOpenChange={(open) => {
		if (!open) onClose()
	}}>
	<Popover.Content
		customAnchor={anchor}
		side="bottom"
		align="center"
		sideOffset={16}
		collisionPadding={16}
		trapFocus={false}
		data-formula-panel="type-note"
		role="dialog"
		aria-labelledby="formula-type-note-title"
		class="formula-panel gap-0 overflow-hidden p-0"
		style="width: {width}px; max-height: calc(var(--bits-popover-content-available-height) / var(--formula-ui-scale, 1))"
		tabindex={-1}
		onOpenAutoFocus={(event) => {
			// The panel is a dialog: focus goes in (so its text and Close can be read and reached),
			// and onClose puts it back on the formula (FormulaEditor.closePanels).
			event.preventDefault()
			document.querySelector<HTMLElement>('[data-formula-panel="type-note"]')?.focus({ preventScroll: true })
		}}
		onCloseAutoFocus={(event) => event.preventDefault()}
		onmousedown={(event: MouseEvent) => event.stopPropagation()}>
		<header>
			<h2 id="formula-type-note-title">{note.title}</h2>
			<Button
				variant="ghost"
				size="icon-xs"
				class="size-[calc(var(--formula-icon-button-sm)/min(var(--formula-ui-scale,1),1))] rounded-lg text-muted-foreground shrink-0"
				aria-label="Close"
				onclick={(event: MouseEvent) => {
					event.preventDefault()
					event.stopPropagation()
					onClose()
				}}>
				<Icon name="lucide:x" />
			</Button>
		</header>
		<div class="body">
			<p>{note.lead}</p>
			<p>{note.more}</p>
		</div>
	</Popover.Content>
</Popover.Root>

<style>
	header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		padding: 12px 12px 12px 16px;
		border-bottom: 1px solid var(--formula-edge-hair);
	}

	h2 {
		margin: 0;
		font-size: var(--formula-type-title);
		font-weight: 600;
	}

	.body {
		display: flex;
		flex-direction: column;
		gap: 8px;
		padding: 14px 16px 16px;
	}

	p {
		margin: 0;
		font-size: var(--formula-type-body);
		line-height: 1.5;
	}
</style>
