<!--
  A page's outer shell, the one every page uses: a data view's row page (ItemPage, beside the view,
  in a center peek or in its place) and an app's own pages (the catalog's Pages section). It draws
  the pane's top bar (the host fills it: `bar`), then the page's one scroll: the cover across the
  top, the page's column with Add icon and Add cover, the icon (`icon`, over the cover's bottom edge
  as Notion's) and the title typed in place, and whatever the host puts under the title (`children`: properties,
  the editor, sub-pages). Only that body differs between pages; the shell is shared so they never
  drift apart. The scroll keeps the scrollbar's room on its end side (`scrollbar-gutter: stable`) and
  pads its start side by as much (`gutterVariable`, measured: 0 with overlay scrollbars), so the
  column and Paper mode's sheet sit centered in the pane with classic scrollbars, while the cover
  takes that padding back and runs from the pane's start edge to the scrollbar. On a page that fits,
  with no scrollbar, it runs to the pane's end edge too (`openGutter`).

  The cover is the kit's Cover: pointing at it shows Change and Reposition (its focal point and
  zoom), with `oncoverheight` its height choices and drag edge, and a page with no cover offers
  Add cover over the title when `coverEditable`. The host keeps the cover, its framing and height.

  The icon is a value (@parasolui/ui/icon-value: a set's icon in its colour, an emoji, a picture; or a
  string such as "lucide:house"), drawn by the kit's Icon as the sidebar, breadcrumbs and data views
  draw it. With `onicon`, a page with none offers Add icon over the title (as Notion's),
  and a click on the icon opens the IconPicker (`iconSources`, else the app's) to change or remove it.
  An app's menus open the same pickers and Reposition with `sendPageCommand` (page-command.ts),
  finding the page by `page`.

  Add icon and Add cover show while the pointer is over the page's top, as Notion's do: from the
  bar's bottom to the title's (to their own with `titleHidden`), across the pane's whole width, and
  not over the bar or the text. They stay while their picker is open or one of them has focus, and
  always show on touch.

  A host body that doesn't flow (`after`: a data view under a row's properties) is the column's
  last part, at the text's width and a pane tall, so scrolled to it it fills the pane and scrolls
  inside itself; in Paper mode it's on the sheet with the title. `afterWide` (the page's Full
  width views) lets its data view out to the pane's width, less the pane's side room, while the
  title, properties and tabs keep the text's width (PageTabsBody's rule); Paper mode keeps it on
  the sheet.
  `empty` stands in for the page when there's none to show (the bar stays).
  Paper mode is off while `empty` shows, desk and all, so an app switching pages should keep the
  old page until the next one has loaded rather than pass `empty` in between, or the desk blinks.

  Once drawn, the page takes focus when nothing else has it (focus fell to the document), so
  Escape and the page's keys work at once. A page embedded in a larger page (a demo in a frame on
  a page that scrolls) passes `focusOnMount={false}`: focus stays where it is until the reader
  clicks or tabs into the page.

  The page's table of contents (the kit's PageTableOfContents) sits on the scroll area's left or
  right edge, as the app's setting says (tocSetting, changed from the ⋯ menu's TableOfContentsMenu),
  listing the h1–h3 under the title; a page with fewer than two shows none. `toc={false}` leaves it out.
  A page marks where its text starts with `data-toc-content` on the text's box (ItemPage's editor):
  the rail then stays away while the title and properties fill the pane, and fades in once the text
  fills its height on screen. A page with no such box shows it throughout.

  Writing modes (@parasolui/ui/writing). `paper` sets the page's column on a sheet of
  paper over a desk (the app's colour or picture, writingSetting.paper): the sheet keeps light
  paper's colors in a dark theme. Its menus (the format bar, / menu, emoji menu, link preview,
  block and right-click menus, popovers opened from the sheet) take the paper as their surface;
  `paperMenus: 'app'` keeps them in the app's theme. `focus` (Focus mode) hides the
  table of contents, and the bar slides up out of sight without moving the text (focus-bars.ts); a
  fade at the top of the text takes its place. The bar comes back while the pointer is near the top, and stays while it's
  pointed at, holds focus or has a menu open. On touch it comes back on scrolling up or a tap at
  the top, and goes on scrolling down, as a phone browser's bars do. `barHidden` hides the bar the same way outside Focus
  mode (the app's Hide Toolbar, writingSetting.view.toolbar), and the table of contents rail with
  it: both come back together at the top edge, and pointing at either keeps both; after Focus it
  stays as it was.
  `subbar` is a second bar under it (a shown section's HeadingPathBar): the two are one stack that
  slides away and comes back together, and pointing at either brings both.

  `titleBadge` puts a small tag before the title (a shown section's "H2": the title is then its heading's).

  The page's text follows the app's writing settings (writingSetting.text), or `text` (a page's own
  Font Size, Font Style and Text Width over them: pageText.text(id)): the text width (in
  Paper mode the sheet is the text plus 60 px a side), and the editor's size, font, line spacing
  and weight. Left at their defaults the page is as it always was. writingSetting.view.indentGuides
  draws the editor's indent guides.

  Print / Save as PDF: the scroll area is the page `printPage()` (@parasolui/ui/print) prints when it's
  given none (`data-print-page`), so the bar, the table of contents and everything around the page
  stay off paper. Add icon and Add cover never print.

  The title and the PageEditor under it share the keyboard (Notion's): Enter, Down and Tab go from
  the title into the page, Up and Backspace come back, Escape leaves the title, and a paste of
  several lines comes in as one. It's @parasolui/editor's TitleFlow, handed down here, so every page gets
  it; a host's `ontitlekeydown` runs first and keeps a key by calling preventDefault. The title is
  PageTitleField, which a page of an app's own can use on its own.
-->
<script lang="ts">
	import type { Snippet } from 'svelte'
	import type { MetadataLevel } from '@parasolui/uploads'
	import { ParasolIcon } from '@parasolui/ui/icon'
	import { Button } from '@parasolui/ui/button'
	import { Cover, type CoverHeight } from '@parasolui/ui/cover'
	import { EditableIcon } from '@parasolui/ui/icon-picker'
	import { iconOf, type IconLike, type IconSource, type IconValue } from '@parasolui/ui/icon-value'
	import type { Picture } from '@parasolui/ui/picture'
	// Its own module, not the editor's barrel: a page's shell doesn't load the editor (ItemPage loads it when a page opens).
	import { TitleFlow, setTitleFlow } from '@parasolui/editor/title-flow'
	import PageTitleField from './PageTitleField.svelte'
	import { PageTableOfContents, tocSetting } from '@parasolui/ui/table-of-contents'
	import { PaperDesk, PaperReposition, paperBackground, type PaperFocus } from '@parasolui/ui/paper'
	import { writingSetting, columnVars, editorTextVars, styleText, type TextOptions } from '@parasolui/ui/writing'
	import { quietShellTooltips } from '@parasolui/ui/desktop'
	import { gutterVariable } from '@parasolui/ui/scroll-area'
	import { openGutter } from './open-gutter'
	import { FocusBars } from './focus-bars'
	import { PAGE_COMMAND, type PageCommandDetail } from './page-command'

	let {
		full = false,
		bar,
		subbar,
		cover = null,
		coverPrevious,
		oncovershown,
		coverEditable = false,
		oncover,
		oncoverupload,
		coverMetadata,
		coverHeight,
		oncoverheight,
		coverHeightLabel = 'Cover height',
		icon = null,
		onicon,
		iconSources,
		oniconupload,
		title = $bindable(''),
		titleEl = $bindable(),
		titleReadonly = false,
		titleBadge,
		ontitleinput,
		ontitleblur,
		ontitlekeydown,
		onkeydown,
		onblank,
		children,
		after,
		afterWide = false,
		empty,
		toc = true,
		paper = false,
		desk: ownDesk,
		deskRepositioning = $bindable(false),
		paperMenus = 'paper',
		focus = false,
		focusLead,
		barHidden = false,
		titleHidden = false,
		margins = true,
		text,
		label = 'Page',
		focusOnMount = true,
		page,
		'data-testid': testid = 'item-page',
	}: {
		/** A whole page (in place of the view, or an app's own page): a taller cover and title, more room above. */
		full?: boolean
		/** The top bar's contents (close, breadcrumbs, the page's ⋯ menu). */
		bar: Snippet
		/** A second bar under the top bar (a shown section's path): it slides with the bar, as one. */
		subbar?: Snippet
		/** The cover's picture; none shows no cover (and Add cover, when `coverEditable`). */
		cover?: Picture | string | null
		/** Shown until `cover` is decoded: the cover of the page stepped from. */
		coverPrevious?: Picture | string | null
		/** The cover on screen, as it changes. */
		oncovershown?: (picture: Picture | null) => void
		/** The cover can be changed here: Change, Reposition, Remove, and Add cover when there's none. */
		coverEditable?: boolean
		/** A new cover, a new framing, or null when removed. */
		oncover?: (picture: Picture | null) => void
		/** A file from Change → Upload. */
		oncoverupload?: (file: File) => void
		/** What a cover photo says about itself that goes when it's uploaded: where it was taken ('location'), everything but what drawing it needs ('all'), or nothing ('keep'). Default: 'location'. */
		coverMetadata?: MetadataLevel
		/** The cover's height; nothing is Medium. */
		coverHeight?: CoverHeight
		/** Offers the height choices and the drag edge; gets the new height. */
		oncoverheight?: (height: CoverHeight) => void
		/** The heading over the height choices in the cover's ⋯ menu. */
		coverHeightLabel?: string
		/** The page's icon, above the title (over the cover's bottom edge when there's a cover): a value or a string. */
		icon?: IconLike
		/** The icon can be changed here: Add icon, and a click on it opens the IconPicker. Gets the pick, or null for Remove. */
		onicon?: (icon: IconValue | null) => void
		/** Where the picker's icons come from (an app's own, such as a set of artwork thumbnails); the app's when left out. */
		iconSources?: IconSource[]
		/** A file from the picker's Upload: the host stores it and calls `onicon`. */
		oniconupload?: (file: File) => void
		/** The page's title, typed in place. Bindable. */
		title?: string
		/** The title's text area. Bindable, to focus it or read its caret. */
		titleEl?: HTMLTextAreaElement
		/** The title can't be typed into. */
		titleReadonly?: boolean
		/** A small tag before the title, such as "H2" when the title is a shown section's heading. */
		titleBadge?: string
		/** Called on each edit to the title. */
		ontitleinput?: (e: Event & { currentTarget: HTMLTextAreaElement }) => void
		/** Called when the title loses focus. */
		ontitleblur?: () => void
		/** Keys pressed in the title, before its own (Enter, Down and Tab into the page): preventDefault keeps a key. */
		ontitlekeydown?: (e: KeyboardEvent) => void
		/** Keys on the page as a whole (Esc to close, say). */
		onkeydown?: (e: KeyboardEvent) => void
		/** A click on the page's own blank room (its margins, and under its end), not on anything in it. */
		onblank?: (e: MouseEvent) => void
		/** What goes under the title, in the page's column. */
		children?: Snippet
		/** A body that doesn't flow: the column's last part, a pane tall, scrolling inside itself. */
		after?: Snippet
		/**
		 * The page's Full width views: `after`'s data view (PageTabsBody's tab view) spans the pane's
		 * width, at the pane's side room, its tabs staying at the text's width; not on paper.
		 */
		afterWide?: boolean
		/** In place of the page when there's none to show; the bar stays. */
		empty?: Snippet
		/** Show the page's table of contents (where the app's setting puts it). */
		toc?: boolean
		/** Paper mode: the column on a sheet of paper over a desk (writingSetting.paper). */
		paper?: boolean
		/** Paper mode's desk for this page (its own Paper Background, pageDesk.desk(id)). Default the app's, writingSetting.paper. */
		desk?: { color: string; image: string | null }
		/** Paper mode: the desk picture's Reposition is open over the desk (paperFocus keeps what's saved). */
		deskRepositioning?: boolean
		/** In Paper mode, menus opened from the sheet's text: the paper's look (default) or the app's theme. */
		paperMenus?: 'app' | 'paper'
		/** Focus mode: the bar and the table of contents step away; the bar returns near the top. */
		focus?: boolean
		/**
		 * A bar just above the page, outside it (the pane's tab bar), that Focus mode slides away
		 * with the page's own bar, the two as one block. Given the page; read as Focus turns on.
		 */
		focusLead?: (page: HTMLElement) => HTMLElement | null | undefined
		/** The bar is hidden outside Focus mode too (Hide Toolbar): it slides away and comes back near the top, as in Focus mode. */
		barHidden?: boolean
		/** No title over the text (an editor of a file's whole text, as VS Code's): the page's `label` still names it. */
		titleHidden?: boolean
		/** The room round the column. False: a small inset, the text close to the pane's sides and top, as a code editor's. */
		margins?: boolean
		/** The page's text (width, size, font, spacing, weight): a page's own (pageText.text(id)). Default the app's, writingSetting.text. */
		text?: TextOptions
		/** The page's accessible name. Default: 'Page'. */
		label?: string
		/** Take focus once drawn when nothing else has it (default). False leaves focus where it is: a page embedded in a larger page. */
		focusOnMount?: boolean
		/** What the page is (a row's id): an app's commands find it by this (`sendPageCommand`). */
		page?: string
		/** The page element's data-testid. Default: 'item-page'. */
		'data-testid'?: string
	} = $props()

	// The keys between the title and the page's text (the PageEditor under it finds this).
	const flow = setTitleFlow(new TitleFlow())
	$effect(() => {
		flow.field = titleEl ?? null
	})

	let pickingCover = $state(false)
	let repositioning = $state(false)
	let addCover = $state<HTMLElement | null>(null)
	const covered = $derived(!!cover || coverEditable)
	const hasIcon = $derived(!!iconOf(icon))
	let pickingIcon = $state(false)
	let addIcon = $state<HTMLElement | null>(null)
	const adds = $derived((!!onicon && !hasIcon) || (coverEditable && !cover))
	// The title's end on screen (`topEnd`) is kept until the page scrolls, the title changes size or
	// the pointer crosses onto another element, so a pointer's move reads no layout.
	let addRow = $state<HTMLElement>()
	let atTop = $state(false)
	let pointerY: number | null = null
	let topEnd: number | null = null
	function settleTop() {
		if (pointerY !== null && adds) topEnd ??= (titleHidden ? addRow : titleEl)?.getBoundingClientRect().bottom ?? null
		atTop = pointerY !== null && topEnd !== null && pointerY <= topEnd
	}
	function pagePointer(e: PointerEvent) {
		if (e.type === 'pointerover') topEnd = null
		pointerY = (e.target as Element).closest('.dv-bars, .dv-desk-edit') ? null : e.clientY
		settleTop()
	}
	// A lifted finger leaves too, and the buttons its tap showed stay.
	function pagePointerOut(e: PointerEvent) {
		if (e.pointerType === 'touch') return
		pointerY = null
		settleTop()
	}
	// The page moves under a still pointer.
	function topMoved() {
		topEnd = null
		if (pointerY !== null) settleTop()
	}
	$effect(() => {
		// Watched anew when a cover or an icon comes or goes over the title: the first report settles it.
		void [cover, hasIcon, adds]
		if (!titleEl || typeof ResizeObserver !== 'function') return
		const sizes = new ResizeObserver(topMoved)
		sizes.observe(titleEl)
		return () => sizes.disconnect()
	})

	// Switching between beside the view and a whole page draws the page anew, and focus falls to the
	// document: it comes to the page, so Escape and the keys still work.
	let article = $state<HTMLElement>()
	let scroll = $state<HTMLElement>()
	let column = $state<HTMLElement>()
	const tocSide = $derived(toc && !empty && !focus ? tocSetting.placement : 'off')
	const paperOn = $derived(paper && !empty)
	const desk = $derived(ownDesk ? { ...writingSetting.paper, ...ownDesk } : writingSetting.paper)
	const deskImage = $derived(desk.image ? (paperBackground(desk.image) ?? null) : null)
	const deskEditing = $derived(deskRepositioning && paperOn && !!deskImage)
	let deskDraft = $state<PaperFocus>()
	$effect(() => {
		if (!deskEditing) deskDraft = undefined
	})
	// The text width (and Paper's sheet round it) and the editor's text, from the app's settings.
	const textNow = $derived(text ?? writingSetting.text)
	const textStyle = $derived(styleText({ ...columnVars(textNow.width, paperOn), ...editorTextVars(textNow) }) || undefined)
	// Focus mode: the bar slides away and back, the text kept where it is (focus-bars.ts).
	let barEl = $state<HTMLElement>()
	let bars = $state<FocusBars | null>(null)
	$effect(() => {
		if (!article || !barEl || !scroll) return
		const page = article
		// Outside Focus mode the table of contents rail hides with the bar (Hide Toolbar) and comes back with it.
		const made = new FocusBars({ page, bar: barEl, scroll, with: () => [page.querySelector<HTMLElement>(':scope > .dv-toc-layer')], lead: () => (focus ? focusLead?.(page) : null) })
		bars = made
		return () => {
			made.destroy()
			bars = null
		}
	})
	// The bar moves under a still pointer: no stray tooltips flash while Focus turns on or off (520 ms).
	let wasFocus = false
	$effect(() => {
		if (focus !== wasFocus) quietShellTooltips()
		wasFocus = focus
		bars?.set(focus || barHidden)
	})
	// An app's commands (page-command.ts): the same as pressing Add icon or the icon, Add cover or
	// Change, or Reposition, where the page offers it; or the caret at the end of the title, where it can be typed.
	$effect(() => {
		const el = article
		if (!el) return
		const on = (e: Event) => {
			const d = (e as CustomEvent<PageCommandDetail>).detail
			if (d.command === 'icon' && onicon) pickingIcon = d.taken = true
			else if (d.command === 'cover' && coverEditable) pickingCover = d.taken = true
			else if (d.command === 'reposition' && coverEditable && cover) repositioning = d.taken = true
			else if (d.command === 'title' && titleEl && !titleReadonly) {
				titleEl.focus({ preventScroll: true })
				titleEl.setSelectionRange(titleEl.value.length, titleEl.value.length)
				d.taken = true
			}
		}
		el.addEventListener(PAGE_COMMAND, on)
		return () => el.removeEventListener(PAGE_COMMAND, on)
	})
	$effect(() => {
		const el = article
		if (!el || !focusOnMount) return
		// After the first frame is drawn: focusing lays the page out, and a long one laid out
		// before its first frame holds that frame back.
		let timer: ReturnType<typeof setTimeout> | undefined
		const frame = requestAnimationFrame(() => {
			timer = setTimeout(() => {
				const at = document.activeElement
				if (el.isConnected && (!at || at === document.body || !at.isConnected)) el.focus({ preventScroll: true })
			})
		})
		return () => {
			cancelAnimationFrame(frame)
			clearTimeout(timer)
		}
	})
</script>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<article bind:this={article} tabindex="-1" class="dv-page" class:full class:bare={!margins} class:hosted={!!after} class:focus class:paper={paperOn} class:pm-indent-guides={writingSetting.view.indentGuides} aria-label={label} {onkeydown} data-page={page} data-testid={testid} onpointerover={pagePointer} onpointermove={pagePointer} onpointerleave={pagePointerOut}>
	<!-- The bars over the page: Focus mode and Hide Toolbar slide them away together. -->
	<div class="dv-bars" bind:this={barEl}>
		<header class="dv-bar" data-testid="page-bar">{@render bar()}</header>
		{@render subbar?.()}
	</div>
	<!-- Focus mode: the text fades out under where the bar was, taking no room (not on Paper, where the desk frames it). -->
	<div class="dv-focus-fade" aria-hidden="true"></div>

	{#if paperOn}
		<!-- Behind the page's scroll: the desk's colour, or its picture (moving gently when Motion is on). -->
		<div class="dv-desk"><PaperDesk color={desk.color} image={deskImage} motion={desk.motion} motionSettings={desk.effects} focus={deskEditing ? deskDraft : undefined} /></div>
		{#if deskEditing && deskImage}
			<div class="dv-desk dv-desk-edit"><PaperReposition image={deskImage} bind:focus={deskDraft} ondone={() => (deskRepositioning = false)} data-testid="desk-reposition" /></div>
		{/if}
	{/if}
	<!-- The text's variables go on the scroll, not the page: Focus mode's bar sets the page's own inline style.
	     data-pm-page: Hemingway mode's room above the text goes above the cover and title, not under the title. -->
	<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions (the text takes the keys itself; this is a click beside it) -->
	<div class="dv-scroll" onclick={(e) => (e.target as HTMLElement).matches('.dv-scroll, .dv-inner') && onblank?.(e)} onscroll={topMoved} data-pm-page data-box-select-area data-print-page bind:this={scroll} {@attach gutterVariable('--parasol-end-gutter', article)} {@attach openGutter} data-parasol-paper={paperOn ? '' : undefined} data-empty={empty ? '' : undefined} style={textStyle}>
		{#if empty}
			{@render empty()}
		{:else}
			<!-- The cover spans the scroll area edge to edge (stopping at its scrollbar) at a fixed height,
			     cropped to fit. A double-click opens it large (rule 96). -->
			{#if covered}
				<Cover class="dv-hero" picture={cover} previous={coverPrevious} onshown={oncovershown} editable={coverEditable} bind:picking={pickingCover} bind:repositioning pickerAnchor={addCover} onchange={oncover} onupload={oncoverupload} metadata={coverMetadata} label="Cover" height={coverHeight} onheight={oncoverheight} heightLabel={coverHeightLabel} data-testid="page-hero" />
			{/if}
			<div class="dv-inner" class:iconed={hasIcon && !!cover} bind:this={column} data-parasol-paper-sheet={paperOn ? '' : undefined} data-parasol-paper-tone={paperOn ? desk.tone : undefined} data-parasol-paper-menus={paperOn ? paperMenus : undefined}>
				{#if adds}
					<!-- Notion's Add icon and Add cover: over the title, shown while the page's top is pointed at (always on touch). -->
					<div class="dv-page-add" class:shown={atTop || pickingIcon || pickingCover} bind:this={addRow} data-print="hide">
						{#if onicon && !hasIcon}<span bind:this={addIcon}><Button variant="ghost" size="sm" onclick={() => (pickingIcon = true)} data-testid="page-add-icon"><ParasolIcon name="lucide:smile-plus" />Add icon</Button></span>{/if}
						{#if coverEditable && !cover}<span bind:this={addCover}><Button variant="ghost" size="sm" onclick={() => (pickingCover = true)} data-testid="page-add-cover"><ParasolIcon name="lucide:image" />Add cover</Button></span>{/if}
					</div>
				{/if}
				{#if hasIcon || onicon}
					<!-- The icon's picker opens from it, or from Add icon while there's none. -->
					<div class="dv-icon" class:none={!hasIcon}>
						<EditableIcon value={icon} onchange={onicon} sources={iconSources} onupload={oniconupload} bind:open={pickingIcon} anchor={hasIcon ? null : addIcon} size="var(--dv-icon-size)" label="Page icon" data-testid="page-icon" />
					</div>
				{/if}
				<!-- The title is the page's heading, typed in place: its caret shows focus, as in the editor below it (data-focus-park). -->
				{#if titleHidden}{:else if titleBadge}<div class="dv-title-row"><span class="dv-title-badge" data-testid="page-title-badge">{titleBadge}</span>{@render titleField()}</div>{:else}{@render titleField()}{/if}
				{#snippet titleField()}
				<PageTitleField
					bind:el={titleEl}
					bind:value={title}
					{flow}
					size={full ? 'page' : 'h1'}
					class="dv-title-field font-semibold"
					readonly={titleReadonly}
					oninput={ontitleinput}
					onblur={ontitleblur}
					onkeydown={ontitlekeydown}
					data-testid="page-title"
				/>
				{/snippet}
				{@render children?.()}
				<!-- A body that doesn't flow is the column's last part, so it has the text's width and, in
				     Paper mode, sits on the sheet with the title and the tabs. -->
				{#if after}<div class="dv-host-body" class:wide={afterWide && !paperOn} data-testid="page-host-body">{@render after()}</div>{/if}
			</div>
		{/if}
	</div>
	{#if tocSide !== 'off'}
		<!-- Over the scroll area (under the bar), so the rail stays put as the page scrolls. -->
		<div class="dv-toc-layer"><PageTableOfContents root={column} scroller={scroll} side={tocSide} content="[data-toc-content]" /></div>
	{/if}
</article>

<style>
	/* focus-ok: the page takes focus only from code (tabindex -1) to keep the keys working; its controls show their own. */
	.dv-page:focus {
		outline: none;
	}
	/* The page's one column, as variables, so a host that draws more of the page around it (tabs
	   under the properties, a tab's own body) uses the same edges: nothing moves when it switches
	   what's shown (rule 93). */
	.dv-page {
		/* The text's room at the sides grows with the pane, as Notion's side peek and page: 24px in a
		   narrow pane, about 64px in a usual one (a tenth of its width), 96px at most. cqi is the
		   scroll area's width, where the variable is used. */
		--dv-column-pad: clamp(var(--parasol-space-6), 10cqi, calc(var(--parasol-space-12) * 2));
		/* The text is 528px at most, and the column is that plus its sides (720px in a wide pane), as a
		   set text width is (columnVars). A fixed 720px column let the text out to 576px in a pane of
		   about 720px, wider than in a whole page, so it grew and shrank again as a pane beside it
		   opened. */
		--dv-column-max: calc(var(--parasol-space-12) * 11 + 2 * var(--dv-column-pad));
		/* The bars' height over the scroll: the top bar's, and a second bar's as much again. */
		--dv-bars-h: calc(var(--parasol-control-h-md) + var(--parasol-inset));
		position: relative;
		display: flex;
		flex-direction: column;
		height: 100%;
		min-width: 0;
		min-height: 0;
		/* The kit's body type, so the properties and the page's text match whatever the host's own size is. */
		background: var(--parasol-pane-fill, var(--background));
		font-size: var(--parasol-type-body);
		line-height: var(--parasol-leading-body);
	}
	/* The table of contents' box: the scroll area's, under the bar. Only the rail takes the pointer. */
	.dv-toc-layer {
		position: absolute;
		inset: var(--dv-bars-h) 0 0 0;
		pointer-events: none;
		/* Hide Toolbar: the rail fades with the bar and comes back with it (focus-bars.ts). */
		transition: opacity var(--dv-focus-slide, 0ms) ease;
	}
	.dv-toc-layer :global(.parasol-toc) {
		pointer-events: auto;
	}
	.dv-page:global([data-focus-hidden]) > .dv-toc-layer {
		opacity: 0;
		visibility: hidden;
		transition:
			opacity var(--dv-focus-slide, 0ms) ease,
			visibility 0s linear var(--dv-focus-slide, 0ms);
	}
	.dv-page:global([data-focus-hidden]) > .dv-toc-layer :global(.parasol-toc) {
		pointer-events: none;
	}
	/* Focus mode (focus-bars.ts sets the attributes and the variables): the bar lies over the top of
	   the page, out of the flow; the scroll took its room and is padded by as much, so no line moved.
	   Hidden, it slides up out of the page (clipped there); its slide time is worked out from its
	   height, 0 under reduced motion. It keeps a solid background as it slides over a paper desk. */
	.dv-page:global([data-focus-lifted]) {
		overflow: clip;
	}
	.dv-page:global([data-focus-lifted]) > .dv-bars {
		position: absolute;
		/* Under a lead bar lifted with it (the pane's tab bar), which lies over the page's top. */
		inset: var(--dv-focus-lead, 0px) 0 auto 0;
		z-index: 6;
		background: var(--parasol-pane-fill, var(--background));
		transition: transform var(--dv-focus-slide, 0ms) ease;
	}
	.dv-page:global([data-focus-hidden]) > .dv-bars {
		transform: translateY(calc(-1 * var(--dv-focus-room, 100%)));
	}
	.dv-page:global([data-focus-lifted]) > .dv-scroll {
		padding-top: var(--dv-focus-room, 0px);
	}
	/* The fade over the top of the text, under the bar: text scrolling up dissolves instead of being
	   cut by the edge. It stops at the scrollbar. */
	.dv-focus-fade {
		display: none;
	}
	.dv-page.focus:global([data-focus-lifted]):not(.paper) > .dv-focus-fade {
		display: block;
		position: absolute;
		inset: 0 var(--dv-focus-scrollbar, 0px) auto 0;
		height: var(--parasol-space-12);
		z-index: 5;
		pointer-events: none;
		background: linear-gradient(to bottom, var(--parasol-pane-fill, var(--background)), transparent);
	}
	/* Paper mode: the desk fills the page under the bar; the scroll sits on it, transparent. */
	.dv-desk {
		position: absolute;
		inset: var(--dv-bars-h) 0 0 0;
		overflow: hidden;
	}
	/* Reposition: over the page's scroll, so the desk takes the pointer. */
	.dv-desk-edit {
		z-index: 6;
		overflow: visible;
	}
	.dv-page:global([data-focus-lifted]) .dv-desk {
		inset-block-start: 0;
	}
	.paper .dv-scroll {
		position: relative;
		background: transparent;
	}
	/* The sheet: the page's column at the paper's width, with room round it on the desk. The room at
	   the sides and the sheet's side margins grow with the pane (cqi is the scroll area's width): in
	   a side peek or on a phone the desk is a thin edge and the text keeps the width; in a wide
	   window, 40px of desk and 60px of paper round the text. The room above the title
	   is fixed (40px of desk, 48px of paper): it doesn't move as the pane is made wider or narrower. */
	.paper {
		--dv-desk-gap: clamp(var(--parasol-space-2), 4cqi, 40px);
		--dv-desk-top: var(--parasol-space-10);
		--dv-paper-pad: clamp(var(--parasol-space-5), 6cqi, 60px);
		--dv-paper-top: var(--parasol-space-12);
	}
	.paper .dv-inner {
		width: calc(100% - 2 * var(--dv-desk-gap));
		max-width: var(--parasol-paper-width, 850px);
		flex: 0 0 auto;
		min-height: calc(100cqh - var(--dv-desk-top) - var(--dv-desk-gap));
		margin: var(--dv-desk-top) auto var(--dv-desk-gap);
		padding: var(--dv-paper-top) var(--dv-paper-pad) clamp(var(--parasol-space-12), 10cqi, 96px);
	}
	/* A cover sits on the sheet's top edge, as wide as the sheet. */
	.paper .dv-scroll > :global(.dv-hero) {
		width: min(var(--parasol-paper-width, 850px), calc(100% - 2 * var(--dv-desk-gap)));
		margin: var(--dv-desk-top) auto calc(-1 * var(--dv-desk-top));
	}
	.dv-page:has(> .dv-bars > :global(:nth-child(2))) {
		--dv-bars-h: calc(2 * (var(--parasol-control-h-md) + var(--parasol-inset)));
	}
	.dv-bars {
		flex-shrink: 0;
	}
	.dv-bar {
		display: flex;
		align-items: center;
		gap: var(--parasol-space-0-5);
		/* A pane's top bar: the same height as the list's toolbar beside it (design rule 90). */
		height: calc(var(--parasol-control-h-md) + var(--parasol-inset));
		flex-shrink: 0;
		padding: 0 var(--parasol-space-2);
		border-bottom: 1px solid var(--border-subtle);
	}
	/* Under a finger, the bar's buttons (Back or Close, previous and next, More) are 44px targets, as
	   a phone's navigation bar is, and the bar grows to hold them. */
	@media (pointer: coarse) {
		.dv-bar {
			height: max(calc(var(--parasol-control-h-md) + var(--parasol-inset)), var(--parasol-touch-target));
			gap: 0;
		}
		/* A Button that opens a menu or popover takes the trigger's data-slot in place of its own. */
		.dv-bar :global(:is([data-slot='button'], [data-slot='dropdown-menu-trigger'], [data-slot='popover-trigger'])) {
			min-width: var(--parasol-touch-target);
			min-height: var(--parasol-touch-target);
		}
	}
	/* The page's one scroll. Its height is the unit a host's body is sized in (100cqh: a pane tall). */
	/* A page's column places what's in it (its tabs, a relation's view) on the column's own edge,
	   not the window's bar gutter. */
	.dv-scroll {
		--parasol-bar-gutter: initial;
		flex: 1;
		min-height: 0;
		display: flex;
		flex-direction: column;
		overflow: auto;
		overscroll-behavior: none;
		/* The scrollbar's room is kept while the bar is away (flourish 136): switching to a page that
		   scrolls, or one whose text arrives a moment later, doesn't move the page sideways. The same
		   room as padding on the start side (gutterVariable), so the column and Paper mode's sheet sit
		   centered in the pane; a gutter on both sides would do that too, but nothing draws in a
		   gutter, and the cover would stop a scrollbar short of the pane's start edge. */
		scrollbar-gutter: stable;
		padding-inline-start: var(--parasol-end-gutter, 0px);
		container-type: size;
		/* What's under the properties is swapped whole (a host's tabs): the browser's scroll anchoring
		   would chase a node that's gone and move the page, and the tabs with it (rule 93). */
		overflow-anchor: none;
	}
	/* Nothing to scroll: the same room as padding, so the cover can reach the pane's end edge. */
	.dv-scroll:global([data-gutter-open]) {
		scrollbar-gutter: auto;
		padding-inline-end: var(--parasol-end-gutter, 0px);
	}
	/* `empty` in the page's place (a file's own viewer, a message) fills the pane edge to edge:
	   it scrolls itself if it needs to, so no scrollbar room on either side. */
	.dv-scroll[data-empty] {
		scrollbar-gutter: auto;
		padding-inline: 0;
	}
	/* One column for the title, the properties and the page's text: they share its left edge (the
	   editor adds no inset of its own), and beside the view or as a whole page alike it stops at the
	   kit's default page width, centred, as a parent page's column does. */
	.dv-inner {
		width: 100%;
		max-width: var(--dv-column-max);
		/* At least the rest of the scroll area under the cover: a click below the text lands in the page. */
		flex: 1 0 auto;
		margin: 0 auto;
		display: flex;
		flex-direction: column;
		gap: var(--parasol-space-5);
		/* Room at the sides for the editor's block grip (20px out from the text), so it isn't clipped. */
		padding: var(--parasol-space-8) var(--dv-column-pad) calc(2 * var(--parasol-space-8));
	}
	.full .dv-inner {
		padding-top: var(--parasol-space-10);
	}
	/* A phone has no width to spare: the least room there is, whatever its width. PageWait has the same. */
	@media (max-width: 719.98px) {
		.dv-page {
			--dv-column-pad: var(--parasol-space-6);
		}
	}
	/* Without margins: a small inset round the text, top and sides. */
	.dv-page.bare {
		--dv-column-pad: var(--parasol-space-3);
	}
	.bare .dv-inner {
		padding-top: var(--parasol-space-3);
		padding-bottom: var(--parasol-space-8);
	}
	/* A cover is a band across the page, as Notion's: the same height at any width (a wider pane
	   crops more, never grows it), taller as a whole page than beside the view. */
	/* It takes back the scroll's start padding, so it runs from the pane's start edge to the scrollbar. */
	.dv-scroll > :global(.dv-hero) {
		flex: none;
		width: calc(100% + var(--parasol-end-gutter, 0px));
		margin-inline-start: calc(-1 * var(--parasol-end-gutter, 0px));
		--parasol-cover-height: calc(var(--parasol-space-12) * 4);
	}
	.dv-scroll:global([data-gutter-open]) > :global(.dv-hero) {
		width: calc(100% + 2 * var(--parasol-end-gutter, 0px));
	}
	.full .dv-scroll > :global(.dv-hero) {
		--parasol-cover-height: calc(var(--parasol-space-12) * 6);
	}
	/* Add icon and Add cover sit over the title, out of the way until the page's top is pointed at or one has focus. */
	/* Pulled out by a small button's inset (its 10px padding and 1px border), so Add icon's glyph
	   starts at the title's left edge, as the tabs' icons do: the fills hang out, the content lines up. */
	.dv-page-add {
		display: flex;
		gap: var(--parasol-space-0-5);
		margin: calc(-1 * var(--parasol-space-6)) 0 calc(-1 * var(--parasol-space-2)) calc(-1 * (var(--parasol-space-2-5) + 1px));
		opacity: 0;
		transition: opacity var(--parasol-duration-fast, 0.12s) ease-out;
	}
	.dv-page-add.shown,
	.dv-page-add:focus-within {
		opacity: 1;
	}
	@media (hover: none) {
		.dv-page-add {
			opacity: 1;
		}
	}
	/* The page's icon (Notion's): 78px, its picture, emoji or glyph sitting on the title. */
	.dv-icon {
		--dv-icon-size: calc(var(--parasol-space-12) * 1.625);
		position: relative;
		/* Over the cover's drag edge (its z-index 2), so a press on the icon opens its picker. */
		z-index: 3;
		display: flex;
		align-items: flex-end;
		margin-bottom: calc(-1 * var(--parasol-space-1));
		color: var(--muted-foreground);
		/* The row is the column's width but only the icon takes a press: the rest of the cover's
		   edge, beside it, still drags. */
		pointer-events: none;
	}
	.dv-icon > :global(*) {
		pointer-events: auto;
	}
	/* No icon yet: only the picker's anchor (Add icon) is in the page; this takes no room. */
	.dv-icon.none {
		display: contents;
	}
	/* Under a cover, the icon overlaps its bottom edge, as Notion's. */
	.dv-inner.iconed {
		padding-top: 0;
	}
	.dv-inner.iconed .dv-icon {
		margin-top: calc(-1 * var(--parasol-space-10));
	}
	/* The title's own look is PageTitleField's; `.dv-title-field` is its class here (focus-bars.ts finds it). */
	/* A shown section's level before its heading as the title (an H-badge: 28 by 24, bold). */
	.dv-title-row {
		display: flex;
		align-items: flex-start;
		gap: var(--parasol-space-2);
		/* The title's line height, so the badge can center on its first line. */
		--dv-title-line: calc(var(--parasol-type-page-h1) * var(--parasol-leading-page-heading));
	}
	.full .dv-title-row {
		--dv-title-line: calc(var(--parasol-type-page-title) * var(--parasol-leading-page-heading));
	}
	.dv-title-badge {
		flex: none;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		min-width: var(--parasol-space-7);
		height: var(--parasol-space-6);
		padding: 0 var(--parasol-space-1);
		border: 1px solid var(--border);
		border-radius: var(--radius-sm);
		font-size: var(--parasol-type-caption);
		font-weight: 700;
		color: var(--muted-foreground);
		/* Centered on the title's first line. */
		margin-top: calc((var(--dv-title-line) - var(--parasol-space-6)) / 2);
	}
	/* With a host's body that doesn't flow (a relation tab's data view), the body is the column's
	   last part, at the text's width, a pane tall: scrolled to the end it fills the pane, and
	   scrolls inside itself (a data view's header stays put). The column's gap is the room above it,
	   and nothing comes under it. */
	.hosted .dv-inner {
		min-height: 0;
		padding-bottom: 0;
	}
	.dv-host-body {
		display: flex;
		flex-direction: column;
		flex: none;
		min-width: 0;
		height: 100cqh;
	}
	/* On paper the sheet goes on round the view and ends a paper's margin under it; the view is
	   that much and the desk's edge shorter, so scrolled to the end its top is still the pane's. */
	.paper.hosted .dv-inner {
		padding-bottom: var(--dv-paper-pad);
	}
	.paper .dv-host-body {
		height: calc(100cqh - var(--dv-paper-pad) - var(--dv-desk-gap));
	}
</style>
