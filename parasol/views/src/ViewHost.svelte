<!--
  One view of one source, whole: the toolbar, the layout the view picks (each layout is a
  component over the same view model), the status line, the right-click menu, the formula dialog,
  and an opened row's page, beside the view in a dock pane or in place of it.
  This is the one component an app places; layouts register in ./layouts.ts.

  An app with its own page for a row (a read-only catalog's entry, a mail message) passes `page`:
  it is drawn in the pane and in place of the view instead of the views' own row page. `opened`
  binds the open row's id, so the app's selection can follow it and set it.

    <ViewHost {source} {view} bind:opened={selected}>
      {#snippet page(p)}<EntryDetail id={p.id} onclose={p.close} onnext={p.next} onprev={p.prev} onback={p.stacked ? p.close : undefined} />{/snippet}
    </ViewHost>

  On a phone the page is stacked in place of the view (`p.stacked`): give its DetailPanel
  `onback={p.stacked ? p.close : undefined}` so it shows Back at the bar's start, as the views' own
  page does. Beside the view (`p.as === 'side'`) it has no Back, only its close.

  A row whose page is a document (a journal entry, a note) needs no `page` snippet: the views' own
  row page already is one, the row's title, its properties, then the page editor ("Write, or type /
  for blocks"), saved as the row's body. Give a Journal entry the same page an artwork gets; the only
  difference is the data. Don't build your own header bar for it. The body is not a text field (a
  text field shows the document's JSON in the table): `source.body(id)` reads it,
  `source.setBody(id, doc)` writes it, one undo step, and persistSource saves bodies with the rows.
  Only an app's own custom page places the editor itself:

    <PageEditor id={p.id} doc={source.body(p.id)} label="Notes" onchange={(doc, id) => source.setBody(id, doc)} />

  A row's own page is the kit's detail parts, top to bottom, each section only when it has data: a
  DetailPanel (`hero` = Media with `maxHeight` and `lightbox`, the row's picture; title; ‹ › from
  `p.prev` / `p.next`), DetailFields for the label / value pairs (CellValue draws each as the views
  do), then DetailSections: numbers in a range as a MeterList (stats), running text as Prose (about,
  a description), related rows as Tiles that open them
  (evolutions, linked entries). Never only the fields a table already shows.

  - The open row in the address: `address="#/pokedex"` keeps it there both ways (`#/pokedex/25`),
    and what the view shows on the end of it (`#/pokedex/25?sort=-hp&group=type`: sorts, group,
    filter, search; ./core/view-query), so a link or a reload shows the same rows. The view's menu then
    offers Copy link to view.
    with Back and Forward; `history` says push or replace (RowAddress, ./address.svelte.ts), or
    'none' for a host that isn't the one on screen (a background tab, a split's other half). The
    view in it too (rule 104, `#/pokedex/caught/25`), both ways: `address={new ViewAddress('#/pokedex', views).address}`.
  - A row the address names that the source hasn't loaded yet (a reload on `#/posts/<id>` while
    the list pages in) opens when it arrives. With the app's own `page` and `openEarly`, the page
    is drawn for it at once instead, as a full page or a side peek (whichever the view opens pages
    in; a center peek still waits), with no place among the rows (`index` -1, no prev or next) until
    the row arrives and the same page carries on as the open row. The page gets only the id, so it
    loads what it shows itself, and says so when the id names nothing.
  - The side pane: `paneOpen` (bindable) hides and shows it without closing the row, for a "show
    or hide the pane" shortcut; opening a row shows it again. `pageWidth` sets its widths and
    `viewMin` the room the view always keeps: for a mail-style app, where the page is the main event
    and the view a narrow list beside it, let the page go wide (`pageWidth={{ default: 720, max: 4000 }}`)
    and the view narrow (`viewMin={240}`), and give the view a List layout with row options (Layout settings).
  - On a phone (the host narrower than `stackBelow`, the phone breakpoint) the open row is a
    stacked page in place of the view with Back, never a pane beside it. Back is the browser's too:
    opening pushes a history entry (the address's own, when it pushes), and Back closes the row.
  - How a row's page opens is the view's own setting (Layout settings → Open pages in, Notion's):
    Side peek, the pane beside the view (the default); Center peek, the page in a dialog over the
    view (`as: 'center'` for a custom `page`); Full page, in place of the view. The page's expand
    button goes full page and back. A phone stacks a side peek; a center peek stays one at any width.
    `rowIn` other than 'pane' overrides it.
  - In a modal: `rowIn="modal"` opens a row in a dialog over the view (ItemDialog: the gallery
    cover beside the properties, ← → step, Space or Esc closes, a click on the scrim closes it), a
    Quick Look for a gallery or media view, in place of the side pane. A phone still stacks the
    page in place of the view, and "Open as a page" from the dialog shows it in place as before.
    `paneOpen` only steers the side pane. A custom `page` is drawn in the dialog with `as: 'modal'`.
    Space on the gallery's one selected card opens it there, as Quick Look does. `rowData` gives a
    row's untyped data (an API's JSON), which the dialog lists under its properties, each value
    drawn as what it is (tags, links, numbers, Yes/No: parts/details.ts).
  - `triage` (flourish 109, off by default) is for working down a queue, as in Gmail: in a List
    layout J and K step down and up like ↓ ↑ (never from a field), and deleting the selected rows
    selects the row now in their place (and opens it, if theirs was open), so the next is ready.
  - `holdRows` (off by default): a row being edited keeps its place in a sorted, filtered or
    grouped view until the edit is done (the change kept and its editor shut, or its title left),
    in the view and in the open row's page alike; then it moves or leaves as the view says.
  - `viewSettings` (on by default): the toolbar's Settings, Filter and Sort. Off for an app that
    bakes the view's layout, properties, filters and sorts in (view.list, view.fields, …).
  - Its methods (bind:this): `focus()` to put focus in the view, `focusSearch()` for an app's `/`,
    `step(±1)` and `canStep(±1)` for the page's previous and next, `close()`, and `selection()`.
  - The app's actions on what's selected: `selection()` gives the selected rows in the view's order
    (`rows`), the row the keys are on (`cursor`: a table's selected value's row, the one selected
    row, else the open row), and `targets`, the rows an action takes (the selected rows, else the
    rows of a table's selected values, else the cursor's row). It's reactive, so an action's
    `enabled` and `labelNow` follow it:

      { id: 'artwork.favorite', label: 'Mark favorite', keys: ['F'],
        enabled: () => !!host?.selection().targets.length,
        run: () => store.markFavorite(host!.selection().targets) }

    The view's own keys go in the same registry with `actions.register(...host.actions())`, so the
    palette lists ↓ ↑ ⌘↵ ⌫ ⌘/ / Esc beside the app's actions; the view still takes the keys itself.

    An action that writes this source and another (a catch and its Journal entry) wraps the writes
    in `transactAll` so ⌘Z undoes both (sources/together.ts). The same catch made in the view itself
    (Caught ticked in the table or on a card) follows with `followWrites(source, react, { fields,
    also })`, so its Journal entry joins that edit's undo step.
  - Focus after going to a view (design rule 32): when the person goes to a view (a sidebar row, a
    Go to key or command), call `host.focus()` so the keys work in it at once, not in the sidebar.
    It puts focus in the layout quietly (no ring, no selection) and waits for a view that's still
    being drawn, so it can follow the change that switches the view, `await tick()` first when that
    change mounts a new ViewHost (a `{#key}`). Never on first load or a reload: arriving doesn't take
    focus from the page. A key pressed while focus is nowhere (on the page's body, after a link or
    the address switched the view) goes to the view anyway: ↑ ↓ and Home/End move in it, ← → too
    while no row is open. With several views on screen, the first in reading order takes it (the
    left one, or the top one when stacked).
  - Embedded in a larger page (a demo in a page that scrolls): `strayKeys={false}` leaves the keys
    pressed while focus is nowhere to the page, so ↓ scrolls it and `/` and F do nothing; the view
    takes keys once focus is in it. `paneId=""` keeps the side pane's width for this visit only,
    out of localStorage.
  - Keys in every layout, Notion's model: the first ↓ selects the first row; ⌘↵ opens the selected
    row (↵ never opens a page: in a table it edits a value you can type into); Delete or ⌫ deletes
    the selected rows (in a table, on selected values it clears them, an edit); ⌘/ opens the row's
    menu at it, focus in the menu; Esc closes the open page and then lets go of the selection.
    Closing a page keeps your place: ↓ moves on from the row that was open, and focus in the page
    comes back to the view.
  - Keys for previous and next: the views bind none. ↑ ↓ ← → belong to the table's cells and the
    page's text while they have focus, so the app binds its step keys (← →, J K) as actions in its
    own registry that call `step`, enabled by `canStep`, and passes the same keys to a custom
    page's DetailPanel `stepKeys` so the tooltips show them. The page's own buttons step too.
  - Rows written by code (a log, an API's rows): `source.can.addRow = false` leaves out New row,
    Add row, Duplicate and Import (core/model.ts Abilities).
  - Deleting (Delete or ⌫ on selected rows, the row menu, the bulk bar, a page's menu) shows a toast
    naming what went ("Deleted 3 rows", "Deleted The Starry Night") with Undo, which (or ⌘Z) puts it back
    where it was (design rule 97). Pass the app's `toaster` so it joins the app's stack; without
    one the view shows its own at its foot.
  - Nothing in the source: `empty` draws the app's own empty state (the kit's EmptyState, "Nothing
    caught yet") under the toolbar. Where rows can be added it sits above the Add row (design rule
    91), so an app doesn't draw one of its own over the view; a source that can't add rows (a log
    nothing has written to yet) shows it alone. A view emptied by its filter or search says so by
    name ("No results for “zzz”") with Clear search or Clear filters (parts/NoMatches), whether the
    view or the source ran them.
  - An app that isn't a database: `nouns` gives the view the app's words for a row and a property
    (`{ row: ['note', 'notes'], property: ['detail', 'details'] }`), so its menus say "New note
    above", "Hide 2 notes" and "Edit detail"; `viewSettings={false}` takes away the settings that
    are about a database (Layout, Properties, Filter, Sort).
  - A view about one thing (a project's page showing its own tasks): set `view.scope`, rules the app
    owns that every row must match before the reader's filter is asked (core/view.ts ViewConfig.scope).
    The reader never sees them as rules: Clear, the Filter count, Copy filters and the address leave
    them alone. With nothing in scope the view offers Add row (or says "Nothing here yet." when rows
    can't be added), and a new row takes the scope's values in the same undo step. `scopeChip`
    (`{ label, tooltip?, icon? }`) names the scope in the filter bar, in the app's words.
  - Rows still on their way (a first fetch): `loading` draws the layout's own skeleton in place of
    its rows (table rows under the real column names, list rows, gallery cards, board columns;
    design rule 12), never a stack of bars or an empty state. Once it has rows, a reload keeps them.
    A load that runs long shows "Taking longer than usual" at the view's foot until it ends: on its
    own after `slowAfter` ms (5s), or when the app passes `slow`. Not a Notice, which lasts.
    The skeleton keeps the spinner timing: drawn once a load has lasted 300ms, then held at least
    `skeletonHold` ms (500, as a spinner) so it never flashes. The rows take its place, so a list
    can let them in sooner: `skeletonHold={150}` is a short fade rather than a wait.

    <ViewHost {source} {view} loading={!loaded} />

  - A load that failed (a fetch that errored or timed out): `error` says what happened in a line
    ("The network didn't answer"), and the view draws its own error state in place of the layout,
    "Couldn't load these rows" with Retry, which calls `onretry`. With rows already in, a failed
    reload keeps them and says so in a line at the view's foot, with Retry. Never the app's own
    EmptyState for this: one error look in every view.

    <ViewHost {source} {view} loading={!loaded} error={failed} onretry={load} />

  - The phone's sidebar button: `onmenu` draws the kit's MenuButton at the toolbar's start while the
    window is phone-sized (viewport.phone), so a screen that is one view has one bar, never a
    ListHeader stacked over the view's own toolbar. Pass the drawer's opener:

    <ViewHost {source} {view} onmenu={() => (drawerOpen = true)} />

    `lead` draws anything else there, after the menu button, at every width.

  - The app's own parts of the view: `end` draws at the toolbar's end, after ⋯ (Upload); `onnew`
    adds a New button last in the toolbar, as Notion's, for an app that adds a row its own way (a
    dialog asking for what a new one needs; `newLabel="New link"`), or `newRow="top"` for a New
    that adds a row at the top of the view itself (a task list, an inbox); `header` draws above the
    toolbar, in the view's column, so an open row's pane sits beside it (a summary: totals and the
    last run, with Recheck):

    <ViewHost {source} {view} onnew={newLink} newLabel="New link">
      {#snippet end()}<Button variant="ghost" size="icon-sm" aria-label="Upload" onclick={upload}>…</Button>{/snippet}
      {#snippet header()}<KpiRow items={totals} />{/snippet}
    </ViewHost>

  - The toolbar's ⋯ menu holds only what the app turns on, and isn't drawn when that's nothing:
    `exportCSV` (Export as CSV, with Safe for spreadsheets under it; never on a paged source), `importCSV` (Import CSV…, while the
    source can add and edit rows), `trash` (Trash, the rows deleted, to restore; for a source that
    keeps them) and `moreMenu`, the app's own items under them. On a phone with
    an editable source, Undo and Redo lead it (there's no ⌘Z). Hidden rows are shown or unhidden
    from the eye button's menu; Copy link to view is in the view's menu.

      <ViewHost {source} {view} exportCSV moreMenu={(v) => [{ id: 'sync', label: 'Sync now', icon: 'lucide:refresh-cw', keys: '⌘R', run: sync }]} />

  - The app's own row actions: `menu` adds items to the row menu (right-click, ⌘/, the table's
    grip, the bulk bar's …), above Delete, as DropdownMenu items for the rows it gets. `rename(id)`
    starts the view's in-place rename from an app command, as F2 does. Import the menu whole, so
    its parts are `DropdownMenu.Item` and the rest: `import * as DropdownMenu from '@parasolui/ui/dropdown-menu'`.

      <ViewHost {source} {view} bind:this={host}>
        {#snippet menu(m)}<DropdownMenu.Item onSelect={() => bookmark(m.rows)}>Bookmark</DropdownMenu.Item>{/snippet}
      </ViewHost>

  - The app's own cover on cards: `cardCover` draws in a gallery's or board's cover box in place of
    the picture (a player for a video file, a tile for a PDF) while the view shows a picture
    preview. It gets the row and the card's own picture, lazy and holding its shape, to draw for
    the rest:

      {#snippet cardCover(c)}{#if isVideo(c.id)}<video src={url(c.id)} controls preload="none"></video>{:else}{@render c.picture()}{/if}{/snippet}

    A press on a player should stay with it (`onpointerdown={(e) => e.stopPropagation()}`), or the
    card takes it as a selection.

  - The app's own items in a property's header menu (a table column's): `fieldMenu` gets the field
    and gives the items, drawn in a group of their own under Parasol UI's. Each has an `id` (two may
    share a label), a label, an icon by name and what it does.

      <ViewHost {source} {view} fieldMenu={(f) => (f.kind === 'formula' ? [{ id: 'edit-formula', label: 'Edit formula', icon: 'lucide:sigma', run: () => editFormula(f.id) }] : [])} />

  - The app's own kinds of property (a status, a rating, a button): a registry of field kinds on
    the source (`fieldKinds`, parts/field-kinds; `new MemorySource(fields, rows, { kinds })`). A
    field names its kind (`Field.kind`); the kind gives its icon and label, its filters, sorting
    and groups, its cell and its editor, and whether the add menus list it. core/kinds says what a
    kind can change and what stays the stored type's.

  - A row shown somewhere of the app's own (a writing pane beside the list, as a notes app does):
    `rowIn="app"` draws no row page, no pane and no modal. The view marks the open row; `onopen`
    says which the view opened (⌘↵, a double-click, Open, a step), and `bind:opened` follows and
    sets it. The menu leaves out "Open as a page".

      <ViewHost {source} {view} rowIn="app" bind:opened={doc} onopen={(id) => (doc = id)} />

    An app that keeps open documents in a place of its own (document tabs beside the list, as
    VS Code's editor area or Studio's content pane) still lets a row that opens as a center peek
    (Open pages in: Center peek) be a quick look over the view: `centerPeek` draws it in the host's
    center peek with `page`, and only side peek and full page are the app's. `openedRow(id, as)`
    gives the app the same `OpenedRow` a page here gets (its place among the rows, prev and next),
    for the page it draws itself.

      <ViewHost {source} {view} rowIn="app" centerPeek bind:opened onopen={show} bind:this={host}>
        {#snippet page(p)}<Doc id={p.id} row={p} />{/snippet}
      </ViewHost>
      <Doc id={tab.id} row={host.openedRow(tab.id, 'side')} />

  - Inside a container (a demo in a box on a larger page): by default a center peek, the modal and
    the dialogs a field opens (formula, options, Custom sort, Delete property's question) cover the
    window. With `container` (an element, or 'parent' for the element the view is placed in) they
    are drawn inside that element instead: the scrim covers only it, the peek is centered
    on it with margins scaled to its size, the page around it keeps scrolling and stays usable, and
    a click outside the element closes the peek as a click on the scrim does. The element must be
    positioned (`position: relative` or the like) and clip its content. The CommandPalette's
    `container` works the same way. Menus and popovers (the right-click menu, Edit property, a
    header's menu) have no scrim and stay on the floating layer over the page, anchored where they
    opened, so the box's clipping never cuts them off. An app's own `formulaEditor` places itself.

      <div class="demo-box" style="position: relative; overflow: hidden">
        <ViewHost {source} {view} container="parent" />
      </div>

  - `writing` (page/writing.ts, a document app's page): the row's page gets the writing modes,
    Paper (`paper(id)`), Focus (`focus()`: the bar slides away, the properties step away unless
    `details()`, and a peek opens as a full page until it ends) and Hemingway (`hemingway(id)`), and
    the app's parts round them: `bar` before ⋯, `menu` in ⋯, `status` under the page with the
    word count, `over` on top. Off without it.

    `beside` says the app's pane is open beside the view (whatever is open in it): a table keeps
    its column widths and scrolls sideways while the pane is there, as beside the host's own side
    peek, and fits its width again once `beside` is false.

      <ViewHost {source} {view} rowIn="app" beside={docs.length > 0} … />

  - `/` puts the caret in the view's search on its own (while focus is in the view or nowhere, never
    in a text field), so an app doesn't bind it; `focusSearch()` is there for a command or a menu.
    `F` opens the Filter panel with its properties listed to type one, on the same terms (not while
    a table value takes the key to start typing).
-->
<script lang="ts" module>
	const shows = (el: Element) => !el.checkVisibility || el.checkVisibility()
	/** The ViewHost that had focus last (its view or its page). */
	let lastHost: HTMLElement | null = null
	/**
	 * The ViewHost that takes the keys pressed while focus is nowhere. The one that had focus last,
	 * while it's on screen: with a page in place of its view (`data-view-covered`) that's none, as
	 * there's no view to search there, and the keys never go to a view beside it the person wasn't in.
	 * Otherwise the first on screen in reading order whose view shows: of two side by side the left
	 * one, of two stacked the top one (one wholly above another comes first; ones that share a band
	 * of the screen go left to right).
	 */
	export function firstHost(): HTMLElement | null {
		const hosts = [...document.querySelectorAll<HTMLElement>('[data-view-host-root]')].filter((h) => h.isConnected && shows(h))
		if (lastHost && hosts.includes(lastHost)) return lastHost.hasAttribute('data-view-covered') ? null : lastHost
		return firstOf(hosts.filter((h) => !h.hasAttribute('data-view-covered')))
	}
	function firstOf(hosts: HTMLElement[]): HTMLElement | null {
		const box = new Map(hosts.map((h) => [h, h.getBoundingClientRect()]))
		hosts.sort((a, b) => {
			const ra = box.get(a)!
			const rb = box.get(b)!
			if (ra.bottom <= rb.top) return -1
			if (rb.bottom <= ra.top) return 1
			return ra.left - rb.left || ra.top - rb.top
		})
		return hosts[0] ?? null
	}

	/**
	 * What a custom row page gets: the row, where it shows, its place among the view's rows, and how
	 * to leave or step. `stacked`: a phone's page in place of the view, so it shows Back.
	 * `openAs` shows it another way (Notion's Open in: Side peek, Center peek, Full page), as the
	 * row page's own expand button does; `peek` is the peek the view opens pages in, the one a full
	 * page shrinks back to. A stacked or modal page leaves both alone. Both are optional so an app
	 * can show its own page outside a view with a row it makes itself.
	 */
	export type OpenedRow = {
		id: string
		as: 'side' | 'center' | 'page' | 'modal'
		stacked: boolean
		index: number
		count: number
		close: () => void
		prev?: () => void
		next?: () => void
		peek?: 'side' | 'center'
		openAs?: (as: 'side' | 'center' | 'page') => void
	}
</script>

<script lang="ts">
	import type { EdgeFade } from '@parasolui/ui/list'
	import type { DataSource, Field } from './core/model'
	import { hasRow } from './core/model'
	import { filterRules, openIn, peekShows, previewLength, ruleApplies, type ViewConfig, type ViewNouns } from './core/view'
	import { allRows, rowCount } from './core/query'
	import { resultsAnnouncer } from '@parasolui/ui/a11y'
	import { ViewModel, type CardCover, type DeleteWords, type FieldMenuItem, type RowDrop, type FormulaEditorFor, type OpenAs, type RowMenuFor, type ScopeChip, type ViewSelection } from './view-model.svelte'
	import type { ViewMenuItem } from './toolbar/more-items'
	import { isPaged } from './sources/paged.svelte'
	import { orderAt } from './core/model'
	import { RowAddress, type AddressHistory } from './address.svelte'
	import { applyViewQuery, viewQuery } from './core/view-query'
	import { layoutOf } from './layouts'
	import type { SavedViews } from './saved-views'
	import ViewBody from './ViewBody.svelte'
	import type { PageWriting } from './page/writing'
	import type { PageParts } from './page/page-parts'
	import { innerEscape } from './parts/inner-escape'
	import { openMorph } from './parts/open-morph'
	import { pageEditor } from './page/page-editor'
	import { drawsPagePreview, pagePreview } from './gallery/page-preview'
	import { hostDialogs, rowPages, toolbarPanels, trashDialog, PRELOAD_PARTS, type Preload, type PreloadPart } from './host-later'
	import { reloadPage, reloadSays, whenIdle, type Lazy } from '@parasolui/ui/lazy'
	import PageWait from './page/PageWait.svelte'
	import { watchPageEdits } from './parts/hold-rows'
	import LayoutSkeleton from './parts/LayoutSkeleton.svelte'
	import { rowIntent } from './parts/row-intent'
	import SlowLine from './parts/SlowLine.svelte'
	import ErrorLine from './parts/ErrorLine.svelte'
	import { EmptyState, MenuButton, DockPane, markScrolls } from '@parasolui/ui/desktop'
	import { backLayer } from '@parasolui/ui/back-layer'
	import { viewport } from '@parasolui/ui/viewport'
	import { BUSY_MIN_VISIBLE_MS, useDelayedBusy } from '@parasolui/ui/delayed-busy'
	import { Button } from '@parasolui/ui/button'
	import { Toaster, createToaster, type ToasterStore } from '@parasolui/ui/toast'
	import type { Action } from '@parasolui/ui/actions'
	import { BREAKPOINTS } from '@parasolui/tokens/viewport'
	import { tick, untrack, type Snippet } from 'svelte'
	import { searchMarks } from './parts/search-marks.svelte'
	// The dialogs' and drawers' stylesheets come with the view, not with their code (hostDialogs): they
	// declare cascade layers, and a stylesheet with layers arriving once the page has drawn restyles
	// every element on it (Chromium rebuilds the cascade), 70 ms and more on a slow CPU after a load.
	import '@parasolui/ui/dialog/surface.css'
	import '@parasolui/ui/drawer/drawer.css'

	let {
		source: sourceProp,
		view: viewProp,
		views,
		page,
		pageParts,
		writing,
		onrowintent,
		opened = $bindable(null),
		address,
		openEarly = false,
		history: historyMode = 'push',
		paneOpen = $bindable(true),
		stackBelow = BREAKPOINTS.phone,
		paneId = 'dv-item',
		strayKeys = true,
		pageWidth,
		viewMin = 420,
		empty,
		rowIn = 'pane',
		triage = false,
		holdRows = false,
		viewSettings = true,
		filterBar = true,
		settingsDocked = true,
		scopeChip,
		nouns,
		rowData,
		toaster,
		loading = false,
		skeletonHold = BUSY_MIN_VISIBLE_MS,
		preload = 'idle',
		slow,
		slowAfter = 5000,
		error = null,
		onretry,
		lead,
		end,
		settingsButton,
		header,
		onnew,
		newRow,
		newLabel = 'New',
		searchPlaceholder,
		toolbar = 'full',
		tabs,
		sidebarToggle = true,
		onmenu,
		menu,
		deleteWords,
		rowDrop,
		fieldMenu,
		exportCSV = false,
		importCSV = false,
		trash = false,
		moreMenu,
		formulaEditor,
		cardCover,
		edgeFade = false,
		onopen,
		opensAs,
		centerPeek = false,
		beside = false,
		container = null,
		readOnly = false,
		pageText = 'edit',
		rowNumbers,
		checkboxes,
		open = 'button',
		clickToEdit = true,
	}: {
		/** The rows and properties the view shows. */
		source: DataSource
		/** The view: its layout, sorts, filters, groups and the rest. */
		view: ViewConfig
		/** The source's saved views: the toolbar's tabs list them, the same list the app's sidebar shows (design rule 100). Without it, the one view's tab. */
		views?: SavedViews
		/** The views as the toolbar's tabs (on by default in the full toolbar). False for an app whose sidebar lists the views (rule 100): the toolbar names the view you're in, and its name opens the view's menu. True with `toolbar="compact"` puts the tabs in the compact bar too: they stay tabs while they fit, then fold into "N more" and last into one menu. `'none'` for an app that draws its own switcher for the views (a narrow pane): neither the tabs nor the view's name, in either bar. */
		tabs?: boolean | 'none'
		/** The toolbar's button that shows a hidden sidebar (in a DesktopShell), drawn while the sidebar is hidden. False for an app that has its own way back to the sidebar. */
		sidebarToggle?: boolean
		/** With `page` and `address`: a row the address names is drawn at once, before the source has it. */
		openEarly?: boolean
		/** Draws an opened row in place of the views' own row page. */
		page?: Snippet<[OpenedRow]>
		/** The app's own parts of the views' own row page (page/page-parts.ts): a page layout's property groups, tabs and … menu items. */
		pageParts?: PageParts
		/** The writing modes on the views' own row page (page/writing.ts): Paper, Focus and Hemingway mode, and the app's parts round them. Off without it. */
		writing?: PageWriting
		/**
		 * A row is about to be opened: the pointer rests on it, it's pressed or focused, or it's next to
		 * the open page (where Previous and Next go). The app gets its page ready (its document, its side
		 * pane's contents, its Paper mode picture) so it shows whole in the frame it opens. Only rows
		 * the view shows, so only rows its reader can see. Off without it.
		 */
		onrowintent?: (id: string) => void
		/** The id of the row that's open, or null. */
		opened?: string | null
		/** The view's address (a hash, `#/pokedex`): the open row is kept in it, `#/pokedex/25`. */
		address?: string | (() => string)
		/**
		 * With `address`: whether opening a row adds a history entry ('push') or replaces it. 'none':
		 * this host adds no history entries at all, with or without an address (a phone's stacked page
		 * included), for a host that isn't the one on screen, such as a background tab's or a split's
		 * other half, so Back stays with the one that is.
		 */
		history?: AddressHistory | 'none'
		/** Whether the side pane shows the open row. False hides it and keeps the row open. */
		paneOpen?: boolean
		/** Below this width (px, the host's own) the open row is a stacked page with Back. */
		stackBelow?: number
		/** The name the side pane's width (and whether it's open) is remembered under, in localStorage. '': remembered for this visit only, nothing stored (a view embedded in a larger page). */
		paneId?: string
		/**
		 * Keys pressed while focus is nowhere (on the page's body) go to this view: ↑ ↓ ← → Home End
		 * move in it, `/` puts the caret in its search and F adds a filter (the default). False leaves
		 * them to the page (a view embedded in a page that scrolls); keys pressed in the view still work.
		 */
		strayKeys?: boolean
		/** The side pane's widths (px): where it starts, and the least and most it can be dragged to. 420, 320 and 720 unless given. */
		pageWidth?: { default?: number; min?: number; max?: number }
		/** The room (px) the view always keeps beside the side pane. 420 unless given; a narrow list can take 240. */
		viewMin?: number
		/** The app's own words for a source with no rows (the kit's EmptyState): above Add row where rows can be added, in place of the layout where they can't. A search or filter that matched nothing says so itself. */
		empty?: Snippet
		/** Where an opened row shows: the side pane, a modal over the view (ItemDialog), or 'app': the host draws no page and the app shows the row where it likes (`opened`, `onopen`). */
		rowIn?: 'pane' | 'modal' | 'app'
		/** Triage keys for working down a queue (flourish 109, off by default), as in Gmail: in a list, J and K step down and up like ↓ ↑, and a deleted row hands the selection to the next one. */
		triage?: boolean
		/** A row being edited keeps its place (off by default): a view sorted, filtered or grouped by what's changing doesn't move or drop the row while its value is typed or its editor or menu is open (in the view or the open row's page); once the edit is done, it does. Notion's and Sheets' way. */
		holdRows?: boolean
		/** The toolbar offers the view's settings: Settings (Layout, Properties, Group), Filter and Sort (on by default). Off for an app that sets the view up in code and doesn't let people change it; search, ⋯ and New stay. */
		viewSettings?: boolean
		/** Shows the filter bar under the toolbar while the view has rules (on by default). Off for a view embedded in a page (Notion's linked views): the Filter button's count and panel show them. */
		filterBar?: boolean
		/** The view's settings panel docks beside the layout while it's open (on by default). Off when the host shows `vm.settings` elsewhere (a page tab's popover in Customize layout). */
		settingsDocked?: boolean
		/** Names the view's scope (`view.scope`) in the filter bar, in the app's words: a quiet chip before the reader's rules that Clear leaves alone. `{ label, tooltip?, icon? }`; without it a scoped view shows no chip. */
		scopeChip?: ScopeChip
		/** The app's words for a row and a property, one and many, used in the view's menus, buttons and messages: `{ row: ['note', 'notes'], property: ['detail', 'details'] }` gives "New note", "Hide 2 notes" and "Edit detail". Left out, a row is a row in a table, a card on a board and an item elsewhere. */
		nouns?: ViewNouns
		/** A row's untyped data (JSON from an API, say), listed in the modal under the row's properties, minus the fields it already shows. */
		rowData?: (row: string) => unknown
		/** The app's toaster, where a delete says what went with Undo (design rule 97). Without one, the view shows its own toasts. */
		toaster?: ToasterStore
		/** The rows are on their way: the layout draws a skeleton of itself until the source has rows. */
		loading?: boolean
		/** Once the skeleton shows, how long (ms) it stays at least, rows or not. Left out, 500, as a spinner. */
		skeletonHold?: number
		/**
		 * What the view fetches ahead of use, so it's in before it's asked for: `'idle'` (the default)
		 * all of it; `'use'` none, each part loading only when first asked for (a placeholder shows
		 * meanwhile); or a list of the parts to fetch: `'menus'` (right-click menu, field dialogs,
		 * center peek, modal), `'panels'` (Filter, Sort, Settings), `'pages'` (a row's page, and the
		 * list a table set to Show as list shows beside its side peek) and `'editor'` (the page's text; never idle on a phone,
		 * where it loads as a page opens). They load once the rows have drawn and the browser is idle,
		 * except that list, which starts with the view. Whatever the setting, the
		 * view's own layout loads at once: it draws the rows (with the page preview's code when its cards
		 * show a page). To load everything up front instead, await `loadAll()` before drawing.
		 */
		preload?: Preload
		/** The load is taking longer than usual, which a passing line says. Left out, it turns on after `slowAfter`. */
		slow?: boolean
		/** How long (ms) a load runs before the view says it's taking longer than usual, when `slow` isn't given. */
		slowAfter?: number
		/** The load failed: a line saying what happened. The view draws its error state with Retry (`onretry`). */
		error?: string | null
		/** Retry after a failed load: the error state's button. */
		onretry?: () => void
		/** Drawn at the toolbar's start, before the views' tabs: the phone's sidebar button. */
		lead?: Snippet
		/** Drawn at the toolbar's end, after its ⋯ menu: the app's own buttons for the view (Upload). */
		end?: Snippet
		/** Drawn in place of the toolbar's Settings button: the app's own. The settings panel still opens with `vm.settings`. */
		settingsButton?: Snippet
		/** Drawn above the toolbar, in the view's column (a summary of what the view lists: totals, the last run). An open row's side pane sits beside it. */
		header?: Snippet
		/** The toolbar's New button, last in it as Notion's is: the app's own way to add a row (a dialog that asks for what a new one needs). Without it there's no button. */
		onnew?: () => void
		/**
		 * A New button last in the toolbar that adds a row in the view itself, its title ready to type:
		 * `top` puts it first (in the first group when the view groups), as task managers and inboxes
		 * do; `end` puts it last. Only where the source can add rows; `onnew` wins when both are given.
		 */
		newRow?: 'top' | 'end'
		/** New's label ('New'; "New link"): its word while the toolbar has room, its tooltip once it's an icon. */
		newLabel?: string
		/** The toolbar's search field's placeholder, naming what it finds: 'Find rows' by default; "Find tickets" in a help desk. */
		searchPlaceholder?: string
		/** The toolbar's form. `full` (the default): the views' tabs, Filter and Sort buttons, Settings (Layout, Properties, Group) and ⋯. `compact`, for one fixed view in an app that lists its views elsewhere: only `lead`, search and Settings (which holds those panels and counts the rules and sorts), then ⋯, `end` and New; with `tabs`, the views' tabs too. */
		toolbar?: 'full' | 'compact'
		/** Opens the app's sidebar drawer: shown as the kit's MenuButton at the toolbar's start on a phone. */
		onmenu?: () => void
		/** The app's own items in the row menu (right-click, ⌘/, the table's grip, the bulk bar's …), above Delete: DropdownMenu items for `rows`. */
		menu?: Snippet<[RowMenuFor]>
		/** The app's words for Delete, for a source whose deleted rows go to a Trash: `label` names the row menu's, the page menu's, the bulk bar's and the command palette's item ("Move to Trash"), `done(what)` the toast's title ("Moved … to the Trash"). Left out, "Delete" and "Deleted …". */
		deleteWords?: DeleteWords
		/** Rows dragged out of the view (a list's rows, a gallery's or board's cards) onto the app's own targets: any part of the page outside the view marked `data-row-drop="<target>"` (a sidebar's folder) takes them where `accepts(rows, target)` says so, ringed while they're over it, and `drop(rows, target)` is told. With it, rows drag even in a view whose order is fixed. */
		rowDrop?: RowDrop
		/** The app's own cover for a gallery's and a board's cards (a player for a video, a tile for a PDF), drawn in the cover box in place of the picture while the view shows a picture preview. It gets the row and the card's own picture (`picture`) to draw for the rows it leaves alone. */
		cardCover?: Snippet<[CardCover]>
		/** Fade the clipped ends of the List, the Board's columns and the Gallery, as a narrow list's are (listFade). Off by default: on a wide surface the fade distracts, most of all in a light theme. `{ fade, gap }` also sets a gap between each scroller and its container's top and bottom (listFade). */
		edgeFade?: EdgeFade
		/** The app's own items in a property's header menu (a table column's), under Parasol UI's: what to list for the field it gets. */
		fieldMenu?: (field: Field) => FieldMenuItem[]
		/** Export as CSV in the toolbar's ⋯ menu (never on a paged source), with Safe for spreadsheets under it: on, text a spreadsheet would read as a formula gets an apostrophe before it. Off unless the app turns it on. */
		exportCSV?: boolean
		/** Import CSV… in the toolbar's ⋯ menu, while the source can add and edit rows. Off unless the app turns it on. */
		importCSV?: boolean
		/** Trash in the toolbar's ⋯ menu: the rows deleted from the view, to restore or delete forever. Only for a source that keeps them (DataSource.trashed; MemorySource does). Off unless the app turns it on. */
		trash?: boolean
		/** The app's own items in the toolbar's ⋯ menu, under Export and Import. The ⋯ button is drawn only when the menu has something in it. */
		moreMenu?: (view: ViewConfig) => ViewMenuItem[]
		/**
		 * The app's formula editor, drawn in place of the kit's `{Field name}` dialog when a
		 * property's "Edit formula…" is chosen (@parasolui/formula/views has one). It gets the field and
		 * `close`; it saves with `source.setFormula`. With it, a formula property (`readOnly` with a
		 * `formula`, even an empty one) offers "Edit formula…" too, or its kind's `formulaLabel`.
		 */
		formulaEditor?: Snippet<[FormulaEditorFor]>
		/** A row was opened in the view (⌘↵, a double-click, the menu's Open, a step): which, and how it asked to be shown. Called again when the row already open is opened again (a click on it), so an app that put its page away can show it. Not called when the app set `opened` itself. */
		onopen?: (id: string, as: OpenAs) => void
		/**
		 * How a row the app or the address opens is shown (`opened` set, a link, Back): the way the
		 * page it was followed from showed, so a link from a full page opens a full page and one from
		 * a side peek a side peek, whatever this view's Open pages in says. Undefined: as the view
		 * opens pages. Rows opened in the view itself (a click, ⌘↵) always open as the view says.
		 */
		opensAs?: (id: string) => OpenAs | undefined
		/** With `rowIn="app"` and `page`: a row opened as a center peek shows in the host's center peek, a quick look the app doesn't keep. Side peek and full page stay the app's. */
		centerPeek?: boolean
		/**
		 * Draws a row's center peek and modal, and the dialogs a field opens (formula, options, Custom
		 * sort, Delete property), inside this element (sized and centered to it, the scrim
		 * covering only it) instead of over the whole window; 'parent' is the element the view is
		 * placed in. The element must be positioned. Without it (the default) they cover the window.
		 */
		container?: HTMLElement | 'parent' | null
		/** With `rowIn="app"`: the app has a pane open beside the view (its own document pane, tabs). A table keeps the column widths it had and scrolls sideways while the pane narrows it, as with the host's own side peek; false gives the room back. */
		beside?: boolean
		/**
		 * Nothing in the view changes the data: no editing values, titles or pages, no New or Add
		 * row, no Delete, no moving rows, no Add a property or property changes, no Trash, no undo.
		 * Sorting, filtering, grouping, search, the layout and its settings still work, and the app's
		 * row menu (`menu`) comes first. A table also drops its row numbers and checkboxes unless
		 * `rowNumbers` or `checkboxes` turn them on. For a list whose rows are changed elsewhere (a
		 * page of its own); the source stays writable for the app and for other views. Set it before
		 * the view is drawn: changing it draws the view again.
		 */
		readOnly?: boolean
		/**
		 * A row page's text. `edit` (the default): the page editor, saved with `source.setBody`.
		 * `read`: the row's text (`source.body`) is shown, selectable and copyable but never changed,
		 * with no "Write, or type / for blocks" line, and a row with no text shows nothing under its
		 * properties. The properties stay editable: for rows from an API or a catalog whose
		 * description is fixed but whose own properties (Seen, a rating) are the person's. `readOnly`
		 * makes it `read` too.
		 */
		pageText?: 'edit' | 'read'
		/** The table's row numbers in its gutter. On unless `readOnly`. */
		rowNumbers?: boolean
		/** The table's checkboxes to select rows, in its gutter: on unless `readOnly`. Turn them on in a read-only view whose row menu (`menu`) acts on all the selected rows. */
		checkboxes?: boolean
		/**
		 * How a row opens from the view. `button` (the default): a table row's Open button, a click
		 * on an item in the other layouts, ⌘↵ and the row menu. `row`: a click anywhere on a table's
		 * row opens it too (not a drag, a ⇧ or ⌘ click, or a click on a link or button in it), and so
		 * does ↵; the Open button goes. `false`: rows don't open from the view.
		 */
		open?: 'button' | 'row' | false
		/**
		 * A click on a property's value in a list row or on a board card edits it there (a checkbox
		 * ticks or clears itself), as in a table; the title and the rest of the item still open it.
		 * On by default; false makes the whole item open its row, values too.
		 */
		clickToEdit?: boolean
	} = $props()
	/** An Escape a row's page took (a picker, a property) doesn't also close the modal. */
	const modalEsc = innerEscape()

	// Switching views keeps the open page (design rule 104), as a mail app keeps the message open
	// when you change folders: the new view's model starts with the row the one on screen had open,
	// and how it was open. A new source starts closed. `shownVm` is the model on screen, set by an
	// effect: a $derived can be worked out for a change that never lands, so it isn't noted there.
	//
	// The source and view are read from the props here only, in an effect, and kept: everything else
	// reads these. An app often hands them over through its own $derived (the open database's current
	// view), and Svelte before 5.58.1 stopped telling that $derived about later changes once it was
	// worked out outside any effect, as a cleanup reading the model on the way out did: the view then
	// stuck on the one shown when the database changed.
	// svelte-ignore state_referenced_locally
	let source = $state.raw(sourceProp)
	// svelte-ignore state_referenced_locally
	let view = $state.raw(viewProp)
	$effect.pre(() => {
		source = sourceProp
		view = viewProp
	})
	let shownVm: { source: DataSource; vm: ViewModel } | null = null
	// Every model worked out and not yet let go: some never reach the screen (a $derived can be
	// worked out again before it lands), and those are let go with the one that did.
	const built = new Set<ViewModel>()
	const vm = $derived.by(() => {
		const next = new ViewModel(source, view, { readOnly })
		untrack(() => {
			built.add(next)
			// As drawn from the first frame (the effect below keeps them up to date).
			next.rowNumbers = rowNumbers ?? !readOnly
			next.checkboxes = checkboxes ?? !readOnly
			next.opens = open
			next.clickToEdit = clickToEdit
			next.pageText = pageText
			const was = shownVm?.source === source ? shownVm.vm : null
			if (was?.opened && hasRow(source, was.opened)) {
				next.opened = was.opened
				next.openAs = was.openAs
			}
			// The settings panel stays open from view to view, on its first page (each view's own settings).
			if (shownVm?.vm.settings) next.settings = 'root'
		})
		return next
	})
	/** The toolbar's New: the app's own (`onnew`), else a row added in the view (`newRow`). */
	const newHandler = $derived(onnew ?? (newRow && vm.source.addRow ? () => void (newRow === 'top' ? vm.addRowFirst() : vm.addRow()) : undefined))
	$effect.pre(() => {
		shownVm = { source, vm }
	})
	// A model the view is done with (another view, another source, or the view gone) stops listening
	// to the source; the source often lives for the whole session.
	$effect(() => {
		const m = vm
		for (const b of built) if (b !== m) (b.retire(), built.delete(b))
		return () => {
			m.retire()
			built.delete(m)
		}
	})
	// Not while the rows are on their way (`loading`): a stand-in source's fields would prune the
	// view's own (a relation tab's This Page rule on a property the stand-in doesn't have).
	$effect(() => {
		if (!loading) vm.sync()
	})
	// ⌘Z from anywhere in the app (the sidebar, the page) undoes this view's last change, through the app's undo router.
	$effect(() => vm.joinUndo())
	// The layouts ask where a row opens (the gallery's Space opens it in the modal, as Quick Look does).
	$effect(() => {
		vm.rowIn = rowIn
	})
	$effect(() => {
		vm.beside = beside
	})
	$effect(() => {
		vm.rowNumbers = rowNumbers ?? !readOnly
		vm.checkboxes = checkboxes ?? !readOnly
		vm.opens = open
		vm.clickToEdit = clickToEdit
		vm.pageText = pageText
	})
	$effect(() => {
		vm.triage = triage
	})
	$effect(() => {
		vm.holdRows = holdRows
	})
	$effect(() => {
		vm.viewSettings = viewSettings
	})
	$effect(() => {
		vm.filterBar = filterBar
	})
	$effect(() => {
		vm.scopeChip = scopeChip ?? null
	})
	$effect.pre(() => {
		vm.nouns = nouns ?? null
	})
	$effect(() => {
		vm.fieldMenu = fieldMenu ?? null
	})
	$effect(() => {
		vm.more = { exportCSV, importCSV, trash, menu: moreMenu ?? null }
	})
	$effect(() => {
		vm.formulaEditor = formulaEditor ?? null
	})
	$effect(() => {
		vm.rowMenu = menu ?? null
	})
	$effect(() => {
		vm.deleteWords = deleteWords ?? null
	})
	$effect(() => {
		vm.rowDrop = rowDrop ?? null
	})
	$effect(() => {
		vm.cardCover = cardCover ?? null
	})
	$effect(() => {
		vm.edgeFade = edgeFade
	})
	// A server-paged source (sources/paged) says itself when its rows are on their way or failed to come.
	const paged = $derived(isPaged(vm.source) ? vm.source : null)
	// Rows coming in parts are busy until the first are in: the rows drawn after that can be read and used.
	const busy = $derived(loading || (vm.filling && !vm.source.rows.length) || (!!paged && (vm.arranges ? vm.arranging : paged.total === null || paged.stale) && !paged.error))
	// Rows coming in parts (DataSource `loading`): once the first are drawn, how many are in, as the view's answer is so far.
	const progress = $derived(vm.filling && vm.source.rows.length ? { loaded: vm.source.rows.length, total: vm.source.total ?? null } : null)
	const failed = $derived(error ?? vm.source.error ?? null)
	// Said once (politely) when the last part is in, as the count on the line goes.
	let loadedNote = $state('')
	let wasFilling = false
	$effect(() => {
		const now = vm.filling
		untrack(() => {
			if (now) loadedNote = ''
			else if (wasFilling && !failed) loadedNote = `${vm.source.rows.length.toLocaleString()} ${vm.source.rows.length === 1 ? vm.words.row : vm.words.rows} loaded`
		})
		wasFilling = now
	})
	// A new search or filter says how many rows it left, once it settles: the focus stays where it was typed.
	const asked = $derived(JSON.stringify([vm.view.search.trim(), filterRules(vm.view).filter((r) => ruleApplies(r, vm.source.fields, vm.kinds))]))
	const NOTHING_ASKED = JSON.stringify(['', []])
	const matched = $derived(vm.result.groups ? vm.result.groups.reduce((n, g) => n + rowCount(g), 0) : vm.positional ? vm.rowCount : allRows(vm.result).length)
	const sayResults = resultsAnnouncer()
	$effect(() => sayResults(asked === NOTHING_ASKED ? '' : asked, matched, { waiting: busy || !!failed, words: [vm.words.item, vm.words.items] }))
	const retry = $derived(onretry ?? (paged ? () => paged.refresh() : undefined))
	// Its first rows are asked for when the view works out its query, which the skeleton doesn't read.
	$effect(() => {
		if (paged) void vm.result
	})
	const Layout = $derived(layoutOf(view.kind).component)
	const Listed = $derived(layoutOf('list').component)
	/** A table showing as a list beside its side peek (ViewConfig.sidePeek); the table stays drawn behind it. */
	const listed = $derived(vm.layout !== view.kind)
	// The table behind the list keeps the width it had, so its rows don't wrap again and it comes back
	// where it was; it keeps that width until the view is that wide again as the peek eases shut.
	let ownWidth = $state(0)
	let areaWidth = $state(0)
	let frozen = $state<number | null>(null)
	let own = $state<HTMLElement>()
	let layouts = $state<HTMLElement>()
	// Focus waits here, not on the body the inert table would drop it to (where the side peek's page takes it), until the list mounts (vm.focusNext).
	$effect.pre(() => {
		if (!listed) return void (vm.focusNext = false)
		untrack(() => {
			if (!own?.contains(document.activeElement)) return
			vm.focusNext = true
			layouts?.focus({ preventScroll: true })
		})
	})
	$effect.pre(() => {
		if (listed) frozen ??= untrack(() => ownWidth) || null
		else if (frozen !== null && areaWidth >= frozen) frozen = null
	})
	// The view's layout starts loading as soon as its kind is known, while the rows may still be on their way,
	// with the page preview's code when its cards show a page (the layout draws once both are in).
	$effect.pre(() => {
		layoutOf(view.kind).preload()
		if (drawsPagePreview(view) && !pagePreview.failed) pagePreview.preload()
	})
	// And the list a table shows beside its side peek, so the first row opened doesn't wait for it:
	// part of the row pages, so not with `preload` 'use' or a list without 'pages'. Once there are rows
	// and they're all in (`settled`): its code taking its turn while rows come in parts would hold one up.
	const settled = $derived(vm.source.rows.length > 0 && !vm.filling)
	$effect.pre(() => {
		const pages = preload === 'idle' || (preload !== 'use' && preload.includes('pages'))
		if (pages && settled && rowIn === 'pane' && vm.canOpen && peekShows(view) === 'list') layoutOf('list').preload()
	})
	// A load that runs past `slowAfter` is slow, unless the app says which it is.
	let late = $state(false)
	$effect(() => {
		late = false
		if (!busy) return
		const t = setTimeout(() => (late = true), slowAfter)
		return () => clearTimeout(t)
	})
	const isSlow = $derived(busy && (slow ?? late))
	// The skeleton keeps the spinner timing (the `delay-spinner` flourish): it shows only once a
	// first load has lasted 300ms, then stays at least 500ms, so a quick load never flashes it.
	/** Cards whose height the page preview sets (masonry, whole pages) wait for its code, on a switch too; after a failure each box says so instead. */
	const previewWaits = $derived(!!view.gallery.masonry && previewLength(view).px === undefined && drawsPagePreview(view) && pagePreview.current === undefined && !pagePreview.failed)
	const firstLoad = $derived((busy && !vm.source.rows.length) || previewWaits)
	// svelte-ignore state_referenced_locally
	const skeleton = useDelayedBusy(() => firstLoad, { minVisible: skeletonHold })
	// Deletes say what went, with Undo (design rule 97): in the app's toasts, else the view's own.
	const ownToasts = createToaster()
	$effect(() => {
		vm.toaster = toaster ?? ownToasts
	})
	// Groups that hold still while you work (a count or summary order) say so when an edit puts them out of order.
	let orderToast: { id: string; t: ToasterStore } | null = null
	$effect(() => {
		const t = vm.toaster
		const id = `dv-group-order-${vm.view.id}`
		const stale = vm.groupsStale
		void vm.fresh.groups?.map((g) => g.key).join('|')
		if (orderToast && (orderToast.id !== id || !stale)) {
			orderToast.t.dismiss(orderToast.id)
			orderToast = null
		}
		if (!t || !stale) return
		t.show({ id, status: 'info', title: 'Groups are out of order', description: 'An edit changed their order. They stay put until you re-sort.', action: { label: 'Re-sort', onClick: () => vm.resortGroups() } })
		orderToast = { id, t }
	})
	// Closing a page with focus in it puts focus back in the view (vm.close).
	let hostEl = $state<HTMLDivElement>()
	/** The element a center peek and the modal are drawn inside (`container`), or null for the window. */
	const inside = $derived(container === 'parent' ? (hostEl?.parentElement ?? null) : container)
	$effect(() => {
		vm.host = hostEl ?? null
	})

	let width = $state(0)
	/** A phone: one pane at a time, the open row in place of the view. */
	const stacked = $derived(width > 0 && width < stackBelow)

	// The pane keeps showing the last row while it eases shut.
	let shown = $state<string | null>(null)
	$effect(() => {
		// One editor per page: when the page takes the view's place, the pane lets go of it.
		if (vm.opened && !hasRow(vm.source, vm.opened)) vm.close()
		else if (vm.opened) {
			shown = vm.openAs === 'side' && !stacked && rowIn === 'pane' ? vm.opened : null
			// The modal keeps drawing its last row while it eases shut, as the pane does.
			if (rowIn === 'modal' && vm.openAs !== 'page' && !stacked) modalShown = vm.opened
		}
	})
	// Once the pane has eased shut, its page goes: a closed row's editor, save timer and
	// observers don't stay mounted inside the hidden pane.
	function letGo() {
		if (!vm.opened && early?.as !== 'side') shown = null
		if (!listed) frozen = null
	}
	// 'app': the open row is only marked in the view; the app shows it.
	// A center peek stays one on a phone too; a side peek stacks there.
	const asPage = $derived(!!vm.opened && rowIn !== 'app' && (vm.openAs === 'page' || (stacked && vm.openAs !== 'center')))
	const inPane = $derived(!!vm.opened && !asPage && paneOpen && rowIn === 'pane' && vm.openAs === 'side')
	$effect(() => {
		vm.peeking = inPane
	})
	// A table that shows as a list beside its side peek (ViewConfig.sidePeek) hands the list its open
	// row, selected, and the focus it had.
	$effect(() => {
		if (vm.layout !== view.kind) untrack(() => (vm.selectOpened(), vm.refocus()))
	})
	let modalShown = $state<string | null>(null)
	const inModal = $derived(!!vm.opened && !asPage && rowIn === 'modal')
	// Center peek (the view's Open pages in): the views' page in a dialog over the view. With
	// `rowIn="app"` and `centerPeek`, the app's page there as a quick look.
	const peeks = $derived(rowIn === 'pane' || (rowIn === 'app' && centerPeek && !!page))
	const inCenter = $derived(!!vm.opened && !asPage && peeks && vm.openAs === 'center')

	// Opening a row (another one, or from the address) shows the pane again.
	let lastOpen: string | null = null
	$effect(() => {
		const v = vm.opened
		if (v && v !== lastOpen) untrack(() => !paneOpen && (paneOpen = true))
		lastOpen = v
	})

	// `opened` follows the view model and steers it; `last` says which of the two moved. A row the
	// view opened (not the app) is told to `onopen`, and so is the same row asked for as a page.
	let last: string | null = null
	let lastAs: OpenAs = 'side'
	$effect(() => {
		const v = vm.opened
		const as = vm.openAs
		const moved = v !== last || (!!v && as !== lastAs)
		lastAs = as
		if (v === last && !moved) return
		opened = last = v
		if (v && moved) untrack(() => onopen?.(v, as))
	})
	// A click on the row already open tells the app again, so it can show the row it may have put away.
	$effect(() => {
		vm.openedAgain = onopen ?? null
	})
	$effect(() => {
		const o = opened ?? null
		if (o === last) return
		last = o
		// The app (or the address) moved it: no morph from the row.
		untrack(() => {
			const morph = vm.swapOpen
			vm.swapOpen = null
			// With `centerPeek` the app's own row is the app's (its side peek or page), never the host's quick look.
			if (o && hasRow(vm.source, o)) vm.open(o, rowIn === 'app' && centerPeek ? 'side' : opensAs?.(o))
			else vm.close()
			vm.swapOpen = morph
			// Its mode came with it (Open pages in): not a move of the view's own to report.
			lastAs = vm.openAs
		})
	})

	// Only the modal grows out of its row (open-morph): a full page and a center peek open and close at once, and the side peek's pane slides.
	const pageKey = $props.id()
	/** Whether a row opening (or closing) `as` this is drawn as a full page, as `asPage` decides. */
	const drawnFull = (as: OpenAs) => rowIn !== 'app' && (as === 'page' || (stacked && as !== 'center'))
	// What the view opens later (its menus and dialogs, a row's page and its editor) loads once the
	// view has drawn and the browser is idle, so it's in before it's asked for without slowing the rows.
	$effect(() => {
		// Not while the skeleton is held (a quick load keeps it a moment): the rows haven't shown yet.
		// Nor while rows come in parts, as above: what's waiting for idle is put off until the last is in.
		// (An empty view still gets it: its first menu or page shouldn't wait.)
		if (firstLoad || skeleton.current || vm.filling || !layoutOf(view.kind).loaded()) return
		// Only a view that draws its own pages (not the app's `page`, not rowIn 'app') wants their code; the editor only where pages open (a modal has none).
		// Not on a phone: the editor is most of what a page costs, and there it loads when a page opens (ItemPage), not on every visit.
		const ownPages = !page && rowIn !== 'app' && vm.canOpen
		const parts: Record<PreloadPart, Lazy<unknown> | null> = { menus: hostDialogs, panels: toolbarPanels, pages: ownPages ? rowPages : null, editor: ownPages && rowIn === 'pane' && !viewport.phone ? pageEditor : null }
		const wanted: readonly PreloadPart[] = preload === 'idle' ? PRELOAD_PARTS : preload === 'use' ? [] : preload
		const later = wanted.map((p) => parts[p]).filter((c) => c !== null)
		return later.length ? untrack(() => whenIdle(...later)) : undefined
	})
	// Asked for before the idle load got to it: fetched now, and drawn as it arrives. If it doesn't
	// come, what was asked is put back (no menu left open unseen, no row in a dialog that can't draw)
	// and a toast says so, with Try again, which asks again (and opens the row again) once the code is in.
	$effect(() => {
		const asked = { menu: vm.menu, formulaFor: vm.formulaFor, propertyFor: vm.propertyFor, sortAsk: vm.sortAsk }
		// A row in the center peek or the modal is drawn by this code; one in the side pane isn't.
		const row = (inCenter || inModal) && vm.opened ? { id: vm.opened, as: vm.openAs } : null
		if (!Object.values(asked).some(Boolean) && !row) return
		untrack(() =>
			want(
				hostDialogs,
				() => (Object.assign(vm, asked), row && !vm.opened && vm.open(row.id, row.as)),
				() => (Object.assign(vm, { menu: null, formulaFor: null, propertyFor: null, sortAsk: null }), row && vm.close()),
			),
		)
	})
	// A row the app opens itself (rowIn 'app') draws none of it.
	$effect(() => {
		if (!page && rowIn !== 'app' && (vm.opened || early)) rowPages.preload()
	})
	// Trash loads on its own, only for a view that offers it: while idle once the rows are in, or at once when opened first.
	$effect(() => {
		if (!trash || !vm.source.trashed) return
		if (vm.trashOpen) untrack(() => want(trashDialog, () => (vm.trashOpen = true), () => (vm.trashOpen = false)))
		else if (!firstLoad && !skeleton.current && !vm.filling) return untrack(() => whenIdle(trashDialog))
	})
	const Trash = $derived(trash ? trashDialog.current : undefined)
	const dialogs = $derived(hostDialogs.current)
	/** Loads `code` for something asked for; if it fails, `drop` puts the ask back and a toast offers Try again (`redo` once it's in) or Reload. */
	function want(code: Lazy<unknown>, redo: () => void, drop: () => void) {
		if (!code.current) code.load().catch(() => didntLoad(code, redo, drop))
	}
	function didntLoad(code: Lazy<unknown>, redo: () => void, drop: () => void) {
		drop()
		if (failing.has(code)) return
		failing.add(code)
		const again = () => (failing.delete(code), code.load().then(redo, () => didntLoad(code, redo, drop)))
		vm.toaster?.error(`${code.name} didn't load`, {
			description: code.reload ? reloadSays() : undefined,
			action: code.reload ? { label: 'Reload', onClick: () => void reloadPage({ toaster: vm.toaster }) } : { label: 'Try again', onClick: () => void again() },
			onDismiss: () => failing.delete(code),
		})
	}
	/** Code whose failure a toast is showing, so a second ask doesn't stack another. */
	const failing = new Set<Lazy<unknown>>()
	// holdRows: whether the open row's page is being edited (its title, a property, its text).
	$effect(() => (holdRows && hostEl ? watchPageEdits(vm, hostEl, pageKey) : undefined))
	$effect(() => {
		const m = vm
		m.swapOpen = openMorph(m, () => document.querySelector(`[data-dv-page="${pageKey}"]`), {
			when: (as) => rowIn === 'modal' && !drawnFull(as),
		})
		return () => {
			m.swapOpen = null
		}
	})

	// The address, both ways. A row the address names that the source doesn't have yet (rows still
	// loading) waits, and opens when it arrives; meanwhile the address keeps it.
	// One address for as long as there is one: its base is read afresh each time, so a view whose
	// address moves (another saved view, `#/views/<view>`) keeps its open row (rule 104).
	const hasAddress = $derived(!!address)
	const route = $derived(
		hasAddress
			? untrack(() => new RowAddress(() => (typeof address === 'function' ? address() : (address ?? '')), { history: historyMode === 'none' ? 'replace' : historyMode }))
			: null,
	)
	let pending = $state<string | null>(null)
	$effect(() => {
		if (!route) return
		const r = route.row
		untrack(() => {
			if (r === vm.opened) pending = null
			else if (r === null) ((pending = null), vm.close())
			else pending = r
		})
	})
	$effect(() => {
		const p = pending
		if (!p || !hasRow(vm.source, p)) return
		untrack(() => {
			const drawn = early
			pending = null
			// A page already drawn early carries on as the open row, without growing out of its row.
			const morph = vm.swapOpen
			if (drawn?.id === p) {
				vm.swapOpen = null
				// The pane goes on drawing it while the open row takes over (shown follows vm.opened a step later).
				if (drawn.as === 'side') shown = p
			}
			vm.open(p, opensAs?.(p))
			vm.swapOpen = morph
		})
	})
	// The row the address names, drawn by the app's page before the source has it (`openEarly`):
	// as the view opens pages, a full page or a side peek. A center peek and the modal wait for it.
	const early = $derived.by(() => {
		const p = pending
		// Only a row missing when the address named it; its arrival doesn't count here, or the page would
		// go for a moment before the open row takes its place.
		if (!openEarly || !page || !p || vm.opened || rowIn !== 'pane' || untrack(() => hasRow(vm.source, p))) return null
		const as = untrack(() => opensAs?.(p)) ?? openIn(vm.view)
		if (as === 'page' || (stacked && as !== 'center')) return { id: p, as: 'page' as const }
		return as === 'side' && paneOpen ? { id: p, as: 'side' as const } : null
	})
	const covered = $derived(asPage || early?.as === 'page')
	const paneRow = $derived(early?.as === 'side' ? early.id : shown)
	/** Closing a page drawn early: the address lets go of the row it was waiting for. */
	function dropEarly() {
		pending = null
		if (route) route.row = null
	}
	$effect(() => {
		if (!route) return
		const v = vm.opened
		untrack(() => {
			if (v) pending = null
			if (!pending && route.row !== v) route.row = v
		})
	})

	// What the view shows (sorts, group, filter, search) in the address too (flourish 106): an
	// address that says (a link, Back, a reload) sets the view; a change to the view writes it there.
	// The address is read first, so a link's query isn't written over by the view it lands on.
	$effect(() => {
		if (!route) return
		const q = route.query
		untrack(() => {
			if (q && route.here && q !== viewQuery(vm.view)) applyViewQuery(vm.view, q, vm.source.fields)
		})
	})
	$effect(() => {
		if (!route) return
		const q = viewQuery(vm.view)
		untrack(() => {
			if (route.here) route.query = q
		})
	})
	// Copy link to view (the view's menu): the view's address with what it shows, without the open row.
	$effect(() => {
		const r = route
		vm.linkOf = r ? () => `${location.origin}${location.pathname}${location.search}${r.hrefOf(null)}${r.query ? `?${r.query}` : ''}` : null
	})

	// A phone's stacked page is a history entry, so the browser's Back closes it. An address that
	// pushes has made one already; `history="none"` makes none.
	const ownEntry = $derived(stacked && asPage && historyMode !== 'none' && !(route && historyMode === 'push'))
	backLayer({ open: () => ownEntry, close: () => vm.close(), when: () => true })

	function row(id: string, as: OpenedRow['as']): OpenedRow {
		const index = vm.position(id)
		return {
			id,
			as,
			stacked: as === 'page' && stacked,
			index,
			count: vm.rowCount,
			close: () => (index < 0 && id === early?.id ? dropEarly() : vm.close()),
			prev: index > 0 ? () => vm.step(-1) : undefined,
			next: index >= 0 && index < vm.rowCount - 1 ? () => vm.step(1) : undefined,
			peek: openIn(vm.view) === 'center' ? 'center' : 'side',
			openAs: (to) => vm.open(id, to),
		}
	}

	/**
	 * The `OpenedRow` a page for row `id` gets here, for an app that draws the page itself
	 * (`rowIn="app"`): its place among the view's rows (`index` -1 when the view doesn't show it),
	 * previous and next (which open the row beside it in the view, as stepping does), `close` and
	 * `openAs`. Reactive: read it where it's drawn.
	 */
	export function openedRow(id: string, as: OpenedRow['as']): OpenedRow {
		const index = vm.position(id)
		const to = (by: 1 | -1) => () => (vm.opened === id ? vm.step(by) : vm.open(orderAt(vm.order, index + by) ?? '', as === 'modal' ? undefined : as))
		return {
			id,
			as,
			stacked: as === 'page' && stacked,
			index,
			count: vm.rowCount,
			close: () => (vm.opened === id ? vm.close() : undefined),
			prev: index > 0 ? to(-1) : undefined,
			next: index >= 0 && index < vm.rowCount - 1 ? to(1) : undefined,
			peek: openIn(vm.view) === 'center' ? 'center' : 'side',
			openAs: (as) => vm.open(id, as),
		}
	}

	/**
	 * Puts focus in the view (its table, list, gallery or board), quietly: for an app to call after the
	 * person goes to a view, so its keys work there at once. Waits for a layout that's still being drawn.
	 */
	export function focus() {
		void tick().then(() => {
			const r = vm.root
			if (r?.isConnected && !asPage) r.focus({ preventScroll: true })
		})
	}

	// A key pressed while focus is nowhere (the body, after the address or a link switched the view)
	// goes to the view, so ↓ then ⌘↵ work without a click first. Only moving keys: never one that
	// acts on something nobody picked. ← → stay the app's while a row is open (its step keys). With
	// several views on screen, the one that had focus last, else the first in reading order, takes
	// them (firstHost). A page in place of the view (`covered`) has no view to search or filter.
	// `/` puts the caret in the search (rule: an app never binds it), while focus is in this view or
	// nowhere; never from a text field, a menu or a dialog, where `/` is typed or means something else.
	// F opens the Filter panel's list of properties for a new rule (Linear's F), on the same terms,
	// but not while a table's selected value would take the key to start typing (as Sheets does).
	function slash(e: KeyboardEvent) {
		const filter = (e.key === 'f' || e.key === 'F') && !e.shiftKey
		if ((e.key !== '/' && !filter) || e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented || covered) return
		const t = e.target as HTMLElement | null
		const nowhere = t === document.body || t === document.documentElement
		if (!nowhere && !hostEl?.contains(t)) return
		if (nowhere && e.currentTarget !== window) return
		if (t && (t.isContentEditable || t.closest('input, textarea, select, [contenteditable], [role=menu], [role=dialog], [role=combobox], [role=listbox]'))) return
		if (nowhere && firstHost() !== hostEl) return
		if (filter && vm.layout === 'table' && vm.sel.focus && vm.canType(vm.sel.focus.field) && vm.field(vm.sel.focus.field)?.type !== 'checkbox') return
		e.preventDefault()
		if (filter) vm.askFilter()
		else vm.focusSearch()
	}

	// The rows either side of the open page (Previous and Next) are got ready once it has shown.
	$effect(() => {
		const open = vm.opened
		const tell = onrowintent
		if (!open || !tell) return
		const timer = setTimeout(() => {
			const order = untrack(() => vm.order)
			const at = order.indexOf(open)
			if (at < 0) return
			for (const id of [orderAt(order, at + 1), orderAt(order, at - 1)]) if (id) tell(id)
		}, 150)
		return () => clearTimeout(timer)
	})

	// On the host itself, so a key pressed in the view reaches `slash` before any window listener
	// (an app's own `/` for a list search): the view, where focus is, owns it.
	function keysFirst(node: HTMLElement) {
		node.addEventListener('keydown', slash)
		return () => node.removeEventListener('keydown', slash)
	}

	const STRAY = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End'])
	function stray(e: KeyboardEvent) {
		// Keys pressed in the view reach `slash` on the host itself (keysFirst).
		if (!strayKeys) return
		slash(e)
		if (e.defaultPrevented || e.altKey || !STRAY.has(e.key)) return
		if (e.target !== document.body && e.target !== document.documentElement) return
		if (vm.opened && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) return
		const r = vm.root
		if (!r?.isConnected || asPage || !vm.keys || !shows(r) || firstHost() !== hostEl) return
		r.focus({ preventScroll: true })
		if (vm.keys(e)) e.preventDefault()
	}

	/** Puts the caret in the view's search (the toolbar's field, or its folded button's panel): an app's `/`. */
	export function focusSearch() {
		vm.focusSearch()
	}
	/** Opens the next (1) or previous (-1) row of the view in place of the open one. */
	export function step(by: 1 | -1) {
		vm.step(by)
	}
	/** Whether there's a row to step to: for an app's step action's `enabled`. */
	export function canStep(by: 1 | -1) {
		if (!vm.opened) return false
		const at = vm.position(vm.opened)
		return at >= 0 && !!orderAt(vm.order, at + by)
	}
	/** Closes the open row. */
	export function close() {
		vm.close()
	}
	/**
	 * Starts renaming a row in place, as F2 does (selects it, brings it into view, caret in its
	 * title): for an app's own Rename command or menu item. False when there's nothing to type in.
	 */
	/** The view's model (its source, view and open row), for an app part drawn outside the host: a page layout's properties in the app's right pane. */
	export function model(): ViewModel {
		return vm
	}
	/** Adds a row as the view's New does (its scope's values in it, the caret in its title); its id. `rename: false` selects it without starting a rename, for an app that names it itself. */
	export function addRow({ rename = true }: { rename?: boolean } = {}): string | undefined {
		return vm.addRow(undefined, undefined, { rename })
	}
	export function rename(id: string): boolean {
		return vm.rename(id)
	}
	/** Opens Edit property on a property: beside its column's header when the view has one (an app's own menu or command). */
	export function editProperty(field: string, anchor?: HTMLElement | null) {
		vm.editProperty(field, anchor)
	}
	/** Delete property: at once with Undo where the source can undo it, else asks first (vm.deleteProperty). */
	export function deleteProperty(field: string) {
		vm.deleteProperty(field)
	}
	/**
	 * What's selected, for the app's actions: the selected rows, the row the keys are on, and the
	 * rows an action takes (`targets`). Reactive: read it in an action's `enabled` or a `$derived`.
	 */
	export function selection(): ViewSelection {
		return vm.selection
	}
	/**
	 * The view's own keys as actions for the app's registry, so the command palette lists them (and
	 * runs them) beside the app's: Select next and previous row (↓ ↑), Open (⌘↵), Delete (⌫), Row
	 * menu (⌘/), Search this view (/), Close page (Esc). The view still takes the keys itself
	 * (`browserKeys`), so registering them never runs one twice. `prefix` keeps ids apart with two
	 * views: `actions('journal', 'Journal')` gives `journal.open` under the Journal heading.
	 *
	 *   actions.register(...host.actions())   // after the host is bound: $effect(() => { if (host) … })
	 */
	export function actions(prefix = 'view', group = 'View'): Action[] {
		// A key the view would take, handed to its layout with focus put back in it first.
		const press = (key: string, mod = false) => () => {
			const r = vm.root
			if (!r?.isConnected || !vm.keys) return
			r.focus({ preventScroll: true })
			vm.keys(new KeyboardEvent('keydown', { key, metaKey: mod, bubbles: true, cancelable: true }))
		}
		const rows = () => vm.rows.length > 0
		const picked = () => vm.rows.filter((r) => vm.sel.isRow(r))
		const a = (id: string, label: string, keys: string[], run: () => void, more: Partial<Action> = {}): Action => ({ id: `${prefix}.${id}`, label, group, keys, browserKeys: true, run, ...more })
		return [
			a('next', `Select next ${vm.words.row}`, ['ArrowDown'], press('ArrowDown'), { enabled: rows, icon: 'lucide:arrow-down' }),
			a('previous', `Select previous ${vm.words.row}`, ['ArrowUp'], press('ArrowUp'), { enabled: rows, icon: 'lucide:arrow-up' }),
			a('open', `Open selected ${vm.words.row}`, ['Mod+Enter'], () => vm.cursor && vm.open(vm.cursor), { enabled: () => !!vm.cursor, icon: 'lucide:panel-right-open' }),
			a('delete', vm.deleteWords?.label ?? `Delete selected ${vm.words.rows}`, ['Delete', 'Backspace'], () => vm.removeRows(picked()), {
				enabled: () => vm.canRemove && picked().length > 0,
				labelNow: () => vm.deleteWords?.label ?? (picked().length > 1 ? `Delete ${picked().length} ${vm.words.rows}` : `Delete selected ${vm.words.row}`),
				icon: 'lucide:trash-2',
				noRecent: true,
			}),
			a('rowMenu', `Open ${vm.words.row} menu`, ['Mod+/'], press('/', true), { enabled: () => !!vm.cursor, icon: 'lucide:ellipsis' }),
			// A full page in place of the view has no view to search or filter: neither is offered.
			a('search', 'Search this view', ['/'], () => vm.focusSearch(), { enabled: () => !covered && vm.canSearch, icon: 'lucide:search' }),
			a('filter', 'Add a filter', ['F'], () => vm.askFilter(), { enabled: () => !covered, icon: 'lucide:list-filter' }),
			a('close', 'Close page', ['Escape'], () => vm.close(), { enabled: () => !!vm.opened, icon: 'lucide:x' }),
		]
	}
</script>

{#snippet start()}{#if onmenu && viewport.phone}<MenuButton onclick={onmenu} />{/if}{@render lead?.()}{/snippet}

<svelte:window onkeydown={stray} />

{#snippet rowPage(id: string, as: 'side' | 'center' | 'page')}
	{#if page}{@render page(row(id, as))}{:else}
		{#snippet partBody(notes: Snippet)}{@render pageParts?.body?.(id, notes)}{/snippet}
		{#snippet partMenu()}{@render pageParts?.menu?.(id)}{/snippet}
		{#snippet partTop()}{@render pageParts?.top?.(id)}{/snippet}
		{#snippet partBar()}{@render pageParts?.bar?.(id)}{/snippet}
		{#snippet partCrumbs()}{@render pageParts?.crumbs?.(id)}{/snippet}
		{@const ItemPage = rowPages.current?.ItemPage}
		{#if !ItemPage}<PageWait {vm} {id} {as} stacked={as !== 'side' && stacked} />{:else}
		<ItemPage
			{vm}
			{id}
			{as}
			stacked={as !== 'side' && stacked}
			{writing}
			body={pageParts?.body ? partBody : undefined}
			bodyFlows={pageParts?.bodyFlows?.(id) ?? false}
			bodyWide={pageParts?.bodyWide?.(id) ?? false}
			menu={pageParts?.menu ? partMenu : undefined}
			top={pageParts?.top ? partTop : undefined}
			listed={pageParts?.listed ? (fs) => pageParts.listed!(id, fs) : undefined}
			propertiesHere={pageParts?.propertiesHere?.(id) ?? true}
			barOver={pageParts?.bar ? partBar : undefined}
			crumbs={pageParts?.crumbs ? partCrumbs : undefined}
		/>
		{/if}
	{/if}
{/snippet}

<div class="dv-row" bind:this={hostEl} {@attach keysFirst} {@attach onrowintent && rowIntent(onrowintent)} data-view-host-root data-view-covered={covered || undefined} onfocusin={() => (lastHost = hostEl)} bind:clientWidth={width} data-stacked={stacked || undefined}>
	<div class="dv-host" data-testid="view-host">
		<!-- A page in place of the view hides the view rather than closing it, so it comes back as it was. -->
		<div class="dv-view" class:away={covered} inert={covered} {@attach searchMarks(() => vm.view.search)}>
			{#if header}<div class="dv-header" data-testid="view-header">{@render header()}</div>{/if}
			<ViewBody {vm} {views} lead={(onmenu && viewport.phone) || lead ? start : undefined} {end} {settingsButton} onnew={newHandler} {newLabel} {searchPlaceholder} {toolbar} {tabs} {sidebarToggle} {busy} {settingsDocked}>
				{#if failed && !vm.source.rows.length}<div class="dv-empty-state" data-testid="view-error" {@attach markScrolls()}>
						<EmptyState icon="lucide:cloud-off" title="Couldn't load these {vm.words.rows}" description={failed}>
							{#snippet actions()}{#if retry}<Button variant="outline" size="sm" onclick={retry} data-testid="view-retry">Retry</Button>{/if}{/snippet}
						</EmptyState>
					</div>
				{:else if firstLoad || skeleton.current}<LayoutSkeleton {vm} shown={skeleton.current} />{:else if empty && !vm.source.rows.length && !vm.empty && !vm.narrowed}<div class="dv-empty-state" data-testid="view-empty" {@attach markScrolls()}>{@render empty()}</div>{:else}{#if empty && vm.empty && !vm.source.rows.length}<div class="dv-empty-lead" data-testid="view-empty">{@render empty()}</div>{/if}{#key vm}<div class="dv-layouts" class:listed tabindex="-1" bind:this={layouts} bind:clientWidth={areaWidth}>
						<div class="dv-own" class:behind={listed} bind:this={own} style:width={frozen === null ? undefined : `${frozen}px`} inert={listed} aria-hidden={listed || undefined} bind:clientWidth={ownWidth}><Layout {vm} /></div>
						{#if listed}<Listed {vm} />{/if}
					</div>{/key}{/if}
				{#if failed && vm.source.rows.length}<ErrorLine error={failed} onretry={retry} />{:else if busy || progress}<SlowLine slow={isSlow} {progress} rows={vm.words.rows} />{/if}
				<span class="sr-only" role="status" data-testid="view-loaded-note">{loadedNote}</span>
			</ViewBody>
		</div>
		<!-- Not lazy: a delete's Undo (and ⌘Z) must never wait on a chunk. -->
		{#if !toaster}<Toaster toaster={ownToasts} undoKey label="View notifications" />{/if}
		<!-- The id is read again as the page closes, before this block is taken down: with the row gone
		     and nothing drawn early there is none, and reading one threw, so Back left the page open. -->
		{#if (asPage && vm.opened) || early?.as === 'page'}{@const id = vm.opened ?? early?.id}{#if id}<div class="dv-full" data-dv-page={pageKey}>{#key id}{@render rowPage(id, 'page')}{/key}</div>{/if}{/if}
	</div>
	{#if !stacked && rowIn === 'pane'}
		<!-- Its page going full page is drawn in full in the view's place at once, so the pane shuts at
		     once too: no empty pane sliding away while the page beside it reflows on every frame. -->
		<DockPane id={paneId} side="end" ease={!covered} defaultSize={pageWidth?.default ?? 420} min={pageWidth?.min ?? 320} max={pageWidth?.max ?? 720} room={viewMin} label="Page width" onclosed={letGo} bind:open={() => inPane || early?.as === 'side', (v) => (v ? (paneOpen = true) : early ? dropEarly() : vm.close())}>
			{#if paneRow}{@render rowPage(paneRow, 'side')}{/if}
		</DockPane>
	{/if}
	{#if peeks && dialogs}
		<dialogs.CenterPeek {vm} open={inCenter} {pageKey} container={inside}>
			{#snippet children(id)}{@render rowPage(id, 'center')}{/snippet}
		</dialogs.CenterPeek>
	{/if}
	{#if dialogs}<dialogs.ContextMenu {vm} />{/if}
	{#if formulaEditor}
		{@const editing = vm.formulaFor ? vm.field(vm.formulaFor) : undefined}
		{#if editing}{@render formulaEditor({ field: editing, close: () => (vm.formulaFor = null) })}{/if}
	{:else if dialogs}
		<dialogs.FormulaDialog {vm} container={inside} />
	{/if}
	{#if dialogs}
		<dialogs.PropertyPopover {vm} container={inside} />
		<dialogs.SortOnceDialog {vm} container={inside} />
	{/if}
	{#if Trash && vm.source.trashed}<Trash {vm} container={inside} />{/if}
	{#if rowIn === 'modal' && dialogs}
		{@const Dialog = dialogs.Dialog}
		<Dialog.Root open={inModal} onOpenChange={(o) => !o && vm.close()}>
			<Dialog.Content onEscapeKeydown={modalEsc.onEscapeKeydown} look="surface" size="lg" growCard={false} container={inside} class="dv-item-dialog" data-dv-page={pageKey} aria-label={modalShown ? vm.title(modalShown) || 'Untitled' : vm.words.Row} data-testid="item-dialog">
				<!-- The page inside hears an Escape first; this box tells the dialog whether it took one (parts/inner-escape). -->
				<div style="display: contents" {@attach modalEsc.attach}>
					{#if modalShown}{#if page}{@render page(row(modalShown, 'modal'))}{:else if rowPages.current}<rowPages.current.ItemDialog {vm} id={modalShown} data={rowData?.(modalShown)} />{:else}<PageWait {vm} id={modalShown} as="modal" />{/if}{/if}
				</div>
			</Dialog.Content>
		</Dialog.Root>
	{/if}
</div>

<style>
	.dv-row {
		display: flex;
		flex: 1;
		height: 100%;
		min-height: 0;
		min-width: 0;
	}
	.dv-host {
		position: relative;
		flex: 1;
		display: flex;
		flex-direction: column;
		height: 100%;
		min-height: 0;
		min-width: 0;
	}
	/* The views' own area (toolbar, layout, status line): a step below the page in dark themes, so
	   the sidebar and an open page beside it read lighter. Its sticky headers and gutters paint
	   --background, so they take the same colour. */
	/* The view's own layout, and the side peek's list over a table (ViewConfig.sidePeek). */
	.dv-layouts {
		position: relative;
		height: 100%;
		overflow: clip;
		/* focus-ok: it holds focus only until the list takes it, which draws the view's own ring */
		outline: none;
	}
	.dv-own {
		height: 100%;
	}
	/* Out of sight, out of the tab order and the accessibility tree, but laid out and scrolled as it was. */
	.dv-own.behind {
		position: absolute;
		inset-block: 0;
		inset-inline-start: 0;
		visibility: hidden;
	}
	.dv-view {
		--background: var(--color-parasol-view-bg);
		display: flex;
		flex-direction: column;
		flex: 1;
		min-height: 0;
		background: var(--background);
	}
	/* The app's header over the toolbar: its own content, never squeezed by the layout under it. */
	.dv-header {
		flex: none;
		min-width: 0;
	}
	.dv-view.away {
		visibility: hidden;
	}
	/* A page in place of the view (expanded, or stacked on a phone) is now the main surface: it takes
	   the views' base colour. Beside the view, in the pane, it keeps the lighter page colour. */
	.dv-full {
		--background: var(--color-parasol-view-bg);
		position: absolute;
		inset: 0;
		background: var(--background);
	}
	/* The dialog's parts lay themselves out (ItemDialog's columns), edge to edge. */
	/* The view's search, marked where its items show it (parts/search-marks): tinted as the editor's Find and a browser's find tint a match.
	   On the items only, whose text inherits it: on every element (`::highlight()` alone), Chromium
	   restyles an element's whole subtree whenever the element is restyled. */
	.dv-view :global([data-row-id]::highlight(parasol-search-match)) {
		background-color: color-mix(in oklab, var(--parasol-hue-yellow) 30%, transparent);
		color: inherit;
	}
	:global([data-slot='dialog-content'].dv-item-dialog) {
		gap: 0;
	}
	.dv-empty-state {
		display: flex;
		flex-direction: column;
		height: 100%;
		overflow: auto;
	}
	/* Above the layout's Add row, which takes the rest of the height. */
	:global(.dv-layout):has(> .dv-empty-lead) {
		display: flex;
		flex-direction: column;
	}
	.dv-empty-lead {
		flex: none;
	}
	.dv-empty-lead + .dv-layouts {
		flex: 1;
		min-height: 0;
	}
	/* No rubber band, only while it scrolls (markScrolls), as the layouts do. */
	.dv-empty-state:global([data-scrolls-y]) {
		overscroll-behavior-y: none;
	}
</style>
