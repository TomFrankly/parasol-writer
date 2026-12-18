<script lang="ts">
	import { shellTooltip } from './host'
	import type { FormulaFunctionSpec, FormulaParam, FormulaRegistry, FormulaValue, FormulaValueType } from '../types'
	import { Popover } from './host'
	import { sheetAnchor } from './sheetAnchor'
	import { Button } from './host'
	import { ParasolIcon as Icon } from '@parasolui/ui/icon'
	import { EMPTY, builtinFormulaRegistry, runFormula, tokenDocExamples } from '..'
	import FormulaExampleValue from './FormulaExampleValue.svelte'
	import { formulaExampleKind, formulaTypeLabel } from './exampleValue'
	import type { FormulaListRow } from './referenceFilter'

	type Props = {
		/** The reference list's row whose docs show: a function, a property or a variable. */
		row: FormulaListRow
		/** The formula sheet the popover hangs from. */
		sheet: HTMLElement | null
		/** Runs the examples. */
		registry?: FormulaRegistry
		/** Drawn in place as a pane beside the list, rather than a popover with a Close button. */
		pane?: boolean
		/** Called by the popover's Close button. */
		onClose?: () => void
	}

	let { row, sheet, registry = builtinFormulaRegistry, pane = false, onClose = () => {} }: Props = $props()

	const CATEGORY: Record<string, string> = {
		text: 'Text',
		logic: 'Logic',
		number: 'Number',
		list: 'List',
		url: 'URL',
		date: 'Date',
		blocks: 'Blocks',
	}

	const examples = $derived.by(() => {
		if (row.kind === 'fn') return row.spec.examples
		if (row.kind === 'var') return tokenDocExamples(row.name, 'text')
		if (row.kind === 'binding') {
			return [{ formula: `let(${row.name}, "Ada", ${row.name})`, result: '"Ada"' }]
		}
		return []
	})

	const kindLabel = $derived.by(() => {
		if (row.kind === 'fn') {
			const category = CATEGORY[row.spec.category] || row.spec.category
			return `${category} function`
		}
		if (row.kind === 'binding') return 'Variable'
		if (row.kind === 'var') return row.section
		return 'Built-in'
	})

	function marksTip(spec: FormulaFunctionSpec): string {
		if (spec.marksNote) return spec.marksNote
		if (spec.marks === 'keep') {
			return 'Bold, italic, underline, strikethrough, code, and links stay on the characters this function keeps. Characters it adds are plain.'
		}
		return 'Bold, italic, underline, strikethrough, code, and links are removed. The result is plain text.'
	}

	function typeName(type: FormulaValueType | FormulaValueType[]): string {
		return formulaTypeLabel(type)
	}

	function paramMeta(param: FormulaParam): string {
		const bits = [typeName(param.type)]
		if (param.variadic) bits.push('one or more')
		else if (param.optional) bits.push('optional')
		return bits.join(' · ')
	}

	function shownValue(formula: string, error?: boolean): FormulaValue | null {
		if (row.kind !== 'fn' || error) return null
		const run = runFormula(formula, {
			registry,
			resolveVariable: () => EMPTY,
		})
		if (run.errors.length || !run.value) return null
		return formulaExampleKind(run.value) === 'plain' ? null : run.value
	}

	function tokenParts(
		formula: string,
		name: string,
	): { token: boolean; text: string }[] {
		if (!name) return [{ token: false, text: formula }]
		const parts: { token: boolean; text: string }[] = []
		let rest = formula
		while (rest.length) {
			const at = rest.indexOf(name)
			if (at < 0) {
				parts.push({ token: false, text: rest })
				break
			}
			if (at > 0) parts.push({ token: false, text: rest.slice(0, at) })
			parts.push({ token: true, text: name })
			rest = rest.slice(at + name.length)
		}
		return parts
	}

	const anchor = sheetAnchor(() => sheet)
	/** Layout px: no wider than the sheet it hangs from (the content is zoomed to the card's scale). */
	const width = Math.min(460, (sheet?.getBoundingClientRect().width ?? 460) - 32)
</script>

{#snippet content()}
	<header>
		<div class="titles">
			<div class="kind">{kindLabel}</div>
			<div class="name-row">
				<h2>{row.name}</h2>
				{#if row.kind === 'fn' && row.spec.marks}
					<span
						class="marks"
						class:keep={row.spec.marks === 'keep'}
						class:plain={row.spec.marks === 'plain'}
						{@attach shellTooltip(marksTip(row.spec))}>
						{row.spec.marks === 'keep' ? 'Keeps Formatting' : 'Strips Formatting'}
					</span>
				{/if}
			</div>
		</div>
		{#if !pane}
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
		{/if}
	</header>

	<div class="body">
		{#if row.kind === 'fn'}
			<p class="lead">{row.spec.description}</p>
			<div class="sig">
				<span class="code">
					<span class="fn">{row.spec.name}</span><span class="punct">(</span>{#each row.spec.params as param, index (param.name)}{#if index > 0}<span class="punct">, </span>{/if}<span class="pname">{param.name}{param.optional ? '?' : ''}</span>{/each}<span class="punct">)</span>
				</span>
				<span class="returns">
					<span class="yield">→</span>
					<span class="type-badge">{typeName(row.spec.returns)}</span>
				</span>
			</div>
			{#if row.spec.params.length}
				<section>
					<h3>Arguments</h3>
					{#each row.spec.params as param (param.name)}
						<div class="arg">
							<div class="arg-head">
								<span class="pname">{param.name}</span>
								<span class="meta">{paramMeta(param)}</span>
							</div>
							<p>{param.description}</p>
						</div>
					{/each}
				</section>
			{/if}
		{:else if row.kind === 'binding'}
			<p class="lead">User-defined variable.</p>
		{:else if row.kind === 'var'}
			<section>
				<h3>Value</h3>
				<div class="well value" class:empty={!row.value}>
					{row.value || 'Empty'}
				</div>
			</section>
			{#if examples.length}
				<p class="note">
					These examples use a text value, not this field's.
				</p>
			{/if}
		{:else}
			<p class="lead">{row.description}</p>
		{/if}

		{#if examples.length}
			<section>
				<h3>Examples</h3>
				{#each examples as example (example.formula)}
					<div class="example">
						<div class="formula">
							{#if row.kind === 'var'}
								{#each tokenParts(example.formula, row.name) as part, index (`${index}-${part.text}`)}
									{#if part.token}<span class="token">{part.text}</span>{:else}{part.text}{/if}
								{/each}
							{:else}
								{example.formula}
							{/if}
						</div>
						{#if row.kind === 'fn'}
							{@const shown = shownValue(example.formula, example.error)}
							<div class="result" class:shaped={!!shown}>
								<span class="meta">{example.error ? 'Error' : 'Result'}</span>
								{#if shown}
									<div class="shown">
										<FormulaExampleValue value={shown} />
									</div>
								{:else}
									<span class="literal">{example.result}</span>
								{/if}
							</div>
						{:else}
							<p class="gives">{example.result}</p>
						{/if}
					</div>
				{/each}
			</section>
		{/if}
	</div>
{/snippet}

{#if pane}
	<aside class="formula-panel pane" data-formula-panel="docs" aria-label={row.name}>
		{@render content()}
	</aside>
{:else}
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
			data-formula-panel="docs"
			role="dialog"
			aria-label={row.name}
			class="formula-panel gap-0 overflow-hidden p-0"
			style="width: {width}px; max-height: calc(var(--bits-popover-content-available-height) / var(--formula-ui-scale, 1))"
			tabindex={-1}
			onOpenAutoFocus={(event) => {
				// The panel is a dialog: focus goes in (so its text and Close can be read and reached),
				// and onClose puts it back on the formula (FormulaEditor.closePanels).
				event.preventDefault()
				document.querySelector<HTMLElement>('[data-formula-panel="docs"]')?.focus({ preventScroll: true })
			}}
			onCloseAutoFocus={(event) => event.preventDefault()}
			onmousedown={(event: MouseEvent) => event.stopPropagation()}>
			{@render content()}
		</Popover.Content>
	</Popover.Root>
{/if}

<style>
	.pane {
		display: flex;
		flex-direction: column;
		min-height: 0;
		min-width: 0;
		overflow: hidden;
	}

	header {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: 12px;
		padding: 14px 12px 12px 16px;
		border-bottom: 1px solid var(--formula-edge-hair);
		flex-shrink: 0;
	}

	.titles {
		min-width: 0;
		padding-top: 2px;
	}

	.kind {
		font-size: var(--formula-type-caption);
		font-weight: 600;
		letter-spacing: 0.04em;
		text-transform: uppercase;
		color: var(--formula-text-3);
	}

	.name-row {
		display: flex;
		align-items: center;
		gap: 8px;
		margin-top: 2px;
	}

	h2 {
		margin: 0;
		font-size: var(--formula-type-title);
		font-weight: 600;
		line-height: 1.3;
	}

	.marks {
		flex: none;
		padding: 1px 8px;
		border-radius: var(--formula-radius-4);
		font-size: var(--formula-type-label);
		font-weight: 500;
		line-height: 20px;
		white-space: nowrap;
		cursor: default;
	}

	.marks.keep {
		background: var(--formula-purple-2);
		color: var(--formula-purple-1);
	}

	.marks.plain {
		background: var(--formula-blue-2);
		color: var(--formula-blue-1);
	}

	.body {
		min-height: 0;
		overflow: auto;
		overscroll-behavior: none;
		padding: 14px 16px 18px;
	}

	.lead,
	p {
		margin: 0;
		font-size: var(--formula-type-body);
		line-height: 1.5;
	}

	.lead {
		margin-bottom: 12px;
	}

	.sig {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 6px 10px;
		padding: 8px 10px;
		border-radius: var(--formula-radius-8);
		background: var(--formula-bg-1);
		border: 1px solid var(--formula-border-1);
	}

	.code {
		font-family: var(--formula-font-mono, 'Space Mono', monospace);
		font-size: var(--parasol-type-body);
		line-height: 1.5;
	}

	.returns {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		white-space: nowrap;
	}

	.fn {
		color: var(--formula-purple-1);
		font-weight: 600;
	}

	.punct {
		color: var(--formula-text-3);
	}

	.pname {
		font-weight: 600;
	}

	.yield {
		margin: 0 6px;
		color: var(--formula-text-3);
	}

	.meta {
		font-family: inherit;
		font-size: var(--formula-type-caption);
		font-weight: 500;
		letter-spacing: 0.01em;
		color: var(--formula-text-2);
	}

	section {
		margin-top: 16px;
		padding-top: 14px;
		border-top: 1px solid var(--border);
	}

	section:first-child {
		margin-top: 0;
		padding-top: 0;
		border-top: 0;
	}

	h3 {
		margin: 0 0 8px;
		font-size: var(--parasol-type-caption);
		font-weight: 600;
		letter-spacing: 0.04em;
		text-transform: uppercase;
		color: var(--formula-text-3);
	}

	.arg {
		padding: 8px 0;
	}

	.arg + .arg {
		border-top: 1px solid var(--border);
	}

	.arg-head {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: 8px;
		margin-bottom: 2px;
	}

	.arg p {
		color: var(--formula-text-2);
	}

	.well {
		padding: 8px 10px;
		border-radius: var(--formula-radius-8);
		background: var(--formula-bg-1);
		border: 1px solid var(--formula-border-1);
		white-space: pre-wrap;
		word-break: break-word;
	}

	.value {
		font-size: var(--formula-type-body);
		line-height: 1.45;
	}

	.value.empty {
		color: var(--formula-text-3);
	}

	.note {
		margin-top: 14px;
		color: var(--formula-text-2);
	}

	.example {
		border-radius: var(--formula-radius-8);
		border: 1px solid var(--formula-border-1);
		background: var(--formula-bg-1);
		overflow: hidden;
	}

	.example + .example {
		margin-top: 8px;
	}

	.formula {
		padding: 8px 10px;
		font-family: var(--formula-font-mono, 'Space Mono', monospace);
		font-size: var(--formula-type-body);
		line-height: 1.5;
		white-space: pre-wrap;
		word-break: break-word;
	}

	.token {
		display: inline-block;
		padding: 0 6px;
		border-radius: var(--formula-radius-4);
		background: var(--formula-token-bg, var(--formula-chip));
		color: var(--formula-chip-text);
		font-family: var(--formula-font-theme, var(--font-family)), sans-serif;
		font-size: var(--formula-type-body);
		font-weight: 500;
		line-height: 20px;
		vertical-align: baseline;
	}

	.result,
	.gives {
		padding: 6px 10px 8px;
		border-top: 1px solid var(--border);
		background: var(--formula-bg-0);
	}

	.result {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: 10px;
	}

	.result.shaped {
		align-items: flex-start;
	}

	.shown {
		flex: 1;
		min-width: 0;
		font-size: var(--formula-type-body);
	}

	.literal {
		font-family: var(--formula-font-mono, 'Space Mono', monospace);
		font-size: var(--formula-type-body);
		text-align: right;
		word-break: break-word;
	}

	.gives {
		margin: 0;
		color: var(--formula-text-2);
	}
	.type-badge {
		display: inline-flex;
		align-items: center;
		height: 20px;
		padding: 0 7px;
		border: 1px solid var(--formula-border-1);
		border-radius: 99px;
		font-size: var(--formula-type-caption);
		color: var(--formula-text-2);
	}
</style>
