<!--
  A row opened as a page: beside the view (in a dock pane) or in place of it. Its title, every
  property (the kit's DetailFields: click a value to type it, as in the table), and its page of rich text. The arrows step
  through the view's rows; Esc closes (a center peek has no close button: Esc or a click outside). Calculated fields (`computed`: rollups, counts) come after
  the rest under their own heading, with a Σ, a muted value, no edit, and what they come from as a tooltip.
  That heading is a disclosure: folded away, it stays folded on every page of the view (`calculatedClosed`).
  All the properties sit under a Properties heading that folds the same way (`propertiesClosed`).
  The title, the properties and whatever comes under them are one scroll, as in Notion: scroll on and
  the properties go by. A host with more to show under the properties (a parent's children, as tabs)
  passes `body`: it gets the page's editor as a snippet to place. A body that flows (`bodyFlows`, a
  Notes tab) runs on in the page's column; one that doesn't (a data view) ends the column, at the
  text's width and a pane tall, so scrolled past the properties it fills the pane and scrolls
  inside itself (on the sheet in Paper mode).
  A picture the source can store (`Source.putImage`) is dropped, pasted or picked in place (ImageSlot).
  The row's own page cover (the source's `pageCover` field, not the cards' picture) runs across the
  top as the kit's Cover: pointing at it shows Change and Reposition (its focal point and zoom, kept
  with the picture so a card showing it crops it the same), and a row with none offers Add cover over
  the title. It isn't listed again under Properties.
  With the writing modes' `section` (writing.ts), one heading's section shows on its own (drilled
  into from the app's outline): the heading path bar (HeadingPathBar) comes under the top bar, the
  title is the heading's (typing renames it, with its level before it), the properties step away,
  and the editor shows only that section. Drilling in starts at the section's top; coming back to
  the whole page keeps its heading in view.
  The bar, cover, title and column are PageShell's, the shell every page uses (an app's own pages
  too); this fills its bar and puts the properties and the page's text under the title.
-->
<script lang="ts" module>
	import type { Picture } from '@parasolui/ui/picture'
	import type { ViewModel } from '../view-model.svelte'
	/** How the page was open before Focus mode gave it the window (kept across the page being made anew). */
	const focusFrom: { was: 'side' | 'center' | null } = { was: null }
	/** The cover each view's page last showed: kept here since a step makes the page anew. */
	const coverShown = new WeakMap<ViewModel, Picture>()
</script>

<script lang="ts">
	import { untrack, type ComponentProps, type Snippet } from 'svelte'
	import { ParasolIcon } from '@parasolui/ui/icon'
	import { Button } from '@parasolui/ui/button'
	import * as DropdownMenu from '@parasolui/ui/dropdown-menu'
	import { TableOfContentsMenu } from '@parasolui/ui/table-of-contents'
	import type { CoverHeight } from '@parasolui/ui/cover'
	import { COVER_NEIGHBORS, decodedPictures, pictureOf, savingData, srcOf } from '@parasolui/ui/picture'
	import { DetailFields, PrevNext, shellTooltip, type DetailField } from '@parasolui/ui/desktop'
	import { formatOf } from '@parasolui/ui/text'
	import type PageEditor from '@parasolui/editor/page-editor'
	import { blankText, pageEditor } from './page-editor'
	import { isOverride, isUnlisted, orderAt, type Field, type Value } from '../core/model'
	import { openIn } from '../core/view'
	import { copyValueText, iconField, rowIconUpload, setRowIcon, writable } from '../core/commands'
	import { isIconCell } from '../core/model'
	import CellEditor from '../parts/CellEditor.svelte'
	import CellValue from '../parts/CellValue.svelte'
	import ImageSlot from '../parts/ImageSlot.svelte'
	import PageShell from './PageShell.svelte'
	import PageFold from './PageFold.svelte'
	import HeadingPathBar from './HeadingPathBar.svelte'
	import type { SectionStep } from '@parasolui/editor'
	import { Staged } from './staged.svelte'
	import { paneEasing } from '@parasolui/ui/motion'
	import type { PageWriting } from './writing'

	type EditorProps = ComponentProps<typeof PageEditor>

	let {
		vm,
		id,
		as,
		body,
		bodyFlows = false,
		bodyWide = false,
		menu,
		top,
		listed,
		propertiesHere = true,
		barOver,
		crumbs,
		stacked = false,
		writing,
	}: {
		vm: ViewModel
		id: string
		/** Where it shows: beside the view (side peek), in a dialog over it (center peek), or in its place. */
		as: 'side' | 'center' | 'page'
		/** Replaces the page under the properties; it's handed the page's editor (`notes`) to place, a Notes tab say. */
		body?: Snippet<[Snippet]>
		/**
		 * The body flows on under the properties, in the page's one scroll, as the page's own text
		 * does (a Notes tab). Without it the properties keep the top and the body fills the rest with
		 * a scroll of its own (a data view, whose header and toolbar stay put).
		 */
		bodyFlows?: boolean
		/** A body that doesn't flow spans the pane's width (less its side room), not the text's: the page's Full width. */
		bodyWide?: boolean
		/** The app's own items for the page's … menu (DropdownMenu items), above Delete. */
		menu?: Snippet
		/** Under the title, above the properties (a page layout's property groups, page/PageProperties). */
		top?: Snippet
		/** The properties the Properties list shows, of those it would (a page layout's: less those in a group). */
		listed?: (fields: Field[]) => Field[]
		/** Whether the Properties list is on the page (a page layout can put it in the app's right pane instead). */
		propertiesHere?: boolean
		/** In place of the top bar's controls (a mode's own bar, Customize layout's); Esc is then the bar's, not Close. */
		barOver?: Snippet
		/** In the top bar after Close and the mode switch: where the page sits (the app's breadcrumbs). */
		crumbs?: Snippet
		/** A phone's page in place of the view (ViewHost below its stackBelow): Back, and no switch to beside the view. */
		stacked?: boolean
		/** The writing modes, off without it (writing.ts): Paper, Focus and Hemingway, and the app's parts round them. */
		writing?: PageWriting
	} = $props()

	// Writing modes (writing.ts). Focus mode gives the page the window and puts it back after: a peek
	// opens as a full page and goes back to the peek it was (the page is made anew on the switch, so
	// where it was is kept outside it, focusFrom).
	const focusOn = $derived(!!writing?.focus?.())
	const paperOn = $derived(!!writing?.paper?.(id))
	const hemingwayOn = $derived(writing?.hemingway?.(id) ?? null)
	/** One heading's section shown on its own (writing.ts `section`), or null for the whole page. */
	const sectionPath = $derived.by(() => {
		const p = writing?.section?.path(id)
		return p?.length ? p : null
	})
	const sectionHead = $derived(sectionPath?.[sectionPath.length - 1] ?? null)
	const setSection = (path: SectionStep[] | null) => writing?.section?.set(id, path?.length ? path : null)
	/** In Focus mode the properties step away too, unless the app keeps them; and in a shown section, whose title is its heading. */
	const propsShown = $derived((!focusOn || !!writing?.details?.()) && !sectionPath)
	let count = $state.raw({ words: 0, selected: 0 })
	$effect(() => {
		const on = focusOn
		untrack(() => {
			if (on && !stacked && as !== 'page') ((focusFrom.was = as), vm.open(id, 'page'))
			// Only the full page puts it back: the peek's own page may still be there, sliding away.
			else if (!on && focusFrom.was && as === 'page') {
				const was = focusFrom.was
				focusFrom.was = null
				if (as === 'page') vm.open(id, was)
			}
		})
	})

	const at = $derived(vm.position(id))
	const fields = $derived.by(() => {
		const all = vm.source.fields.filter((f) => !f.primary && !f.computed && !f.pageCover && !f.pageIcon && !isUnlisted(f))
		return listed ? listed(all) : all
	})
	/** A property's name opens Edit property beside it (Notion's), where the source lets properties change. */
	const propsEditable = $derived(!!vm.source.can.editFields && !!vm.source.updateField)
	const calculated = $derived.by(() => {
		const all = vm.source.fields.filter((f) => !f.primary && f.computed)
		return listed ? listed(all) : all
	})
	/** The row's page cover: the source's `pageCover` field, changed in place when the source stores pictures. */
	const coverOn = $derived(vm.source.fields.find((f) => f.pageCover && f.type === 'image'))
	const coverField = $derived(coverOn && vm.source.putImage ? coverOn : null)
	const pic = $derived(coverOn ? pictureOf(vm.cell(id, coverOn.id).value) : null)
	const putCover = (p: Blob | Picture | null) => {
		if (!coverField) return
		keepFocus()
		return vm.source.putImage?.(id, coverField.id, p)
	}
	const coverPrevious = untrack(() => coverShown.get(vm) ?? null)
	const onCoverShown = (p: Picture | null) => (p ? coverShown.set(vm, p) : coverShown.delete(vm))
	// A page opened afresh starts with its own cover, not the last one shown.
	$effect(() => () => {
		if (!vm.opened) coverShown.delete(vm)
	})
	$effect(() => {
		if (!pic) coverShown.delete(vm)
	})
	/** The neighbors' covers, nearest first, as one string so an unrelated change doesn't fetch again. */
	const neighborCovers = $derived.by(() => {
		if (!coverOn || at < 0) return ''
		const found: string[] = []
		for (let distance = 1; distance <= COVER_NEIGHBORS; distance++) {
			for (const row of [orderAt(vm.order, at + distance), orderAt(vm.order, at - distance)]) {
				const neighbor = row ? pictureOf(vm.cell(row, coverOn.id).value) : null
				if (neighbor) found.push(neighbor.src)
			}
		}
		return found.join('\n')
	})
	const ownCover = $derived(pic?.src ?? null)
	$effect(() => {
		const own = ownCover
		const neighbors = neighborCovers
		if (!neighbors || savingData()) return
		let live = true
		const ahead = () => {
			if (live) for (const src of neighbors.split('\n')) decodedPictures.decode(src).catch(() => {})
		}
		// The page's own cover first, so the neighbors never slow it down.
		;(own ? decodedPictures.decode(own) : Promise.resolve()).then(ahead, ahead)
		return () => (live = false)
	})
	/** The row's page icon: the source's `pageIcon` field, over the title; Add icon and a click on it change it when it's writable. */
	const iconOn = $derived(iconField(vm.source))
	const iconValue = $derived.by(() => {
		const v = iconOn ? vm.cell(id, iconOn.id).value : null
		return typeof v === 'string' || isIconCell(v) ? v : null
	})
	const iconEditable = $derived(!!iconOn && writable(vm.source, iconOn.id))
	const iconUpload = $derived.by(() => {
		const up = rowIconUpload(vm.source, id)
		return up && ((file: File) => (keepFocus(), up(file)))
	})
	/**
	 * After a change made with the cover's or the icon's controls (a picker that shut, Save on a
	 * reposition, Remove, Add icon giving way to the icon), focus that fell to the document comes
	 * back to the page, so ⌘Z there undoes it (undoKey) without a click back in. As vm.refocus does
	 * for the view.
	 */
	function keepFocus() {
		const page = titleEl?.closest<HTMLElement>('.dv-page')
		setTimeout(() => {
			const now = document.activeElement
			if (page?.isConnected && (!now || now === document.body || now === document.documentElement)) page.focus({ preventScroll: true })
		})
	}
	/**
	 * The cover's height is the source's (on its cover field), so every page shows it the same. Set
	 * wherever the cover can be changed: it's the cover's look, as its framing is, so a source whose
	 * properties are fixed (`can.editFields: false`) still sets it, unless it says it doesn't keep it
	 * (`can.coverHeight: false`).
	 */
	const setCoverHeight = $derived(
		coverField && vm.source.updateField && vm.source.can.coverHeight !== false
			? (h: CoverHeight) => {
					const kept = { ...(h.size !== undefined && { size: h.size }), ...(h.collapsed && { collapsed: true }), ...(h.ratio && { ratio: h.ratio }) }
					keepFocus()
					vm.source.updateField?.(coverField.id, { coverHeight: Object.keys(kept).length ? kept : undefined })
				}
			: undefined,
	)
	/** Types whose value has controls of its own. */
	// A picture is live too: in a button its double-click would edit, not open it large (rule 96).
	const LIVE = new Set(['checkbox', 'url', 'email', 'phone', 'ref', 'image'])
	const empty = (v: unknown) => v == null || v === '' || (Array.isArray(v) && !v.length)
	/** A picture the source can store (`putImage`) is changed in place: dropped, pasted or picked. */
	const slot = (f: Field) => f.type === 'image' && !f.computed && !!vm.source.putImage
	/** The properties as the kit's list: a value is a button that edits it, or, with controls of its own, has Edit beside it (a tick box is its own editor). */
	const propsOf = (list: Field[]) =>
		list.map((f) => {
			const data = vm.cell(id, f.id)
			// A tick box always has a value: no value is not ticked, drawn as an empty box.
			const none = f.type !== 'checkbox' && empty(data.value)
			if (slot(f)) return { key: f.id, label: f.name, icon: vm.icon(f), testid: `page-prop-${f.id}`, live: true, editable: false, marked: isOverride(data), empty: false, field: f, data }
			// A kind whose cell has a control of its own (a button) is live, value or not.
			const own = !!vm.kind(f)?.live
			const live = own || (LIVE.has(f.type) && !none)
			return { key: f.id, label: f.name, icon: vm.icon(f), testid: `page-prop-${f.id}`, live, editable: vm.writes(f) && !f.computed && !(live && f.type === 'checkbox' && !own), marked: isOverride(data), empty: none && !own && !data.error, copy: own ? '' : copyValueText(data.value, f, vm.kinds), field: f, data } satisfies DetailField & { field: Field; data: unknown }
		})
	const rowProps = $derived(propsOf(fields))
	// A calculated value is always drawn by the snippet (Empty too), so every one sits at the same inset.
	const calcProps = $derived(propsOf(calculated).map((p) => ({ ...p, empty: false, none: p.empty })))
	const calcOpen = $derived(!vm.view.calculatedClosed)
	const calcId = $props.id()
	const propsOpen = $derived(!vm.view.propertiesClosed)
	const propsId = `${calcId}-props`
	const propCount = $derived(rowProps.length + calcProps.length)
	// Drawn in steps as it opens (staged.svelte.ts): the shell and about a screenful of properties at
	// once, the rest a frame at a time, then the page's text, so a side peek's opening ease keeps its
	// frames. A short page is drawn whole in its first frame.
	const refsIn = (v: unknown) => 1 + (Array.isArray(v) ? v.length : 0)
	const staged = new Staged(
		() => id,
		() => (propsOpen ? [...rowProps.map((p) => refsIn(p.data.value)), ...(calcOpen ? calcProps.map((p) => refsIn(p.data.value)) : [])] : []),
		{ wait: () => paneEasing.on },
	)
	const shownProps = $derived(staged.count >= rowProps.length ? rowProps : rowProps.slice(0, staged.count))
	const shownCalc = $derived(staged.count <= rowProps.length ? [] : staged.count >= rowProps.length + calcProps.length ? calcProps : calcProps.slice(0, staged.count - rowProps.length))
	let editing = $state<string | null>(null)
	let page = $state<PageEditor>()
	const Editor = $derived(pageEditor.current)
	$effect.pre(() => {
		if (!Editor) pageEditor.preload()
	})
	/** A full page shrinks back to the view's peek (side, unless the view opens pages in the center). */
	const peek = $derived(openIn(vm.view) === 'center' ? 'center' : 'side')
	/** In place of the view on a phone: Back. A phone's center peek is a sheet over it: Close. */
	const back = $derived(stacked && as === 'page')
	const modeLabel = $derived(as !== 'page' ? 'Open as full page' : peek === 'center' ? 'Open in center peek' : 'Open in side peek')
	let titleEl = $state<HTMLTextAreaElement>()
	// It opens with the row's title, so a page whose effects are held up never shows "Untitled".
	let title = $state(untrack(() => vm.title(id)))
	/** Typed in since it last followed the row: only then does the field keep its own text. */
	let typed = false

	// The title field follows the row (another row opened, an undo, rows arriving late) unless it's being typed in.
	$effect(() => {
		const t = vm.title(id)
		if (!typed) title = t
	})

	// What's typed is written as it's typed, so the row's other views (lists, boards, a parent's page) follow
	// along; each edit is one undo step (its merge key), and Esc puts back what was there before it.
	let edit = 0
	let titleKey = ''
	let titleWas = ''
	function liveTitle() {
		if (!typed) ((typed = true), (titleKey = `title:${id}:${++edit}`), (titleWas = vm.title(id)))
		vm.setTitle(id, title, titleKey)
	}
	function keepTitle() {
		if (typed) vm.setTitle(id, title.trim(), titleKey)
		typed = false
	}
	function undoTitle() {
		if (typed) vm.setTitle(id, titleWas, titleKey)
		typed = false
		title = vm.title(id)
	}
	let fieldKey = ''
	/** The value the field had when its editor opened, and whether typing has written over it. */
	let fieldWas: { value: Value; written: boolean } | null = null
	function startEdit(f: Field) {
		editing = f.id
		fieldKey = `field:${id}:${f.id}:${++edit}`
		fieldWas = { value: $state.snapshot(vm.source.cell(id, f.id).value) as Value, written: false }
	}
	function live(f: Field, text: string) {
		if (fieldWas) fieldWas.written = true
		vm.source.writeText([{ row: id, field: f.id, text }], `Edit ${f.name}`, fieldKey)
	}
	function commit(f: Field, text: string) {
		vm.source.writeText([{ row: id, field: f.id, text }], `Edit ${f.name}`, fieldKey)
		editing = fieldWas = null
	}
	function cancel(f: Field) {
		const was = fieldWas
		if (was?.written) vm.source.write([was.value == null || was.value === '' ? { row: id, field: f.id, revert: true } : { row: id, field: f.id, value: was.value }], `Edit ${f.name}`, fieldKey)
		editing = fieldWas = null
	}
	// A shown section's title is its heading: typing renames it (the editor hands back the new path).
	let headTyped = $state<string | null>(null)
	const shownTitle = $derived(sectionHead ? (headTyped ?? sectionHead.text) : title)
	function setShownTitle(v: string) {
		if (sectionHead) headTyped = v
		else title = v
	}
	function titleInput(e: Event & { currentTarget: HTMLTextAreaElement }) {
		if (!sectionHead) return liveTitle()
		page?.renameSection(e.currentTarget.value.replace(/\n/g, ' '))
	}
	function titleBlur() {
		if (sectionHead) headTyped = null
		else keepTitle()
	}
	// Drilling in starts at the section's top; coming back to the whole page keeps its heading in view.
	let shownWas: SectionStep[] | null = null
	$effect(() => {
		const now = sectionPath
		const was = untrack(() => shownWas)
		shownWas = now
		if (!was && !now) return
		const scroll = untrack(() => titleEl)?.closest<HTMLElement>('.dv-scroll')
		if (!scroll) return
		// After the editor has shown the change.
		requestAnimationFrame(() => {
			if (now) {
				// Another section (not the same one renamed): from its top.
				if (!was || now.length !== was.length || now.some((s, i) => i < now.length - 1 && s.text !== was[i]?.text)) scroll.scrollTop = 0
				return
			}
			const heading = was ? page?.headingElement(was) : null
			if (heading) heading.scrollIntoView({ block: 'start' })
		})
	})
	/** A click below the text (as in Notion): a new last line, in the shown section when there is one. */
	/** A page whose text can't be changed here and that has none (nor extensions that bring their own): no editor at all, not an empty one. */
	const noText = (row: string) => vm.textLocked && blankText(vm.source.body?.(row)) && !(vm.source.editorExtensionsFor?.(row) ?? vm.source.editorExtensions)
	function clickBelow(e: MouseEvent) {
		if (e.target !== e.currentTarget) return
		const text = (e.currentTarget as HTMLElement).querySelector('.ProseMirror')
		if (vm.textLocked) return
		if (text && e.clientY > text.getBoundingClientRect().bottom) page?.addLineAtEnd()
		else page?.focus()
	}
	/**
	 * A finger's tap under the page's end, past `.dv-body`: a new last line too. Not a mouse's press there, which the
	 * editor's box selection answers, nor a tap in the margin beside the text, which would only raise the keyboard.
	 */
	function tapUnder(e: MouseEvent) {
		if (vm.textLocked || !matchMedia('(hover: none) and (pointer: coarse)').matches) return
		const text = (e.currentTarget as HTMLElement).querySelector('.ProseMirror')
		if (text && e.clientY > text.getBoundingClientRect().bottom) page?.addLineAtEnd()
	}
	function key(e: KeyboardEvent) {
		if (e.key === 'Escape' && !barOver && !editing && !(e.target as HTMLElement).closest('.pm-doc, textarea')) (e.preventDefault(), vm.close())
		else if (undoKey(e)) e.preventDefault()
	}
	/**
	 * ⌘Z, ⇧⌘Z (⌘Y) on the page, outside its text and fields (which keep their own undo): the view's
	 * history, where the page's changes go (a property, the cover and its framing and height, the
	 * icon). Only when there's a step to take, so with nothing here an app's undo router still gets
	 * the key; with one, it would have picked this view anyway (the page is inside it).
	 */
	function undoKey(e: KeyboardEvent): boolean {
		const mod = (e.metaKey || e.ctrlKey) && !(e.metaKey && e.ctrlKey)
		if (!mod || e.altKey || e.defaultPrevented) return false
		const k = e.key.toLowerCase()
		const did = k === 'z' || e.code === 'KeyZ' ? (e.shiftKey ? 'redo' : 'undo') : (k === 'y' || e.code === 'KeyY') && !e.shiftKey ? 'redo' : null
		if (!did || (e.target as HTMLElement).closest?.('input, textarea, select, [contenteditable]:not([contenteditable="false"])')) return false
		if (did === 'undo' ? !vm.canUndo : !vm.canRedo) return false
		vm[did]()
		return true
	}
</script>

<!-- The shell (bar, cover, title, column) is the one every page uses (PageShell); a row's page fills
     the bar with its controls and puts its properties and page of text under the title. -->
{#if writing}
	<div class="dv-writing-page" data-testid="page-writing" data-row={id}>
		{@render shell()}
		{#if !focusOn && writing.status}{@render writing.status({ id, words: count.words, selected: count.selected })}{/if}
		{@render writing.over?.(id)}
	</div>
{:else}
	{@render shell()}
{/if}

{#snippet shell()}
<PageShell
	full={as === 'page'}
	cover={pic}
	{coverPrevious}
	oncovershown={onCoverShown}
	coverEditable={!!coverField}
	oncover={putCover}
	oncoverupload={putCover}
	coverHeight={coverOn?.coverHeight}
	oncoverheight={setCoverHeight}
	coverHeightLabel="Cover height for all pages"
	icon={iconValue}
	onicon={iconEditable ? (i) => (keepFocus(), setRowIcon(vm.source, id, i)) : undefined}
	oniconupload={iconEditable ? iconUpload : undefined}
	page={id}
	bind:title={() => shownTitle, setShownTitle}
	bind:titleEl
	titleReadonly={sectionHead ? !page : vm.primary?.readOnly || vm.readOnly}
	titleBadge={sectionHead ? `H${sectionHead.level}` : undefined}
	ontitleinput={titleInput}
	ontitleblur={titleBlur}
	ontitlekeydown={(e) => {
		// Enter, Tab and Down go on into the page (the shell's); Esc here also puts back what was there.
		// The text may not be drawn yet (it follows the opening ease): those keys draw it first.
		if (e.key === 'Enter' || e.key === 'Tab' || e.key === 'ArrowDown') staged.finish()
		if (e.key === 'Escape') (e.preventDefault(), sectionHead ? (headTyped = null) : undoTitle(), titleEl?.blur())
	}}
	onkeydown={key}
	onblank={tapUnder}
	after={body && !bodyFlows ? hostBody : undefined}
	afterWide={bodyWide}
	paper={paperOn}
	desk={paperOn ? writing?.desk?.(id) : undefined}
	bind:deskRepositioning={() => !!writing?.deskRepositioning?.on(id), (on) => writing?.deskRepositioning?.set(id, on)}
	focus={focusOn}
	barHidden={!!writing?.barHidden?.()}
	text={writing?.text?.(id)}
	subbar={sectionPath ? headingPath : undefined}
>
	{#snippet bar()}
		{#if barOver}{@render barOver()}{:else}
		{#if as !== 'center' || stacked}<Button variant="ghost" size="icon-sm" aria-label={back ? 'Back' : 'Close'} onclick={() => vm.close()} data-testid="page-close" {@attach shellTooltip({ text: back ? 'Back (Esc)' : 'Close (Esc)' })}><ParasolIcon name={back ? 'lucide:chevron-left' : as === 'center' ? 'lucide:x' : as === 'page' ? 'lucide:arrow-left' : 'lucide:panel-right-close'} class={back ? 'size-5' : undefined} /></Button>{/if}
		{#if !stacked}<Button variant="ghost" size="icon-sm" aria-label={modeLabel} onclick={() => vm.open(id, as === 'page' ? peek : 'page')} data-testid="page-mode" {@attach shellTooltip({ text: modeLabel })}><!-- At the page's top-left, so its arrows point up-left and down-right (Lucide's, mirrored). --><ParasolIcon name={as === 'page' ? 'lucide:minimize-2' : 'lucide:maximize-2'} class="dv-mirror" /></Button>{/if}
		{#if crumbs}<span class="flex min-w-0 flex-1 items-center">{@render crumbs()}</span>{:else}<span class="flex-1"></span>{/if}
		<PrevNext position={at >= 0 ? formatOf(at + 1, vm.rowCount) : undefined} onprev={at > 0 ? () => vm.step(-1) : undefined} onnext={at >= 0 && at < vm.rowCount - 1 ? () => vm.step(1) : undefined} />
		{@render writing?.bar?.(id)}
		<!-- Always there: the Table of contents choice is in it. -->
		<DropdownMenu.Root>
			<DropdownMenu.Trigger>
				{#snippet child({ props })}
					<Button {...props} variant="ghost" size="icon-sm" aria-label="More" data-testid="page-more" {@attach shellTooltip({ text: 'More' })}><ParasolIcon name="lucide:ellipsis" /></Button>
				{/snippet}
			</DropdownMenu.Trigger>
			<!-- As wide as its longest row (a label and its shortcut on one line), never narrower than before. -->
			<DropdownMenu.Content
				align="end"
				class="w-max min-w-56"
				onCloseAutoFocus={(e) => {
					// A hidden bar (Hide Toolbar) would stay out while focus is back on its ⋯: give it to the page's text.
					if (!writing?.barHidden?.()) return
					e.preventDefault()
					page?.focus()
				}}
			>
				{#if vm.source.addRow}<DropdownMenu.Item onSelect={() => vm.duplicate([id])} data-testid="page-duplicate"><ParasolIcon name="lucide:copy-plus" />Duplicate</DropdownMenu.Item>{/if}
				{@render menu?.()}
				{#if vm.source.addRow || menu}<DropdownMenu.Separator />{/if}
				{@render writing?.menu?.(id)}
				<TableOfContentsMenu />
				{#if vm.source.removeRows}
					<DropdownMenu.Separator />
					<DropdownMenu.Item variant="destructive" onSelect={() => (vm.close(), vm.removeRows([id]))} data-testid="page-delete"><ParasolIcon name="lucide:trash-2" />{vm.deleteWords?.label ?? 'Delete'}</DropdownMenu.Item>
				{/if}
			</DropdownMenu.Content>
		</DropdownMenu.Root>
		{/if}
	{/snippet}

	{#if top && propsShown}{@render top()}{/if}
	{#if propCount && propsShown && propertiesHere}
	<section class="dv-props-group" aria-label="Properties" data-testid="page-properties">
	<PageFold label="Properties" open={propsOpen} count={propCount} controls={propsId} ontoggle={() => (vm.view.propertiesClosed = propsOpen || undefined)} testid="page-properties-toggle" />
	{#if propsOpen}
	<div class="dv-props" id={propsId} data-no-box-select>
		<DetailFields fields={shownProps} {editing} onedit={(p) => startEdit(p.field)} label={propsEditable ? propLabel : plainLabel}>
			{#snippet value(p)}
				{#if slot(p.field)}
					<ImageSlot value={srcOf(p.data.value)} label={p.field.name} testid="page-image-{p.field.id}" onput={(file) => vm.source.putImage?.(id, p.field.id, file)} />
				{:else}
					<CellValue field={p.field} value={p.data.value} error={p.data.error} kinds={vm.kinds} row={id} wrap lightbox muted={p.data.origin === 'formula' && p.field.type === 'text'} ontoggle={!writable(vm.source, p.field.id) ? undefined : () => vm.setAll([{ row: id, field: p.field.id }], p.data.value === true ? 'no' : 'yes')} />
				{/if}
			{/snippet}
			{#snippet editor(p)}
				<CellEditor field={p.field} value={p.data.value} kinds={vm.kinds} rows={[id]} oncommit={(t) => commit(p.field, t)} oncancel={() => cancel(p.field)} onlive={(t) => live(p.field, t)} onoptions={vm.canEditOptions(p.field) ? () => ((editing = null), vm.editOptions(p.field.id, document.querySelector<HTMLElement>(`[data-testid="page-prop-name-${CSS.escape(p.field.id)}"]`) ?? vm.host)) : undefined} />
			{/snippet}
		</DetailFields>
		{#if calcProps.length && (!calcOpen || shownCalc.length)}
			<div class="dv-calculated" data-testid="page-calculated">
				<PageFold label="Calculated" open={calcOpen} count={calcProps.length} controls={calcId} ontoggle={() => (vm.view.calculatedClosed = calcOpen || undefined)} testid="page-calculated-toggle" />
				{#if calcOpen}
					<div id={calcId}>
						<DetailFields fields={shownCalc} label={plainLabel}>
							{#snippet value(p)}
								<span class="dv-calc-value" {@attach shellTooltip({ text: p.field.computed ?? '' })}>{#if p.none}Empty{:else}<CellValue field={p.field} value={p.data.value} kinds={vm.kinds} row={id} wrap muted lightbox />{/if}</span>
							{/snippet}
						</DetailFields>
					</div>
				{/if}
			</div>
		{/if}
	</div>
	{/if}
	</section>
	{/if}

	{#if body && bodyFlows}
		<div class="dv-flow-body">{@render body(notes)}</div>
	{:else if !body}
		<!-- The rest of the pane belongs to the page: a click below the last line puts the caret at its end. -->
		<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
		<div class="dv-body" data-toc-content onclick={clickBelow}>{@render notes()}</div>
	{/if}
</PageShell>
{/snippet}

{#snippet propLabel(p: (typeof shownProps)[number])}
	<Button variant="ghost" size="xs" class="dv-prop-name" aria-label="Edit property {p.label}" onclick={(e: MouseEvent) => vm.editProperty(p.field.id, e.currentTarget as HTMLElement)} data-testid="page-prop-name-{p.field.id}">
		{@render nameText(p)}
	</Button>
{/snippet}

{#snippet plainLabel(p: (typeof shownProps)[number])}{@render nameText(p)}{/snippet}

<!-- A name too long for its column ends in "…" and shows whole in a tooltip, only while it's cut. -->
{#snippet nameText(p: (typeof shownProps)[number])}
	{#if p.icon}<ParasolIcon name={p.icon} class="size-3.5 shrink-0 opacity-60" />{/if}<span class="dv-prop-label" {@attach shellTooltip({ text: p.label, truncated: true })}>{p.label}</span>
{/snippet}

{#snippet headingPath()}
	<HeadingPathBar title={vm.title(id)} icon={iconValue} path={sectionPath ?? []} onnavigate={(depth) => setSection(sectionPath?.slice(0, depth) ?? null)} />
{/snippet}

{#snippet hostBody()}{@render body?.(notes)}{/snippet}

{#snippet notes()}
	<!-- The text is drawn last as the page opens (staged), and only once its document is here: a
	     source that fetches a page when it's opened (a query source) has it a moment later, and the
	     editor reads its document once, so it waits. -->
	{#if Editor && staged.done}
		{#key `${id}${vm.textLocked ? ' read' : ''}`}{#if (vm.source.bodyLoaded?.(id) ?? true) && !noText(id)}
			<!-- The source's editor services and extensions: the app's page tree and mentions, its own block kinds.
			     Text that can't be changed here (`readOnly`, `pageText="read"`) shows no "Write, or type / for blocks" line. -->
			<Editor bind:this={page} {id} doc={vm.source.body?.(id) ?? null} readOnly={vm.textLocked} hemingway={hemingwayOn} onwords={writing?.status ? (c: { words: number; selected: number }) => (count = { words: c.words, selected: c.selected }) : undefined} label="{vm.title(id) || 'Untitled'} page" services={vm.source.editorServices as EditorProps['services']} extensions={(vm.source.editorExtensionsFor?.(id) ?? vm.source.editorExtensions) as EditorProps['extensions']} onchange={(d, row) => vm.source.setBody?.(row, d)} {...writing?.editor?.(id)} {...vm.textLocked && { placeholder: '' }} section={sectionPath} onsection={(p: SectionStep[]) => setSection(p)} onsectiongone={() => setSection(null)} />
		{/if}{/key}
	{/if}
{/snippet}

<style>
	:global(.dv-mirror) {
		transform: scaleX(-1);
	}
	/* The kit's list brings a section's top margin; here the page's own gap spaces it. */
	.dv-props :global(.parasol-fields) {
		margin-top: 0;
	}
	/* A number lines up with the other values here; only a table's column puts it at the end. */
	.dv-props :global(.dv-text.num) {
		text-align: start;
	}
	/* One fixed label column for both groups (Notion's): a value stays near its name at any width,
	   and a longer name ends in "…". Narrower (a phone), each label sits over its value. */
	@container parasol-fields (min-width: 24em) {
		.dv-props :global(.parasol-fields dl) {
			grid-template-columns: 10rem minmax(0, 1fr);
		}
		.dv-props :global(.parasol-fields dt) {
			padding-inline-end: var(--parasol-space-3);
		}
		.dv-props :global(.dv-prop-label) {
			overflow: hidden;
			overflow-wrap: normal;
			text-overflow: ellipsis;
			white-space: nowrap;
		}
	}
	/* The picture slot brings its own inset (a hairline on hover). */
	.dv-props :global(.parasol-fields-live:has(> .dv-slot)) {
		padding: 0;
	}
	/* A property's name is a quiet button that opens Edit property; it reads as the label it was. */
	.dv-props :global(.dv-prop-name) {
		justify-content: flex-start;
		min-width: 0;
		max-width: 100%;
		height: auto;
		min-height: var(--parasol-space-6);
		margin-inline-start: calc(-1 * var(--parasol-space-1-5));
		padding-inline: var(--parasol-space-1-5);
		color: inherit;
		font-weight: inherit;
		text-align: start;
	}
	.dv-props :global(.dv-prop-label) {
		min-width: 0;
		overflow-wrap: anywhere;
		white-space: normal;
	}
	.dv-calculated {
		margin-top: var(--parasol-space-4);
	}
	.dv-calculated :global(.parasol-fields) {
		margin-top: 0;
	}
	/* A flowing body is at least a pane tall too, so the page is never shorter than with the other
	   kind: a host switching between the two (Tasks | Notes) keeps its scroll, and its tabs their
	   place (rule 93). */
	.dv-flow-body {
		display: flex;
		flex-direction: column;
		flex: 1;
		min-height: 100cqh;
	}
	/* Calculated values: muted (CellValue's muted covers text; this covers the rest), inset like a typed
	   value's button, and a tooltip says what they come from. */
	.dv-calc-value {
		display: block;
		flex: 1;
		min-width: 0;
		/* Its cell is inset already: a value starts where a typed one's text does (past its button's border). */
		padding: var(--parasol-space-1) 0 var(--parasol-space-1) 1px;
		color: var(--muted-foreground);
		cursor: help;
	}
	/* With the writing modes, the page and the status line under it share the pane's height. */
	.dv-writing-page {
		position: relative;
		display: flex;
		flex-direction: column;
		flex: 1;
		min-width: 0;
		min-height: 0;
		height: 100%;
	}
	.dv-writing-page > :global(.dv-page) {
		flex: 1;
		min-height: 0;
	}
	/* No line between the title (or the properties) and the text, as in Notion (rule 114): the
	   column's own gap is the only room above it, the same with properties or without. */
	.dv-body {
		flex: 1;
		cursor: text;
	}
</style>
