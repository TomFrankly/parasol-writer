<!--
  Typing into one value (or, with several selected, into all of them). Text, numbers and links
  get a field; dates the kit's date panel (a typed field over the month, Include time, Clear);
  choices get a list to pick from that a typed name filters, and a name that
  isn't an option yet makes one. Enter keeps it and moves down, Tab moves across, Esc drops it. A press outside keeps it; on
  typed text it then goes on to what it landed on, on a list it does nothing else (design rule 89). In a title (`title`), Shift+Enter keeps it and starts a new row below,
  and ⌘Enter (Ctrl+Enter) keeps it and opens the row's page: a title is one line, so neither breaks it.
  It hands back text; the source reads it for the field's type.

  A field whose kind brings an editor (`kinds`, the source's registry; parts/field-kinds) gets that
  one, and a ref field the app's ref editor (./ref-editor): both float over the value as the
  pickers here do, and close themselves.
-->
<script lang="ts" module>
	import { lazy } from '@parasolui/ui/lazy'

	/** The rich text field (a small ProseMirror) loads the first time a rich text value is typed into. */
	export const richField = lazy(() => import('./RichField.svelte'), 'The rich text field', { pick: (m) => m.default })
	/** The kit's date panel (its month grid and the typed date's reader) loads the first time a date is edited. */
	export const datePanel = lazy(() => import('@parasolui/ui/date-picker'), 'The date panel', { pick: (m) => ({ Panel: m.DatePanel, read: m.parseTypedDate }) })
</script>

<script lang="ts">
	import { onDestroy, untrack } from 'svelte'
	import { TagPicker, type TagOption, type TagPickerClose } from '@parasolui/ui/tag-picker'
	import type { Hue } from '@parasolui/tokens/hues'
	import { Button } from '@parasolui/ui/button'
	import { ParasolIcon } from '@parasolui/ui/icon'
	import { quiet } from './button-looks'
	import { clickAway } from '@parasolui/ui/pointer'
	import type { Field, Value } from '../core/model'
	import { dateInputText, editText, formatValue, optionNamed, optionOf, pickedText, picksById } from '../core/types'
	import { refEditor } from './ref-editor'
	import { floatOver } from './fixed-place'
	import type { FieldKinds } from '../core/kinds'
	import { kindOf } from './field-kinds'
	import { unitAt, unitSpaced } from '../core/units'
	import type { DatePanelClose } from '@parasolui/ui/date-picker'
	import { keepEditorKey } from './edit-keys'
	import { onLeave } from './leave'

	/** Where the edit goes after it's kept: a neighbour, a new row below the title's ('new'), or the row's page ('open'). */
	export type Move = 'down' | 'up' | 'right' | 'left' | 'new' | 'open' | null

	let {
		field,
		value,
		seed = null,
		wrap = false,
		title = false,
		count = 1,
		align = 'start',
		kinds,
		rows,
		create = true,
		oncommit,
		oncancel,
		onoptions,
		onlive,
	}: {
		field: Field
		value: Value
		seed?: string | null
		wrap?: boolean
		/** The row's title: Shift+Enter starts a new row below, ⌘Enter opens the page. */
		title?: boolean
		/** How many values the typing goes into. */
		count?: number
		/** Where the value sits where it's shown, so what's typed starts in the same place. */
		align?: 'start' | 'end'
		/** The source's field kinds (`vm.kinds`): a kind's editor, and the text a value opens as, are read from it. */
		kinds?: FieldKinds
		/** The rows the edit goes into, for an app's editor. */
		rows?: string[]
		/** A name that isn't an option yet can be added as one. False where the source doesn't let properties change (vm.canAddOption). */
		create?: boolean
		/** Opens the field's options to rename, recolour and reorder (the choice list's last line). */
		onoptions?: () => void
		oncommit: (text: string, move: Move) => void
		/** Esc: the edit is dropped. A typed value (text, number, link) hands over what was typed, for a new row's title, which keeps it (vm.cancelEdit). */
		oncancel: (typed?: string) => void
		/** Called with the text as it's typed (typed fields only, not dates, choices or refs), so a page can write it straight away. */
		onlive?: (text: string) => void
	} = $props()

	// The field's kind may bring its own editor; a ref field takes the app's picker when it has one (./ref-editor), else it's typed.
	const kindEditor = $derived(kindOf(kinds, field)?.editor)
	const RefEditor = $derived(kindEditor ?? (field.type === 'ref' ? refEditor() : null))
	// A text field holds rich text unless it's plain or the title (see the markup).
	const rich = $derived(!RefEditor && field.type === 'text' && !field.plain && !field.primary)
	const RichField = $derived(rich ? richField.current : undefined)
	const DatePanel = $derived(!RefEditor && field.type === 'date' ? datePanel.current?.Panel : undefined)
	$effect.pre(() => {
		if (rich && !RichField) richField.preload()
		if (!RefEditor && field.type === 'date' && !DatePanel) datePanel.preload()
	})
	const isChoice = $derived(field.type === 'choice' || field.type === 'multi')
	// The editor starts from the value it opened on; later changes to the props don't reset what's typed.
	const opened = untrack(() => (isChoice ? '' : field.type === 'ref' ? editText(value, field, kinds) : formatValue(value, field, kinds)))
	let text = $state(untrack(() => seed ?? opened))
	let done = false

	function commit(move: Move) {
		if (done) return
		done = true
		oncommit(text, move)
	}
	/** Left, or only moved with its row: then the typing goes on. */
	function onblur(e: FocusEvent & { currentTarget: HTMLInputElement | HTMLTextAreaElement }) {
		const el = e.currentTarget
		if (!done) onLeave(e, el, () => commit(null), () => el.focus())
	}
	// Taken off the page while it's typed in (the app went to another page, its row left the view,
	// another layout): what was typed is kept, as a click away keeps it. RichField keeps its own.
	onDestroy(() => {
		if (done || RefEditor || rich) return
		if (field.type === 'date') {
			// Typed but not read yet: the panel reads its field on Enter or a click away.
			const got = typedDate === null ? null : datePanel.current?.read(typedDate, new Date())
			if (got) dateNow = got.time ? `${got.day}T${got.time}` : got.day
			if ((dateNow ?? '') !== dateOpened) keepDate(null)
		} else if (isChoice) {
			if (multi && ids(picked) !== openedIds) keep(ids(picked), null)
		} else if (text !== opened) commit(null)
	})
	function cancel() {
		if (done) return
		done = true
		oncancel(!RefEditor && !isChoice && field.type !== 'date' && !rich ? text : undefined)
	}

	function onkeydown(e: KeyboardEvent) {
		act(e)
		// The view mustn't act on the key too (⌘A, Delete, an arrow); a ⌘ key the field doesn't use goes on to the app.
		keepEditorKey(e)
	}
	function act(e: KeyboardEvent) {
		if (e.isComposing) return
		if (e.key === 'Escape') {
			e.preventDefault()
			cancel()
		} else if (e.key === 'Enter' && title && (e.metaKey || e.ctrlKey)) {
			e.preventDefault()
			commit('open')
		} else if (e.key === 'Enter' && title && e.shiftKey && count === 1) {
			e.preventDefault()
			commit('new')
		} else if (e.key === 'Enter' && !(wrap && e.shiftKey)) {
			e.preventDefault()
			commit(e.shiftKey ? 'up' : 'down')
		} else if (e.key === 'Tab') {
			e.preventDefault()
			commit(e.shiftKey ? 'left' : 'right')
		}
	}

	/** While the rich field's or date panel's code loads, keys pressed go nowhere (not to the view, where ⌘A or Delete would act on the cells), and Esc drops the edit as the editor's own Esc would. An app's ⌘ key still reaches it (keepEditorKey). */
	function waitKey(e: KeyboardEvent) {
		if (keepEditorKey(e) || e.isComposing || ['Meta', 'Control', 'Alt', 'Shift'].includes(e.key)) return
		e.preventDefault()
		if (e.key === 'Escape') cancel()
	}

	// A number's unit stays beside what's typed, where the value shows it ("1 h" edits as 1, then h),
	// so editing never seems to drop it; the number alone is typed.
	const unit = $derived(field.type === 'number' && field.unit ? { text: field.unit, before: unitAt(field) === 'before', gap: unitSpaced(field) } : null)

	const focus = (el: HTMLInputElement | HTMLTextAreaElement) => {
		el.focus()
		// The caret goes after what's there, ready to add to it.
		el.setSelectionRange(el.value.length, el.value.length)
	}

	// --- dates: the kit's DatePanel over the value. It reads local text (`YYYY-MM-DD`, or with a time
	// `YYYY-MM-DDTHH:mm`); a date left as it opened hands back its stored value, zone and all.
	const dateOpened = untrack(() => (field.type === 'date' && typeof value === 'string' ? dateInputText(value) : ''))
	// Not state: as the editor is taken off the page, state still reads as it was before.
	let dateNow: string | null = untrack(() => dateOpened || null)
	/** What's in the panel's day field since it was last read, if anything. */
	let typedDate = untrack(() => seed)
	function dateTyped(e: Event) {
		const t = e.target as HTMLInputElement
		if (t.matches('input[type="text"]:not(.parasol-date-time)')) typedDate = t.value
	}
	function dateChanged(c: { value: string | null }) {
		// The panel also reports as it's taken off the page, with the date it had: what's typed is still unread.
		if (c.value !== dateNow) typedDate = null
		dateNow = c.value
	}
	function keepDate(move: Move) {
		if (done) return
		done = true
		oncommit((dateNow ?? '') === dateOpened && typeof value === 'string' ? value : (dateNow ?? ''), move)
	}
	function dateClosed(reason: DatePanelClose) {
		if (reason === 'escape') cancel()
		else keepDate(null)
	}

	// --- choices: the kit's TagPicker finds, picks and adds; this decides what each of those keeps.
	let picked = $state<string[]>(untrack(() => (Array.isArray(value) ? [...value] : typeof value === 'string' && value ? [value] : [])))
	const multi = $derived(field.type === 'multi')
	// A field's hue is whatever its data says; the kit's Tag takes the ones it has.
	const choices = $derived((field.options ?? []).map((o): TagOption => ({ id: o.id, label: o.label, hue: o.hue as Hue | undefined })))
	/** What's picked, as the source reads it: by id, or by name for a kind that reads text its own way. */
	const ids = (list: string[], add?: string) => (picksById(field, kinds) ? pickedText(list, add) : [...list.map((id) => optionOf(field, id)?.label ?? id), ...(add ? [add] : [])].join(multi ? ', ' : ''))
	const openedIds = untrack(() => ids(picked))
	let query = $state(untrack(() => seed ?? ''))

	function keep(text: string, move: Move) {
		if (done) return
		done = true
		oncommit(text, move)
	}
	/** One choice is kept as soon as it's picked; several wait for Enter, Esc, Tab or a click away. */
	function onpicked(list: string[]) {
		if (!multi) keep(ids(list), null)
	}
	/** A new option goes straight in by name. */
	function oncreate(name: string) {
		keep(ids(multi ? picked : [], name), null)
	}
	function onclose(reason: TagPickerClose) {
		// Already kept: the picker's focusout as the editor leaves the page comes after its state is
		// torn down, so it reads none of it.
		if (done) return
		// A name typed in full and left is that option, picked.
		const named = reason === 'escape' || !query.trim() ? undefined : optionNamed(field, query.trim())
		if (named && !picked.includes(named.id)) return keep(ids(multi ? [...picked, named.id] : [named.id]), reason === 'tab' ? 'right' : reason === 'shift-tab' ? 'left' : null)
		const kept = ids(picked)
		if (reason === 'tab' || reason === 'shift-tab') keep(kept, reason === 'tab' ? 'right' : 'left')
		else if (!multi) cancel()
		else keep(kept, reason === 'enter' ? 'down' : null)
	}
</script>

{#snippet waiting()}
	<!-- The editor is still loading: this holds the focus until it's drawn and takes its place (waitKey). The value shows beneath, so it draws nothing. -->
	<span class="sr-only" role="textbox" tabindex="-1" aria-label={field.name} aria-readonly="true" aria-busy="true" data-testid="editor-loading" {@attach (el: HTMLElement) => el.focus()} onkeydown={waitKey}></span>
{/snippet}

{#if RefEditor}
	<!-- The app's editor (a kind's, or the ref editor) brings its own list; a kit Popover or Combobox in it takes the click away (design rule 89).
	     It floats over the value as Parasol UI's own pickers do, so opening it never changes the cell's size. -->
	<div class="dv-choose" {@attach floatOver} data-testid="app-editor" data-kind-editor={kindEditor ? field.kind : undefined}><RefEditor {field} {value} {seed} {count} {rows} {oncommit} {oncancel} /></div>
{:else if field.type === 'date'}
	<!-- A press outside keeps what's picked (design rule 89); Esc drops it. -->
	<div class="dv-choose" {@attach floatOver} {@attach clickAway(() => keepDate(null))} oninput={dateTyped} data-testid="date-editor">
		{#if DatePanel}<DatePanel value={dateOpened || null} label={field.name} seed={seed ?? ''} autofocus={seed ? 'field' : 'grid'} onchange={dateChanged} onclose={dateClosed} />{:else}{@render waiting()}{/if}
		{#if count > 1}<p class="dv-count dv-date-count">Sets {count} values</p>{/if}
	</div>
{:else if isChoice}
	<div class="dv-choose dv-choose-tags" {@attach floatOver} {@attach clickAway(() => onclose('blur'))}>
		<TagPicker options={choices} bind:value={picked} bind:query multiple={multi} label="{field.name} options" autofocus onchange={onpicked} oncreate={create ? oncreate : undefined} {onclose} footer={count > 1 || onoptions ? footer : undefined} data-testid="choice-editor" />
	</div>
	{#snippet footer()}
		{#if count > 1}<p class="dv-count">Sets {count} values</p>{/if}
		{#if onoptions}
			<Button variant="ghost" size="sm" class="{quiet} w-full justify-start" onclick={() => ((done = true), onoptions())} data-testid="edit-options"><ParasolIcon name="lucide:tags" class="size-4" />Edit options…</Button>
		{/if}
	{/snippet}
{:else if rich}
	<!-- A text field holds rich text: its own small field, handing back text like the rest. The title stays plain, as the page's title field and InlineEdit type it. -->
	{#if RichField}<RichField {value} {seed} label={field.name} {wrap} {oncommit} {oncancel} {onlive} />{:else}{@render waiting()}{/if}
{:else if wrap || field.type === 'text'}
	<textarea class="dv-edit parasol-field-focus leading-snug" rows="1" bind:value={text} {@attach focus} {onkeydown} oninput={() => onlive?.(text)} {onblur} {@attach clickAway(() => commit(null), { through: true })} aria-label={field.name}></textarea>
{:else if unit}
	<!-- The card is the box; the unit sits in it beside the field, muted as the value shows it. -->
	<div class="dv-edit dv-edit-unit" class:end={align === 'end'} data-testid="unit-editor">
		{#if unit.before}<span class="dv-edit-u" class:gap={unit.gap} data-testid="editor-unit">{unit.text}</span>{/if}
		<input class="num" class:end={align === 'end'} type="text" inputmode="decimal" bind:value={text} {@attach focus} {onkeydown} oninput={() => onlive?.(text)} {onblur} {@attach clickAway(() => commit(null), { through: true })} aria-label={field.name} />
		{#if !unit.before}<span class="dv-edit-u" class:gap={unit.gap} data-testid="editor-unit">{unit.text}</span>{/if}
	</div>
{:else}
	<input class="dv-edit parasol-field-focus" class:num={field.type === 'number'} class:end={align === 'end'} type="text" inputmode={field.type === 'number' ? 'decimal' : undefined} bind:value={text} {@attach focus} {onkeydown} oninput={() => onlive?.(text)} {onblur} {@attach clickAway(() => commit(null), { through: true })} aria-label={field.name} />
{/if}

<style>
	/* The editor lifts out of the cell as a small card (Notion's cell editor): a subtle line, the
	   popover's shadow and the card's corner, over the cell's own edges. No field halo: the lift is
	   the focus, so it never wears the keyboard ring either. */
	.dv-edit {
		position: absolute;
		inset: 0;
		min-height: 100%;
		width: 100%;
		padding: 0 var(--parasol-space-2);
		border: 0;
		border-radius: var(--parasol-radius-6);
		background: var(--background);
		color: var(--foreground);
		font: inherit;
		z-index: 3;
	}
	/*
	 * Text grows down from the value's top as it wraps (never pinned to the bottom, which would hold
	 * it at the cell's height and scroll), with its first line where the value's was: a host can say
	 * where that is with --parasol-edit-pad-y (DetailFields does). Sized to its text, it never scrolls.
	 */
	textarea.dv-edit {
		bottom: auto;
		resize: none;
		field-sizing: content;
		height: auto;
		padding: var(--parasol-edit-pad-y, var(--parasol-space-1-5)) var(--parasol-space-2);
	}
	@supports (field-sizing: content) {
		textarea.dv-edit {
			overflow: hidden;
		}
	}
	/* focus-ok: the lifted card (its line and the popover's shadow) shows the focus. */
	.dv-edit.parasol-field-focus:is(:focus, :focus-visible) {
		outline: 1px solid var(--border);
		outline-offset: -1px;
		box-shadow: var(--parasol-elevation-popover);
	}
	/* Text that wraps gets room to: at least a comfortable reading width, wider than a narrow column. */
	textarea.dv-edit {
		min-width: max(100%, calc(var(--parasol-space-12) * 5));
	}
	.dv-edit.num {
		font-variant-numeric: tabular-nums;
	}
	/* iOS zooms into a field under 16px when it takes focus (rule 76). */
	@media (pointer: coarse) {
		.dv-edit,
		.dv-edit-unit input {
			font-size: max(1rem, 1em);
		}
	}
	/* A number with a unit: the field fills the card and the unit sits at its side. The card shows
	   the focus (its line and shadow) while the field in it has it. */
	.dv-edit-unit {
		display: flex;
		align-items: center;
	}
	/* focus-ok: the lifted card (its line and the popover's shadow) shows the focus, as .dv-edit's own. */
	.dv-edit-unit:focus-within {
		outline: 1px solid var(--border);
		outline-offset: -1px;
		box-shadow: var(--parasol-elevation-popover);
	}
	.dv-edit-unit input {
		flex: 1;
		min-width: 0;
		height: 100%;
		padding: 0;
		border: 0;
		outline: 0;
		background: transparent;
		color: inherit;
		font: inherit;
		font-variant-numeric: tabular-nums;
	}
	.dv-edit-unit input.end {
		text-align: end;
	}
	.dv-edit-u {
		flex: none;
		color: var(--muted-foreground);
	}
	/* A word unit keeps the value's space (12 h); a symbol sits against it ($12, 50%). */
	.dv-edit-u.gap:first-child {
		margin-inline-end: 0.25em;
	}
	.dv-edit-u.gap:last-child {
		margin-inline-start: 0.25em;
	}
	.dv-edit.end {
		text-align: end;
	}
	/* The pickers (the kit's TagPicker and date panel, an app's ref editor) bring their own look; this only puts one over the value.
	   Fixed (floatOver places it), so the pane it opens in can't clip it. */
	.dv-choose {
		position: fixed;
		z-index: 4;
		/* Its own width, not what's left of the window past it: placing it never resizes it. */
		width: max-content;
		max-width: calc(100vw - 16px);
	}
	/* The choice editor is at least as wide as the value, and as wide as its longest word. */
	.dv-choose-tags {
		width: max(var(--dv-over-width), var(--spacing) * 56);
		min-width: min-content;
	}
	.dv-date-count {
		margin: var(--parasol-space-1) 0 0;
		padding: var(--parasol-space-1) var(--parasol-space-2);
		border-radius: var(--parasol-radius-6);
		background: var(--popover);
		box-shadow: var(--parasol-elevation-popover-ring);
	}
	.dv-count {
		margin: 0 var(--parasol-space-1-5) var(--parasol-space-0-5);
		color: var(--muted-foreground);
		font-size: var(--parasol-type-caption);
	}
</style>
