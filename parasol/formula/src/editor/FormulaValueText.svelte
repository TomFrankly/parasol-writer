<script lang="ts">
	import type { FormulaValue } from '../types'
	import { textRuns } from '..'
	import { docHref } from './exampleValue'
	import { previewTextRuns } from './previewText'

	type Props = {
		/** The formula value to show as text. */
		value: FormulaValue
		/** Keeps the text on one line. */
		nowrap?: boolean
		/** List items wear brackets. The formula sheet preview asks for this. */
		delimitLists?: boolean
		/** Docs may open an example.com link. Other addresses stay text. */
		docLinks?: boolean
	}

	let { value, nowrap = false, delimitLists = false, docLinks = false }: Props = $props()

	/**
	 * The rich text colours (Notion's names): a colour's text tone, or its highlight for a
	 * `_background`. Both are tokens (theme.css), so a colour reads in every theme.
	 */
	const NOTION_HUES = new Set(['gray', 'brown', 'orange', 'yellow', 'green', 'blue', 'purple', 'pink', 'red'])
	const textColor = (hue: string) => (hue === 'gray' ? 'var(--formula-text-status-gray)' : `var(--formula-${hue}-1)`)

	const runs = $derived(delimitLists ? previewTextRuns(value) : textRuns(value))

	function colorStyle(color: string | undefined): string {
		if (!color || color === 'default') return ''
		const background = color.endsWith('_background')
		const base = background ? color.slice(0, -'_background'.length) : color
		if (!NOTION_HUES.has(base)) return ''
		return background ? `background-color: var(--formula-${base}-2)` : `color: ${textColor(base)}`
	}
</script>

{#each runs as run, index (`${index}-${run.text}`)}
	{@const href = docLinks ? docHref(run.link) : null}
	{#if href}
		<!-- link-ok: docHref only returns an http(s) address on example.com -->
		<a
			{href}
			class="run link"
			class:bold={run.bold}
			class:italic={run.italic}
			class:strike={run.strikethrough}
			class:underline={run.underline || !!run.link}
			class:code={run.code}
			class:nowrap
			style={colorStyle(run.color)}
			target="_blank"
			rel="noopener noreferrer">{run.text}</a>
	{:else}
		<span
			class="run"
			class:bold={run.bold}
			class:italic={run.italic}
			class:strike={run.strikethrough}
			class:underline={run.underline || !!run.link}
			class:code={run.code}
			class:link={!!run.link}
			class:quiet={run.color === 'delimiter'}
			class:nowrap
			style={colorStyle(run.color === 'delimiter' ? undefined : run.color)}>{run.text}</span>
	{/if}
{/each}

<style>
	.run {
		white-space: pre-wrap;
	}

	.nowrap {
		white-space: nowrap;
	}

	.bold {
		font-weight: 700;
	}

	.italic {
		font-style: italic;
	}

	.strike.underline {
		text-decoration: underline line-through;
	}

	.strike:not(.underline) {
		text-decoration: line-through;
	}

	.underline:not(.strike) {
		text-decoration: underline;
	}

	.code {
		padding: 0 3px;
		border-radius: var(--formula-radius-4);
		background: var(--formula-bg-2);
		font-family: 'Space Mono', ui-monospace, monospace;
	}

	.link {
		color: var(--formula-blue-1);
	}

	a.run {
		text-decoration: underline;
	}

	.quiet {
		color: var(--formula-text-3);
	}
</style>
