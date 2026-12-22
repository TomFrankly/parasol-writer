<script lang="ts">
	import { shellTooltip } from './host'
	import type { FormulaChoices, FormulaEditorOptions, FormulaRefStatus, FormulaVariableOption } from './types'
	import type { FormulaDocument, FormulaError, FormulaImage, FormulaRef, FormulaRegistry, FormulaValue } from '../types'
	import { Button } from './host'
	import { untrack, type Snippet } from 'svelte'
	import type { Attachment } from 'svelte/attachments'
	import { ParasolIcon as Icon } from '@parasolui/ui/icon'
	import { Button as KitButton } from './host'
	import { confirmCopied, copyFormulaValue, copyTip } from './kit/copy'
	import './theme.css'
	import FormulaInput from './FormulaInput.svelte'
	import FormulaValueText from './FormulaValueText.svelte'
	import FormulaListTable from './FormulaListTable.svelte'
	import FormulaTypeNote from './FormulaTypeNote.svelte'
	import FormulaDocs from './FormulaDocs.svelte'
	import FormulaReferenceList from './FormulaReferenceList.svelte'
	import {
		EMPTY,
		builtinFormulaRegistry,
		formatFormulaValue,
		imageName,
		runFormula,
		runFormulaAsync,
	} from '..'
	import {
		caretContext,
		choiceQuery,
		choiceRows,
		formulaListBlocks,
		initialCollapsedSections,
		referenceRows,
		type FormulaListRow,
	} from './referenceFilter'
	import { isOptionRef } from './kit/option-ref'
	import { functionInsert } from './indent'
	import { signatureHint } from './signatureHint'
	import { useFormulaClock } from './formulaLiveClock.svelte'
	import { optionId } from '@parasolui/ui/a11y'

	/** The sheet starts at this height and grows with the formula, up to FORMULA_SHEET_LIMIT.
	 *  Never taller than the card less the dialog's margin. */
	const FORMULA_SHEET_BASE = 675
	const FORMULA_SHEET_LIMIT = 875
	/** Wait for a pause in typing before the preview runs on the main thread. */
	const FORMULA_PREVIEW_WAIT_MS = 300

	const PREVIEW_TYPE: Record<string, string> = {
		text: 'Text',
		number: 'Number',
		boolean: 'Boolean',
		date: 'Date',
		list: 'List',
		empty: 'Empty',
		any: 'Any',
		richtext: 'Rich text',
		blocks: 'Blocks',
		image: 'Image',
	}

	function previewErrors(errors: FormulaError[]): string {
		const first = errors[0]?.message || 'This formula could not be calculated.'
		if (errors.length < 2) return first
		const rest = errors.length - 1
		const extra = rest === 1 ? '1 more error' : `${rest} more errors`
		return `${first} ${extra}.`
	}

	function previewType(type: string | undefined): string {
		if (!type) return 'Empty'
		return PREVIEW_TYPE[type] || type
	}

	type Props = {
		/** The formula to edit, with its references. */
		value: FormulaDocument
		/** The references the formula can use (a database's other properties), listed with their values. */
		variables: FormulaVariableOption[]
		/** A reference's value, for the preview. */
		resolveVariable: (ref: FormulaRef) => FormulaValue
		/** The functions the formula can call. Default: the built-in ones. */
		registry?: FormulaRegistry
		/** Where the result goes: `'inline'` leaves out the functions that return blocks. Default: 'block'. */
		place?: 'block' | 'inline'
		/** Content stores numbers, yes/no values, dates, and lists as text. */
		host?: 'content' | 'date' | 'property'
		/** Options of the property this formula fills. */
		choices?: FormulaChoices
		/** Why the result can't fill the property, or null. */
		checkResult?: (value: FormulaValue | null) => string | null
		/** Checks that the pages the chips point at still exist. */
		checkRefs?: FormulaEditorOptions['checkRefs']
		/** Loads images the preview's image functions need (never takes a screenshot). */
		loadImage?: FormulaEditorOptions['loadImage']
		/** Gets the formula after each edit, before it's committed. */
		onDraft?: (value: FormulaDocument) => void
		/** Gets the formula when the sheet closes by any route other than Discard (Done, Close). */
		onCommit?: (value: FormulaDocument) => void
		/** Discard was pressed: the formula stays as it was. */
		onDiscard?: () => void
		/** For a Convert to text action that replaces the formula with its result. FormulaEditor doesn't call it yet. */
		onConvertToText?: (value: FormulaDocument) => void
		/** Used by the web bench, which has no popup modal to resize. */
		onPreferredHeight?: (height: number) => void
		/**
		 * Shown in place inside another surface (the launcher card), which brings its own
		 * title and Apply / Back keys: no header row.
		 */
		embedded?: boolean
		/**
		 * Shows the reference for the highlighted row in a pane beside the list (for a wide sheet),
		 * instead of in a popover opened with Info or ⌘I.
		 */
		docsPane?: boolean
		/** Extra behavior for the reference list's scroller (the launcher's edge fades). */
		listAttach?: Attachment<HTMLElement>
		/** Scrolls the highlighted row into view; defaults to revealRow. */
		revealRow?: (list: HTMLElement, row: Element | null) => void
		/**
		 * A Write with AI panel the host draws above the input; with one, the header offers it.
		 * `onWrite` replaces the formula, `onUndo` takes the last write back.
		 */
		aiPanel?: Snippet<[{ current: () => FormulaDocument; onWrite: (doc: FormulaDocument) => void; onUndo: () => boolean; onClose: () => void }]>
	}

	let {
		value,
		variables,
		resolveVariable,
		registry = builtinFormulaRegistry,
		place = 'block',
		host = 'content',
		choices,
		checkResult,
		checkRefs,
		loadImage,
		onDraft,
		onCommit,
		onDiscard,
		onPreferredHeight,
		embedded = false,
		docsPane = false,
		listAttach,
		revealRow,
		aiPanel,
	}: Props = $props()

	let askOpen = $state(false)

	function writeFromAI(doc: FormulaDocument) {
		input?.replaceSource(0, draft.source.length, doc.source, doc.source.length, doc.refs)
	}

	let draft = $state<FormulaDocument>(untrack(() => value))
	let caret = $state(untrack(() => value.source.length))
	let highlight = $state(0)
	/** Tab moves focus out of the formula instead of indenting (Ctrl+M in the field toggles it). */
	let tabMoves = $state(false)
	let collapsed = $state(initialCollapsedSections())
	let docs = $state<FormulaListRow | null>(null)
	let typeNote = $state(false)
	let sheetEl: HTMLDivElement | null = $state(null)
	let editorExtra = $state(0)
	let sheetCap = $state(FORMULA_SHEET_BASE)

	function onEditorBox(contentHeight: number, minHeight: number) {
		const extra = Math.max(0, Math.ceil(contentHeight - minHeight))
		const room = Math.min(FORMULA_SHEET_LIMIT - FORMULA_SHEET_BASE, extra)
		const next = FORMULA_SHEET_BASE + room
		if (room !== editorExtra) editorExtra = room
		if (next !== sheetCap) sheetCap = next
	}

	$effect(() => {
		const cap = sheetCap
		onPreferredHeight?.(cap)
		// The kit Dialog (CardDialog `bare`): its layout keeps the margin above and below.
		const modal = sheetEl?.closest('[data-slot="dialog-content"]') as HTMLElement | null
		if (!modal) return
		modal.style.height = `min(100%, ${cap}px)`
	})
	let input = $state<{
		replaceSource: (
			start: number,
			end: number,
			text: string,
			cursor: number,
			extraRefs?: Record<string, FormulaRef>,
		) => void
		focus: () => void
		extendLine: (dir: 1 | -1) => void
		caretCanMoveLine: (dir: 1 | -1) => boolean
		refreshDecorations: () => void
		setRefStatuses: (statuses: Record<string, FormulaRefStatus>) => void
		undoLast: () => boolean
	} | null>(null)
	let listKey = ''

	function resolved(key: string): FormulaValue {
		const ref = draft.refs[key]
		if (!ref) return EMPTY
		return resolveVariable(ref)
	}

	const pageIds = $derived.by(() => {
		const ids = new Set<string>()
		for (const item of variables) {
			if (item.key) ids.add(item.key)
			if (item.ref?.id) ids.add(item.ref.id)
		}
		// A chip picked on another site can still match this page (a YouTube
		// Title falls back to the page title). Orange means the clip gets nothing.
		for (const [key, ref] of Object.entries(draft.refs)) {
			if (ids.has(key) || ids.has(ref.id) || isOptionRef(ref)) continue
			try {
				if (resolveVariable(ref).type !== 'empty') ids.add(key)
			} catch {
				// A ref the host can't resolve stays missing.
			}
		}
		return ids
	})
	const context = $derived(caretContext(draft.source, caret))
	const receiverType = $derived.by(() => {
		if (context.mode !== 'chain' || !context.receiverSource.trim()) return null
		const run = runFormula(context.receiverSource, {
			registry,
			resolveVariable: resolved,
		})
		return run.value?.type ?? null
	})

	const filtering = $derived(
		context.mode !== 'none' && context.word.length > 0,
	)

	/**
	 * Where the opened options list started. What is typed after it filters
	 * the options; leaving that stretch closes them.
	 */
	let choiceFrom = $state<number | null>(null)
	let choiceFound = $state<FormulaRef[]>([])
	let creating = $state(false)
	const choiceTyped = $derived(
		choiceFrom == null ? null : choiceQuery(draft.source, choiceFrom, caret),
	)
	const choosing = $derived(!!choices && choiceTyped != null)
	/** The preview leaves out the words typed to find an option. */
	const previewSource = $derived(
		choosing && choiceFrom != null ?
			draft.source.slice(0, choiceFrom) + draft.source.slice(caret)
		:	draft.source,
	)

	$effect(() => {
		if (choiceFrom != null && choiceTyped == null) choiceFrom = null
	})

	$effect(() => {
		const query = choiceTyped
		const source = choices
		if (query == null || !source) return
		let current = true
		const found = source.find(query)
		if (Array.isArray(found)) {
			choiceFound = found
		} else {
			void found.then((list) => {
				if (current) choiceFound = list
			})
		}
		return () => {
			current = false
		}
	})

	const rows = $derived(
		choosing && choices ?
			choiceRows(choiceFound, choiceTyped ?? '', {
				property: choices.property,
				noun: choices.noun,
				canCreate: !!choices.create,
			})
		:	referenceRows({
				context,
				receiverType,
				variables,
				registry,
				source: draft.source,
				caret,
				place,
				choices,
			}),
	)

	const blocks = $derived(
		choosing ? formulaListBlocks(rows, {}, true) : formulaListBlocks(rows, collapsed, filtering),
	)
	const visibleRows = $derived(blocks.flatMap((block) => block.rows))

	// The field names the highlighted reference row for a screen reader (focus stays in the field).
	const uid = $props.id()
	const listId = `formula-list-${uid}`
	const listAria = $derived({
		'aria-controls':
			blocks
				.map((block, index) => (block.open ? `${listId}-s${index}` : ''))
				.filter(Boolean)
				.join(' ') || undefined,
		'aria-autocomplete': 'list',
		'aria-activedescendant': visibleRows[highlight] ? optionId(listId, highlight) : undefined,
	})

	const hint = $derived(signatureHint(draft.source, caret, registry))
	const formulaNow = useFormulaClock(() => draft.source)
	let previewRun = $state(
		runFormula(draft.source, {
			registry,
			resolveVariable: resolved,
			now: () => formulaNow(),
		}),
	)
	const preview = $derived(previewRun)
	$effect(() => {
		const source = previewSource
		const clock = formulaNow()
		let live = true
		const timer = setTimeout(() => {
			const run = runFormula(source, {
				registry,
				resolveVariable: resolved,
				now: () => clock,
			})
			previewRun = run
			input?.refreshDecorations()
			// An image function needs an image's details: load them, then show the run.
			if (run.pending && loadImage) {
				void runFormulaAsync(source, {
					registry,
					resolveVariable: resolved,
					now: () => clock,
					loadImage,
					materialize: false,
				}).then((loaded) => {
					if (!live) return
					previewRun = loaded
					input?.refreshDecorations()
				})
			}
		}, FORMULA_PREVIEW_WAIT_MS)
		return () => {
			live = false
			clearTimeout(timer)
		}
	})
	/** An image result (or a list of images) shows as pictures. */
	const previewImages = $derived.by((): FormulaImage[] | null => {
		const value = preview.value
		if (!value) return null
		if (value.type === 'image') return [value.value]
		if (value.type === 'list' && value.value.length && value.value.every((item) => item.type === 'image')) {
			return value.value.map((item) => (item as { type: 'image'; value: FormulaImage }).value)
		}
		return null
	})
	// Whether each chip's page can still be reached, by chip key. A chip is
	// asked about once; its answer arrives after the sheet is already open.
	let refStatuses = $state<Record<string, FormulaRefStatus>>({})
	const asked = new Set<string>()
	$effect(() => {
		if (!checkRefs) return
		const fresh: Record<string, FormulaRef> = {}
		for (const [key, ref] of Object.entries(draft.refs)) {
			const token = `${key}\u0000${ref.id}`
			if (asked.has(token)) continue
			asked.add(token)
			fresh[key] = ref
		}
		const keys = Object.keys(fresh)
		if (!keys.length) return
		untrack(() => {
			const checking: Record<string, FormulaRefStatus> = {}
			for (const key of keys) checking[key] = { state: 'checking' }
			refStatuses = { ...refStatuses, ...checking }
			checkRefs(fresh, (key, status) => {
				refStatuses = { ...refStatuses, [key]: status }
			})
		})
	})
	// Drop statuses of chips that were deleted from the formula.
	const liveStatuses = $derived.by(() => {
		const live: Record<string, FormulaRefStatus> = {}
		for (const key of Object.keys(draft.refs)) {
			if (refStatuses[key]) live[key] = refStatuses[key]
		}
		return live
	})
	$effect(() => {
		input?.setRefStatuses(liveStatuses)
	})
	const refIssues = $derived(
		Object.entries(liveStatuses).flatMap(([key, status]) => {
			if (status.state !== 'unreachable') return []
			const name = draft.refs[key]?.name || 'A page'
			return [status.message || `"${name}" can't be reached.`]
		}),
	)
	const placementIssue: string | null = null
	const resultIssue = $derived(
		!placementIssue && !preview.errors.length && checkResult ?
			checkResult(preview.value)
		:	null,
	)
	const errorMessages = $derived(
		placementIssue ? [placementIssue]
		: refIssues.length ? refIssues
		: resultIssue ? [resultIssue]
		: preview.errors.map(
				(error) => error.message || 'This formula could not be calculated.',
			),
	)
	const showingError = $derived(errorMessages.length > 0)
	const savedAsText = $derived(
		host === 'content' &&
			!!preview.value &&
			(preview.value.type === 'number' ||
				preview.value.type === 'boolean' ||
				preview.value.type === 'date' ||
				preview.value.type === 'list') &&
			!showingError,
	)
	let errorOpen = $state(false)
	let previewOpen = $state(false)
	let listTable = $state(false)
	let previewOverflows = $state(false)
	let clipEl = $state<HTMLDivElement | null>(null)
	let clipFades = $state(false)

	$effect(() => {
		if (!savedAsText) typeNote = false
	})

	$effect(() => {
		if (preview.value?.type !== 'list') listTable = false
	})

	$effect(() => {
		const node = clipEl
		const open = previewOpen || listTable
		const error = showingError
		if (!node) {
			clipFades = false
			previewOverflows = false
			return
		}
		const measure = () => {
			// 96px is the closed clip. scrollHeight stays the full height when open.
			previewOverflows = !error && !listTable && node.scrollHeight > 97
			clipFades = !open && node.scrollHeight > node.clientHeight + 1
		}
		measure()
		const observer = new ResizeObserver(measure)
		const watch = (el: Element) => {
			observer.observe(el)
			for (const child of el.children) watch(child)
		}
		watch(node)
		const mutations = new MutationObserver(() => {
			watch(node)
			measure()
		})
		mutations.observe(node, { childList: true, subtree: true })
		const frame = requestAnimationFrame(measure)
		return () => {
			cancelAnimationFrame(frame)
			observer.disconnect()
			mutations.disconnect()
		}
	})
	const previewCopy = $derived(
		placementIssue || resultIssue || preview.errors.length ?
			null
		:	{ title: 'Copy text' },
	)

	async function copyFormulaSource(event: MouseEvent) {
		const button = event.currentTarget
		const refs = draft.refs || {}
		const plain = draft.source.replace(
			/\{\{ref:([^}]+)\}\}/g,
			(_match, key: string) => refs[key]?.name || 'Missing',
		)
		const onCopy = (copyEvent: ClipboardEvent) => {
			if (!copyEvent.clipboardData) return
			copyEvent.clipboardData.setData('text/plain', plain)
			copyEvent.clipboardData.setData(
				'application/x-parasol-formula',
				JSON.stringify({ source: draft.source, refs }),
			)
			copyEvent.preventDefault()
			copyEvent.stopPropagation()
		}
		const area = document.createElement('textarea')
		area.value = plain
		area.setAttribute('readonly', '')
		area.style.position = 'fixed'
		area.style.left = '-9999px'
		document.body.appendChild(area)
		area.select()
		document.addEventListener('copy', onCopy, true)
		let ok = false
		try {
			ok = document.execCommand('copy')
		} finally {
			document.removeEventListener('copy', onCopy, true)
			area.remove()
		}
		if (!ok && navigator.clipboard?.write) {
			try {
				const rich = JSON.stringify({ source: draft.source, refs })
				await navigator.clipboard.write([
					new ClipboardItem({
						'text/plain': new Blob([plain], { type: 'text/plain' }),
						'web application/x-parasol-formula': new Blob([rich], {
							type: 'web application/x-parasol-formula',
						}),
					}),
				])
				ok = true
			} catch {
				ok = false
			}
		}
		if (ok) confirmCopied('formula')
		input?.focus()
	}

	function copyPreview(event: MouseEvent) {
		event.preventDefault()
		event.stopPropagation()
		const value = preview.value
		if (!value) return
		void copyFormulaValue(value).then((ok) => {
			if (ok) confirmCopied('preview')
		})
	}

	/** What the list is filtered by: a change highlights the first row and scrolls to the top. */
	const listQuery = $derived.by(() => {
		const word = 'word' in context ? context.word : ''
		const from = 'from' in context ? context.from : ''
		return choosing ? `choices:${choiceFrom}:${choiceTyped}` : `${context.mode}:${from}:${word}`
	})

	$effect(() => {
		const key = listQuery
		const count = visibleRows.length
		if (key !== listKey) {
			listKey = key
			highlight = count ? 0 : -1
		} else if (highlight >= count) {
			highlight = count ? 0 : -1
		}
	})

	function onChange(next: FormulaDocument, nextCaret: number) {
		draft = next
		caret = nextCaret
		onDraft?.(next)
	}

	function insertChoice(ref: FormulaRef) {
		const from = choiceFrom ?? caret
		const key = `option-${ref.id}`
		const token = `{{ref:${key}}}`
		choiceFrom = null
		input?.replaceSource(from, caret, token, from + token.length, { [key]: ref })
	}

	async function createChoice(name: string) {
		if (!choices?.create || creating) return
		creating = true
		try {
			const ref = await choices.create(name)
			if (ref) insertChoice(ref)
		} finally {
			creating = false
		}
	}

	function closeChoices() {
		choiceFrom = null
		input?.focus()
	}

	function insert(row: FormulaListRow) {
		if (row.kind === 'choice') {
			insertChoice(row.ref)
			return
		}
		if (row.kind === 'create') {
			void createChoice(row.name)
			return
		}
		const from = context.mode === 'none' ? caret : context.from
		const to = context.mode === 'none' ? caret : context.to
		if (row.kind === 'choices') {
			// The typed word only found this row. The options start unfiltered.
			input?.replaceSource(from, to, '', from)
			choiceFrom = from
			choiceFound = []
			input?.focus()
			return
		}
		if (row.kind === 'var') {
			const token = `{{ref:${row.key}}}`
			input?.replaceSource(from, to, token, from + token.length, {
				[row.key]: row.ref,
			})
			return
		}
		if (row.kind === 'const' || row.kind === 'binding') {
			input?.replaceSource(from, to, row.name, from + row.name.length)
			return
		}
		const needsArgs =
			context.mode === 'chain' ?
				row.spec.params.length > 1
			:	row.spec.params.length > 0
		const placed = functionInsert(draft.source, from, to, row.name, needsArgs)
		input?.replaceSource(from, to, placed.text, placed.cursor)
	}

	function toggleSection(section: string) {
		const current = visibleRows[highlight]
		const next = { ...collapsed, [section]: !collapsed[section] }
		const upcoming = formulaListBlocks(rows, next, filtering).flatMap(
			(block) => block.rows,
		)
		collapsed = next
		if (!current) {
			highlight = upcoming.length ? 0 : -1
			return
		}
		const at = upcoming.indexOf(current)
		highlight =
			at >= 0 ? at
			: upcoming.length ? Math.min(Math.max(highlight, 0), upcoming.length - 1)
			: -1
	}

	/**
	 * Close the docs or type note. Focus inside it goes back to the formula: left to the kit
	 * Sheet's focus trap it lands on the header's first button, whose tooltip is then the top
	 * layer and takes the next Esc instead of the sheet.
	 */
	/** The row the docs pane describes: the highlighted one, when it has docs. */
	const paneRow = $derived.by(() => {
		const row = visibleRows[highlight]
		return row && (row.kind === 'fn' || row.kind === 'var' || row.kind === 'const' || row.kind === 'binding') ? row : null
	})

	function closePanels() {
		const inPanel = !!document.activeElement?.closest('[data-formula-panel]')
		if (inPanel) input?.focus()
		docs = null
		typeNote = false
	}

	function onSheetKeyDown(event: KeyboardEvent) {
		// Esc with the docs or type note open (focus on a list row or a header button) closes
		// that first; the sheet's own Esc (the kit Sheet, the launcher) never sees it.
		if (event.key === 'Escape' && (docs || typeNote)) {
			event.preventDefault()
			event.stopPropagation()
			closePanels()
			return
		}
		if (!event.key.startsWith('Arrow')) return
		const target = event.target
		if (!(target instanceof Element)) return
		if (target.closest('.ProseMirror, .panel, input, textarea')) return
		event.preventDefault()
		input?.focus()
	}

	function onSheetClick(event: MouseEvent) {
		const target = event.target
		if (!(target instanceof Element)) return
		if (target.closest('.formula-input, button, a, .panel, input, [data-formula-ai]')) return
		if (event.currentTarget instanceof HTMLElement) event.currentTarget.focus()
	}

	function onKeyDown(event: KeyboardEvent): boolean {
		if (docs || typeNote) {
			event.preventDefault()
			event.stopPropagation()
			if (event.key === 'Escape') {
				docs = null
				typeNote = false
			}
			return true
		}
		if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
			event.preventDefault()
			onCommit?.(draft)
			return true
		}
		if (choosing) {
			if (event.key === 'Escape' || (event.key === 'Backspace' && !choiceTyped)) {
				event.preventDefault()
				event.stopPropagation()
				closeChoices()
				return true
			}
			if (event.key === 'Enter' && event.shiftKey) {
				event.preventDefault()
				return true
			}
		}
		if (
			(event.metaKey || event.ctrlKey) &&
			!event.shiftKey &&
			!event.altKey &&
			event.key.toLowerCase() === 'i'
		) {
			const row = visibleRows[highlight]
			if (!row || docsPane) return false
			event.preventDefault()
			typeNote = false
			docs = row
			return true
		}
		if (
			(event.key === 'ArrowDown' || event.key === 'ArrowUp') &&
			event.shiftKey &&
			!event.metaKey &&
			!event.ctrlKey &&
			!event.altKey
		) {
			event.preventDefault()
			input?.extendLine(event.key === 'ArrowDown' ? 1 : -1)
			return true
		}
		// A multi-line (or wrapped) formula: ↑ ↓ move the caret first; the list takes them at the
		// first and last line (CE-10).
		if (
			(event.key === 'ArrowDown' || event.key === 'ArrowUp') &&
			!event.shiftKey && !event.metaKey && !event.ctrlKey && !event.altKey &&
			input?.caretCanMoveLine(event.key === 'ArrowDown' ? 1 : -1)
		)
			return false
		if (event.key === 'ArrowDown' && visibleRows.length) {
			event.preventDefault()
			highlight = Math.min(visibleRows.length - 1, Math.max(0, highlight) + 1)
			return true
		}
		if (event.key === 'ArrowUp' && visibleRows.length) {
			event.preventDefault()
			highlight = Math.max(0, highlight - 1)
			return true
		}
		if (event.key === 'Enter' && event.shiftKey) return false
		if (event.key === 'Enter') {
			event.preventDefault()
			if (visibleRows[highlight]) insert(visibleRows[highlight])
			return true
		}
		if (event.key === 'Tab' && !event.shiftKey) {
			if (context.mode !== 'none' && visibleRows[highlight]) {
				event.preventDefault()
				insert(visibleRows[highlight])
				return true
			}
			return false
		}
		return false
	}
</script>

<!-- The sheet itself takes focus so an arrow key can move into the editor. -->
<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<div
	class="formula-sheet"
	class:embedded
	bind:this={sheetEl}
	tabindex="-1"
	onkeydown={onSheetKeyDown}
	onclick={onSheetClick}>
	{#if !embedded}
	<header>
		<h2>Edit formula</h2>
		<div class="actions">
			{#if aiPanel}
				<KitButton
					variant="ghost"
					size="icon-sm"
					aria-label="Write with AI"
					aria-pressed={askOpen}
					class={askOpen ? 'bg-muted' : ''}
					{@attach shellTooltip('Write with AI')}
					onclick={() => {
						askOpen = !askOpen
						if (!askOpen) input?.focus()
					}}
					data-formula-ai-toggle>
					<Icon name="lucide:sparkles" />
				</KitButton>
			{/if}
			<KitButton
				variant="ghost"
				size="icon-sm"
				aria-label="Copy formula"
				{@attach shellTooltip(copyTip('formula', 'Copy formula'))}
				onclick={copyFormulaSource}>
				<Icon name="lucide:copy" />
			</KitButton>
			<KitButton variant="ghost" size="sm" onclick={() => onDiscard?.()}>
				Discard
			</KitButton>
			<KitButton variant="default" size="sm" onclick={() => onCommit?.(draft)}>
				Done
			</KitButton>
			<KitButton
				variant="ghost"
				size="icon-sm"
				aria-label="Close"
				onclick={() => onCommit?.(draft)}>
				<Icon name="lucide:x" />
			</KitButton>
		</div>
	</header>
	{/if}
	{#if aiPanel && askOpen}
		{@render aiPanel({
			current: () => draft,
			onWrite: writeFromAI,
			onUndo: () => input?.undoLast() ?? false,
			onClose: () => {
				askOpen = false
				input?.focus()
			},
		})}
	{/if}
	<FormulaInput
		{value}
		{pageIds}
		{variables}
		{onChange}
		{onKeyDown}
		extraHeight={editorExtra}
		{onEditorBox}
		bind:this={input}
		bind:tabMoves
		ariaAttrs={listAria}
		formulaErrors={() => preview.errors}
		{registry} />
	{#if tabMoves}
		<div
			class="sig"
			data-tab-moves="">
			Tab moves focus out of the formula. Press Ctrl+M to indent with Tab again.
		</div>
	{/if}
	{#if hint}
		<div class="sig">
			{#each hint.parts as part, index (`${part.text}-${index}`)}
				{#if part.bold}<b>{part.text}</b>{:else}{part.text}{/if}
			{/each}
			{#if hint.description}
				<span class="param"> — {hint.description}</span>
			{/if}
		</div>
	{/if}
	<div class="preview">
		<div class="label-row">
			<div class="label">{showingError ? 'Error' : 'Preview'}</div>
			{#if previewCopy}
				<Button
					type="button"
					class="preview-copy formula-editor-preview-copy"
					aria-label={previewCopy.title}
					{@attach shellTooltip(copyTip('preview', previewCopy.title))}
					onclick={copyPreview}>
					<Icon name="lucide:copy" width="14" height="14" />
				</Button>
			{/if}
			{#if preview.value?.type === 'list' && !showingError && !placementIssue}
				<Button
					type="button"
					class={['preview-copy formula-editor-preview-copy', (listTable) && 'on']}
					aria-pressed={listTable}
					aria-label={listTable ? 'Show the list preview' : 'Show the list as a table'}
					{@attach shellTooltip(listTable ? 'Show the preview' : 'Show as a table')}
					onmousedown={(event) => event.preventDefault()}
					onclick={() => (listTable = !listTable)}>
					<Icon name="lucide:table" width="14" height="14" />
				</Button>
			{/if}
			{#if showingError}
				<Button
					type="button"
					class="preview-copy formula-editor-preview-copy"
					aria-expanded={errorOpen}
					aria-label={errorOpen ? 'Collapse error' : 'Show full error'}
					{@attach shellTooltip(errorOpen ? 'Collapse error' : 'Show full error')}
					onmousedown={(event) => event.preventDefault()}
					onclick={() => (errorOpen = !errorOpen)}>
					<Icon
						name={errorOpen ? 'lucide:chevron-down' : 'lucide:chevron-right'}
						width="14"
						height="14" />
				</Button>
			{:else if previewOverflows}
				<Button
					type="button"
					class="preview-copy formula-editor-preview-copy"
					aria-expanded={previewOpen}
					aria-label={previewOpen ? 'Collapse preview' : 'Show the preview'}
					{@attach shellTooltip(previewOpen ? 'Collapse preview' : 'Show the preview')}
					onmousedown={(event) => event.preventDefault()}
					onclick={() => (previewOpen = !previewOpen)}>
					<Icon
						name={previewOpen ? 'lucide:chevron-down' : 'lucide:chevron-right'}
						width="14"
						height="14" />
				</Button>
			{/if}
		</div>
		{#if showingError && errorOpen}
			<div class="error-open">
				<div class="error-body">
					{#each errorMessages as message, index (index)}
						<p>{message}</p>
					{/each}
				</div>
				<span class="type">Type: Error</span>
			</div>
		{:else}
			<div class="preview-row" aria-live="polite" aria-atomic="true">
				{#if placementIssue || resultIssue}
					<div class="clip" class:fade={clipFades} bind:this={clipEl}>
						<span class="val err">{placementIssue || resultIssue}</span>
					</div>
					<span class="type">Type: Error</span>
				{:else if preview.errors.length}
					<div class="clip" class:fade={clipFades} bind:this={clipEl}>
						<span class="val err" {@attach shellTooltip({ text: previewErrors(preview.errors), truncated: true })}>
							{preview.errors[0]?.message || 'This formula could not be calculated.'}
						</span>
					</div>
					{#if preview.errors.length > 1}
						<span class="more">
							{preview.errors.length - 1 === 1 ? '1 more error' : `${preview.errors.length - 1} more errors`}
						</span>
					{/if}
					<span class="type">Type: Error</span>
				{:else if !preview.value || preview.value.type === 'empty' || (formatFormulaValue(preview.value) === '' && !(listTable && preview.value.type === 'list'))}
					<span class="val empty">Empty</span>
					<span class="type">Type: {previewType(preview.value?.type)}</span>
				{:else}
					<div
						class="clip"
						class:open={previewOpen || listTable}
						class:fade={clipFades && !listTable}
						bind:this={clipEl}>
						{#if listTable && preview.value.type === 'list'}
							<FormulaListTable items={preview.value.value} />
						{:else if previewImages}
							<span class="val images">
								{#each previewImages as image, index (index)}
									{#if image.url}
										<img
											class="image-thumb"
											src={image.url}
											alt={imageName(image)}
											{@attach shellTooltip(imageName(image))} />
									{:else}
										<span class="image-later">
											<Icon name="lucide:camera" width="14" height="14" />
											{imageName(image)} when you capture
										</span>
									{/if}
								{/each}
							</span>
						{:else}
							<span class="val"><FormulaValueText value={preview.value} delimitLists /></span>
						{/if}
					</div>
					<span class="type-slot">
						<span class="type" class:warn={savedAsText}>
							Type: {previewType(preview.value.type)}
						</span>
						{#if savedAsText}
							<Button
								type="button"
								class="type-info formula-editor-type-info"
								aria-label="Why this type will be coerced to text"
								{@attach shellTooltip('Type will be coerced to text')}
								onmousedown={(event) => event.preventDefault()}
								onclick={() => {
									docs = null
									typeNote = true
								}}>
								<Icon name="lucide:info" width="14" height="14" />
							</Button>
						{/if}
					</span>
				{/if}
			</div>
		{/if}
	</div>
	<div class="lower" class:with-pane={docsPane}>
	<FormulaReferenceList
		info={!docsPane}
		{listId}
		{blocks}
		{highlight}
		query={listQuery}
		{listAttach}
		reveal={revealRow}
		scope={choosing && choices ?
			{
				label: `${choices.property} ${choices.noun}s`,
				hint: creating ? 'Creating…' : `Type to find ${choices.noun === 'page' ? 'a page' : 'an option'}`,
				onBack: closeChoices,
			}
		:	null}
		onToggle={toggleSection}
		onHighlight={(index) => (highlight = index)}
		onInsert={insert}
		onDocs={(row) => {
			typeNote = false
			docs = row
		}} />
	{#if docsPane}
		{#if paneRow}
			{#key paneRow}
				<FormulaDocs row={paneRow} sheet={sheetEl} {registry} pane />
			{/key}
		{:else}
			<p class="pane-empty">Point at a function or field to see how it works.</p>
		{/if}
	{/if}
	</div>
	{#if docs}
		<FormulaDocs row={docs} sheet={sheetEl} {registry} onClose={closePanels} />
	{/if}
	{#if typeNote && preview.value}
		<FormulaTypeNote type={preview.value.type} sheet={sheetEl} onClose={closePanels} />
	{/if}
</div>

<style>
	.formula-sheet {
		position: relative;
		display: flex;
		flex-direction: column;
		gap: 8px;
		flex: 1;
		height: 100%;
		min-height: 0;
		overflow: hidden;
		color: var(--formula-text-0);
		font-family: var(--formula-font-theme, var(--font-family)), sans-serif;
		outline: none; /* focus-ok: a tabindex -1 container that catches arrow keys; the editor and controls inside draw their own focus */
		/* Pills are the theme's active tint, a step up from the surface in every theme (bg-2 is
		   darker than the sheet in dark, so it can't be the pill there). */
		--formula-token-bg: var(--formula-tint-active);
		/* The highlighted reference row (hover and arrow keys): the theme's hover tint, a step
		   lighter than the pills on it in every theme. */
		--formula-list-selected: var(--formula-tint-hover);
	}

	/* The dialog's field starts four lines (1.45em each) taller than the launcher's 9em. */
	.formula-sheet:not(.embedded) {
		--formula-input-min: 14.8em;
	}

	header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
		flex-shrink: 0;
		padding: 0 8px;
	}

	h2 {
		margin: 0;
		font-size: var(--formula-type-title);
		font-weight: 600;
	}

	.actions {
		display: flex;
		align-items: center;
		gap: 6px;
	}

	.sig {
		font-size: var(--formula-type-label);
		flex-shrink: 0;
		padding: 0 8px;
	}

	.formula-sheet :global(.formula-input) {
		margin-left: 8px;
		margin-right: 8px;
	}

	.formula-sheet :global(.formula-list) {
		padding: 0 8px;
	}

	.lower {
		display: flex;
		flex: 1;
		min-height: 0;
	}

	.lower.with-pane {
		display: grid;
		grid-template-columns: minmax(0, 1fr) minmax(260px, 38%);
		grid-template-rows: minmax(0, 1fr);
	}

	.lower.with-pane > :global([data-formula-panel='docs']),
	.pane-empty {
		border-left: 1px solid var(--border);
		margin-top: -8px;
	}

	.pane-empty {
		margin-bottom: 0;
		padding: 16px;
		color: var(--formula-text-3);
		font-size: var(--formula-type-label);
	}

	.preview {
		display: flex;
		flex-direction: column;
		gap: 6px;
		padding: 10px 8px;
		border-top: 1px solid var(--border);
		border-bottom: 1px solid var(--border);
		font-size: var(--formula-type-body);
		flex-shrink: 0;
		min-width: 0;
	}

	.preview-row {
		display: flex;
		align-items: flex-start;
		gap: 12px;
		min-width: 0;
	}

	.clip {
		flex: 1;
		min-width: 0;
		max-height: 96px;
		overflow: hidden;
	}

	.clip.fade {
		-webkit-mask-image: linear-gradient(
			to bottom,
			var(--formula-mask-opaque) calc(100% - 48px),
			transparent
		);
		mask-image: linear-gradient(to bottom, var(--formula-mask-opaque) calc(100% - 48px), transparent);
	}

	.clip.open {
		max-height: 160px;
		overflow: auto;
		overscroll-behavior: none;
	}

	.clip .val {
		overflow: visible;
		text-overflow: unset;
		white-space: pre-wrap;
	}

	.error-open {
		display: flex;
		align-items: flex-start;
		gap: 12px;
		min-width: 0;
	}

	.error-body {
		flex: 1;
		min-width: 0;
		max-height: 160px;
		overflow: auto;
		overscroll-behavior: none;
		display: flex;
		flex-direction: column;
		gap: 8px;
	}

	.error-body p {
		margin: 0;
		color: var(--formula-red-1);
		white-space: pre-wrap;
		word-break: break-word;
	}

	.label-row {
		display: flex;
		align-items: center;
		gap: 2px;
	}

	.label {
		font-size: var(--formula-type-body);
		font-weight: 600;
		color: var(--formula-text-1);
	}

	:global(.formula-editor-preview-copy) {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 22px;
		height: 22px;
		padding: 0;
		border: none;
		border-radius: var(--formula-radius-4);
		background: transparent;
		color: var(--formula-text-2);
		cursor: pointer;
	}

	:global(.formula-editor-preview-copy):hover,
	:global(.formula-editor-preview-copy.on) {
		background: var(--formula-token-bg, var(--formula-chip));
		color: var(--formula-chip-text);
	}

	.val {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.val.images {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 6px;
	}
	.image-thumb {
		max-width: 96px;
		max-height: 64px;
		border-radius: var(--formula-radius-4);
		border: 1px solid var(--formula-border-1);
		object-fit: contain;
		background: var(--formula-bg-1);
	}
	.image-later {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		color: var(--formula-text-2);
	}
	.val.empty {
		opacity: 0.6;
	}

	.val.err,
	.more {
		color: var(--formula-red-1);
	}

	.more {
		flex-shrink: 0;
		white-space: nowrap;
	}

	.param {
		color: var(--formula-text-2);
	}

	.type-slot {
		display: flex;
		align-items: center;
		gap: 2px;
		flex-shrink: 0;
	}

	.type {
		flex-shrink: 0;
		padding: 1px 8px;
		border-radius: var(--formula-radius-4);
		background: var(--formula-token-bg, var(--formula-chip));
		color: var(--formula-chip-text);
		font-size: var(--formula-type-label);
		font-weight: 500;
		line-height: 20px;
		white-space: nowrap;
	}

	.type.warn {
		background: var(--formula-type-warning);
		color: var(--formula-type-warning-text);
	}

	:global(.formula-editor-type-info) {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 22px;
		height: 22px;
		padding: 0;
		border: none;
		border-radius: var(--formula-radius-4);
		background: transparent;
		color: var(--formula-type-warning-text);
		cursor: pointer;
	}

	@media (hover: hover) {
		:global(.formula-editor-type-info):hover {
			background: var(--formula-type-warning);
		}
	}
</style>
