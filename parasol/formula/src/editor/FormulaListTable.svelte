<script lang="ts">
	import { shellTooltip } from './host'
	import type { FormulaValue } from '../types'
	import { Button } from './host'
	import { ParasolIcon as Icon } from '@parasolui/ui/icon'
	import { confirmCopied, copyFormulaValue, copyTip } from './kit/copy'
	import FormulaValueText from './FormulaValueText.svelte'
	import { listItemKind } from './previewText'

	type Props = {
		items: FormulaValue[]
	}

	let { items }: Props = $props()

	function copyRow(item: FormulaValue, index: number, event: MouseEvent) {
		event.preventDefault()
		event.stopPropagation()
		void copyFormulaValue(item).then((copied) => {
			if (copied) confirmCopied(`row-${index}`)
		})
	}
</script>

<table>
	<thead>
		<tr>
			<th>Index</th>
			<th>Value</th>
			<th>Type</th>
		</tr>
	</thead>
	<tbody>
		{#if items.length === 0}
			<tr>
				<td colspan="3"><span class="empty-note">No items</span></td>
			</tr>
		{:else}
			{#each items as item, index (index)}
				{@const kind = listItemKind(item)}
				<tr>
					<td class="index">{index}</td>
					<td class="value">
						<FormulaValueText value={item} delimitLists />
					</td>
					<td class="kind">
						{kind.type}{#if kind.count != null}<span class="count">({kind.count})</span>{/if}
						<Button
							type="button"
							class="row-copy formula-list-table-row-copy"
							aria-label="Copy value"
							{@attach shellTooltip(copyTip(`row-${index}`, 'Copy value'))}
							onmousedown={(event) => event.preventDefault()}
							onclick={(event) => copyRow(item, index, event)}>
							<Icon name="lucide:copy" width="14" height="14" />
						</Button>
					</td>
				</tr>
			{/each}
		{/if}
	</tbody>
</table>

<style>
	table {
		width: 100%;
		border-collapse: separate;
		border-spacing: 0;
		font-size: var(--formula-type-body);
	}

	th {
		position: sticky;
		top: 0;
		z-index: 1;
		padding: 2px 8px 4px 0;
		background: var(--formula-bg-0);
		color: var(--formula-text-3);
		font-size: var(--formula-type-caption);
		font-weight: 600;
		text-align: left;
	}

	td {
		padding: 3px 8px 3px 0;
		vertical-align: top;
		border-top: 1px solid var(--border);
	}

	.index {
		width: 36px;
		color: var(--formula-text-3);
		font-variant-numeric: tabular-nums;
	}

	.value {
		min-width: 0;
		word-break: break-word;
	}

	.kind {
		position: relative;
		z-index: 0;
		width: 1%;
		padding-right: 28px;
		white-space: nowrap;
		color: var(--formula-text-1);
	}

	.count {
		margin-left: 0.25em;
		color: var(--formula-text-3);
	}

	tbody tr:focus-within td {
		background: var(--formula-token-bg, var(--formula-chip));
	}
	@media (hover: hover) {
		tbody tr:hover td {
			background: var(--formula-token-bg, var(--formula-chip));
		}
	}

	:global(.formula-list-table-row-copy) {
		position: absolute;
		top: 2px;
		right: 2px;
		display: flex;
		align-items: center;
		justify-content: center;
		width: 22px;
		height: 22px;
		padding: 0;
		border: none;
		border-radius: var(--formula-radius-4);
		background: var(--formula-bg-0);
		color: var(--formula-text-2);
		cursor: pointer;
		opacity: 0;
		pointer-events: none;
	}

	tr:hover :global(.formula-list-table-row-copy),
	tr:focus-within :global(.formula-list-table-row-copy) {
		opacity: 1;
		pointer-events: auto;
	}

	@media (hover: hover) {
		:global(.formula-list-table-row-copy):hover {
			background: var(--formula-bg-0);
			color: var(--formula-text-0);
		}
	}
	.empty-note {
		color: var(--formula-text-3);
		font-size: var(--formula-type-label);
	}
</style>
