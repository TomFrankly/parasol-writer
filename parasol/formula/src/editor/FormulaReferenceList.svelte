<script lang="ts">
	import { shellTooltip } from './host'
	import { untrack } from 'svelte'
	import { Button as KitButton } from './host'
	import { revealRow } from '@parasolui/ui/list'
	import type { Attachment } from 'svelte/attachments'
	import { pointerIntent } from '@parasolui/ui/pointer'
	import { listboxProps, optionProps } from '@parasolui/ui/a11y'
	import { ParasolIcon as Icon } from '@parasolui/ui/icon'
	import type { FormulaListBlock, FormulaListRow } from './referenceFilter'
	import { isIconImage, optionChipBackground } from './optionChip'

	type Props = {
		blocks: FormulaListBlock[]
		highlight: number
		onToggle: (section: string) => void
		onHighlight: (index: number) => void
		onInsert: (row: FormulaListRow) => void
		onDocs: (row: FormulaListRow) => void
		/** Shown while the list holds a property's options. */
		scope?: { label: string; hint: string; onBack: () => void } | null
		/** Extra behaviour for the rows' scroller (the launcher's edge fades). */
		listAttach?: Attachment<HTMLElement>
		/** Scrolls the highlighted row into view; defaults to revealRow. */
		reveal?: (list: HTMLElement, row: Element | null) => void
		/**
		 * Id prefix of this list's parts: each section is a listbox `${listId}-s<n>` and each row
		 * `${listId}-option-<n>`. The formula field names the highlighted row with
		 * aria-activedescendant (focus stays in the field).
		 */
		listId?: string
		/** Offers an Info button on the highlighted row (off when a docs pane follows the highlight). */
		info?: boolean
		/** What the list is filtered by: a change scrolls back to the top (the first row is highlighted by the owner). */
		query?: string
	}

	let {
		blocks,
		highlight,
		onToggle,
		onHighlight,
		onInsert,
		onDocs,
		scope = null,
		listAttach,
		reveal,
		listId = 'formula-list',
		info = true,
		query = '',
	}: Props = $props()

	const sectionListId = (blockIndex: number) => `${listId}-s${blockIndex}`

	let scroller: HTMLDivElement | null = $state(null)

	function summary(row: FormulaListRow): string {
		if (row.kind === 'var') return row.value || 'Empty'
		if (row.kind === 'const') return row.description
		if (row.kind === 'choice') return ''
		return row.description
	}

	function flatIndex(blockIndex: number, rowIndex: number): number {
		let index = rowIndex
		for (let i = 0; i < blockIndex; i++) index += blocks[i].rows.length
		return index
	}

	/** The last highlight came from a key: that row shows the focus ring. */
	let keyboard = $state(false)
	/** The row the pointer just took, so its highlight isn't counted as a key's. */
	let pointed = -2
	let lastQuery: string | undefined
	$effect(() => {
		const h = highlight
		const q = query
		untrack(() => {
			if (q !== lastQuery) {
				// Typing starts over at the top, on the first match (design rule 22).
				const first = lastQuery === undefined
				lastQuery = q
				keyboard = false
				pointed = -2
				if (scroller && !first) scroller.scrollTop = 0
				return
			}
			keyboard = h !== pointed && h >= 0
			pointed = -2
		})
	})

	$effect(() => {
		highlight
		const node = scroller
		if (!node) return
		queueMicrotask(() => {
			const row = node.querySelector('.row.hl')
			if (reveal) reveal(node, row)
			else revealRow(node, row, '.row')
		})
	})
</script>

<div class="formula-list">
	{#if scope}
		<div class="scope">
			<button
				type="button"
				class="back formula-reference-list-back"
				onmousedown={(event) => event.preventDefault()}
				onclick={scope.onBack}>
				<span class="back-arrow" aria-hidden="true">←</span>
				Back
			</button>
			<span class="scope-label">{scope.label}</span>
			<span class="scope-hint">{scope.hint}</span>
		</div>
	{/if}
	<!-- Only a real pointer move takes the highlight from the keyboard (design rule 21). -->
	<div
		class="rows"
		bind:this={scroller}
		{@attach listAttach}
		{@attach pointerIntent({
			rows: '.row[data-index]',
			onhover: (row) => {
				pointed = Number(row.dataset.index)
				if (pointed === highlight) keyboard = false
				onHighlight(pointed)
			},
		})}>
		{#if blocks.length === 0}
			<p class="empty-note">{scope ? 'Nothing found. Keep typing to make one.' : 'Nothing matches.'}</p>
		{:else}
			{#each blocks as block, blockIndex (block.section)}
				{#if !scope}
				<button
					type="button"
					class={['section formula-reference-list-section', (!block.open) && 'closed']}
					id="{sectionListId(blockIndex)}-h"
					aria-expanded={block.open}
					aria-controls={sectionListId(blockIndex)}
					onmousedown={(event) => event.preventDefault()}
					onkeydown={(event) => {
						// ← collapses and → expands the focused section (a disclosure); ↑ ↓ fall through to
						// the sheet, which hands them back to the formula and its list (CE-9).
						if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return
						if (event.key === 'ArrowLeft' && block.open) onToggle(block.section)
						else if (event.key === 'ArrowRight' && !block.open) onToggle(block.section)
						else if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
						event.preventDefault()
						event.stopPropagation()
					}}
					onclick={() => onToggle(block.section)}>
					<span class="chevron"></span>
					{block.section}
				</button>
				{/if}
				{#if block.open}
					<!-- A listbox holds only options: the section's toggle sits above it, the Info button is
					     for the mouse (the keyboard has ⌘I). -->
					<div
						class="section-rows"
						{...listboxProps({
							id: sectionListId(blockIndex),
							label: scope ? scope.label : undefined,
							labelledby: scope ? undefined : `${sectionListId(blockIndex)}-h`,
						})}>
					{#each block.rows as row, rowIndex (`${row.kind}-${row.name}-${rowIndex}`)}
						{@const index = flatIndex(blockIndex, rowIndex)}
						<div
							class="row"
							class:hl={index === highlight}
							{...optionProps(listId, index, { selected: index === highlight })}
							aria-keyshortcuts={row.kind === 'fn' || row.kind === 'var' || row.kind === 'const' || row.kind === 'binding' ? 'Control+I Meta+I' : undefined}
							data-index={index}
							data-ring={(index === highlight && keyboard) || undefined}
							tabindex="-1">
							<div
								class="main"
								role="presentation"
								onmousedown={(event) => event.preventDefault()}
								onclick={() => onInsert(row)}>
								{#if row.kind === 'choice'}
									<span
										class="pill option"
										style:background={optionChipBackground(row.ref.color || '')}>
										{#if row.ref.icon}
											{#if isIconImage(row.ref.icon)}
												<img class="option-icon" src={row.ref.icon} alt="" />
											{:else}
												<span class="option-icon">{row.ref.icon}</span>
											{/if}
										{/if}
										{row.name}
									</span>
								{:else if row.kind === 'create'}
									<span class="plus" aria-hidden="true">+</span>
									<span class="desc create">{row.description} <b>“{row.name}”</b></span>
								{:else}
									<span class="pill" class:opens={row.kind === 'choices'}>{row.name}</span>
									<span class="desc">{summary(row)}</span>
								{/if}
								{#if index === highlight && (row.kind === 'choices' || scope)}
									<span class="key">{row.kind === 'choices' ? 'Enter to open' : 'Enter'}</span>
								{/if}
							</div>
							{#if info && (row.kind === 'fn' || row.kind === 'var' || row.kind === 'const' || row.kind === 'binding')}
							<span class="info" aria-hidden="true">
								<KitButton
									variant="ghost"
									size="icon-xs"
									class="size-5 rounded-lg text-muted-foreground"
									tabindex={-1}
									aria-label="Info"
									{@attach shellTooltip('Info')}
									onclick={(event: MouseEvent) => {
										event.preventDefault()
										event.stopPropagation()
										onDocs(row)
									}}
									onmousedown={(event: MouseEvent) => {
										event.preventDefault()
										event.stopPropagation()
									}}>
									<Icon name="lucide:info" />
								</KitButton>
							</span>
							{/if}
						</div>
					{/each}
					</div>
				{/if}
			{/each}
		{/if}
	</div>
</div>

<style>
	.formula-list {
		display: flex;
		flex-direction: column;
		min-height: 0;
		flex: 1;
	}

	.section-rows {
		display: flex;
		flex-direction: column;
		gap: inherit;
	}

	.rows {
		display: flex;
		flex-direction: column;
		gap: 1px;
		overflow-x: hidden;
		overflow-y: auto;
		overscroll-behavior-y: none;
		min-height: 0;
		flex: 1;
		/* Inset so the selected row and its info button clear the scrollbar gutter. */
		padding-right: 12px;
	}

	:global(.formula-reference-list-section) {
		display: flex;
		align-items: center;
		gap: 6px;
		width: 100%;
		border: 0;
		background: transparent;
		color: inherit;
		font: inherit;
		font-size: var(--formula-type-caption);
		font-weight: 600;
		letter-spacing: 0.04em;
		text-transform: uppercase;
		opacity: 0.7;
		padding: 14px 6px 4px;
		cursor: pointer;
		text-align: left;
	}

	:global(.formula-reference-list-section):hover,
	:global(.formula-reference-list-section):focus-visible {
		opacity: 1;
	}

	.chevron {
		width: 0;
		height: 0;
		border-left: 4px solid transparent;
		border-right: 4px solid transparent;
		border-top: 5px solid currentColor;
		flex: none;
	}

	:global(.formula-reference-list-section.closed) .chevron {
		transform: rotate(-90deg);
	}

	.row {
		display: flex;
		align-items: center;
		gap: 8px;
		width: 100%;
		min-width: 0;
		padding: 0 4px 0 2px;
		border-radius: var(--formula-radius-6);
		font-size: var(--formula-type-body);
		line-height: 20px;
	}

	.main {
		display: flex;
		align-items: center;
		gap: 8px;
		flex: 1;
		min-width: 0;
		padding: 4px;
		border: 0;
		background: transparent;
		color: inherit;
		font: inherit;
		text-align: left;
		cursor: pointer;
	}

	.row.hl {
		background: var(--formula-list-selected);
	}

	.row[data-ring] {
		outline: 2px solid var(--ring);
		outline-offset: -2px;
	}

	.pill {
		flex: none;
		max-width: 46%;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		font-size: var(--formula-type-body);
		font-weight: 500;
		line-height: 20px;
		padding: 0 6px;
		border-radius: var(--formula-radius-4);
		background: var(--formula-token-bg, var(--formula-chip));
		color: var(--formula-chip-text);
	}

	.desc {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		font-size: var(--formula-type-body);
		font-weight: 400;
		line-height: 20px;
		color: var(--formula-text-2);
	}

	.info {
		flex: none;
		opacity: 0;
		pointer-events: none;
	}

	.row.hl .info {
		opacity: 1;
		pointer-events: auto;
	}

	.scope {
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 6px 4px 8px;
		font-size: var(--formula-type-body);
		border-bottom: 1px solid var(--border);
		margin-bottom: 4px;
	}

	:global(.formula-reference-list-back) {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		border: 1px solid var(--formula-border-1);
		background: transparent;
		color: inherit;
		font: inherit;
		font-size: var(--formula-type-label);
		border-radius: var(--formula-radius-4);
		padding: 0 6px;
		line-height: 20px;
		cursor: pointer;
	}

	.scope-label {
		font-weight: 600;
	}

	.scope-hint {
		color: var(--formula-text-2);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.pill.option {
		display: inline-flex;
		align-items: center;
		gap: 4px;
	}

	.option-icon {
		width: 14px;
		height: 14px;
		font-size: var(--formula-icon-sm);
		line-height: 14px;
		object-fit: cover;
		border-radius: var(--formula-radius-2);
		flex: none;
	}

	.plus {
		flex: none;
		width: 20px;
		text-align: center;
		font-weight: 600;
		color: var(--formula-blue-1);
	}

	.desc.create {
		color: var(--formula-blue-1);
	}

	.key {
		flex: none;
		margin-left: auto;
		font-size: var(--formula-type-caption);
		line-height: 16px;
		padding: 0 5px;
		border: 1px solid var(--formula-border-1);
		border-radius: var(--formula-radius-4);
		color: var(--formula-text-2);
	}
	.empty-note {
		margin: 0;
		padding: 12px;
		color: var(--formula-text-3);
		font-size: var(--formula-type-label);
	}
</style>
