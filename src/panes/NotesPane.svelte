<!--
  The second pane: the notes in the picked folder (or with the picked tag), newest first, each with
  its opening words and tags. A row drags onto a folder in the sidebar to move the note there, or
  up and down the list (a card among the gallery's) to put it in place (the list becomes Manual, as in Notion; Bookmarks keep
  their order in the bookmarks themselves). Under a folder's notes, its Attachments: the files that
  aren't notes, each opening in the note's place.
-->
<script lang="ts">
	import { EmptyState, ListHeader, ListPane, ListRow, ListSearch, ListToolbar, shellTooltip, type ShellTip } from '@parasolui/ui/desktop'
	import { searchNotes } from '../lib/workspace/note-search'
	import { listSearch, markRows } from '../lib/workspace/search-marks.svelte'
	import { tick } from 'svelte'
	import { InlineEdit } from '@parasolui/ui/inline-edit'
	import { Button } from '@parasolui/ui/button'
	import { ParasolIcon } from '@parasolui/ui/icon'
	import * as ContextMenu from '@parasolui/ui/context-menu'
	import type { ContextMenuOpen } from '@parasolui/ui/context-menu'
	import type { RowAction } from '@parasolui/ui/desktop'
	import * as DropdownMenu from '@parasolui/ui/dropdown-menu'
	import * as Popover from '@parasolui/ui/popover'
	import { TagPicker } from '@parasolui/ui/tag-picker'
	import { CellValue, SortPanel, dropSpot, fieldIcon } from '@parasolui/views'
	import { NoteSort } from '../lib/workspace/note-sort.svelte'
	import type { NoteTags } from '../lib/workspace/note-tags.svelte'
	import { EditableIcon } from '@parasolui/ui/icon-picker'
	import type { IconValue } from '@parasolui/ui/icon-value'
	import { folderIcon, icons, tileStyle } from '../lib/workspace/icons.svelte'
	import type { Note, Workspace } from '../lib/workspace/workspace.svelte'
	import { shortDate } from '../lib/dates'
	import { NOTE_DRAG } from './drag'
	import { bookmarks } from '../lib/workspace/bookmarks.svelte'
	import { dragFrom, dropLine, holdsTouch, liftGhost, LIFTED, type DropLine, type Ghost } from '@parasolui/ui/drag'
	import { PanelButton } from '@parasolui/ui/panel-button'
	import ViewOptions from './ViewOptions.svelte'
	import { cardLines, listLook, rowHeightOf, showsEmpty } from '../lib/workspace/list-look.svelte'
	import * as Dialog from '@parasolui/ui/dialog'
	import { copyAttachmentLink } from '../lib/editor/attachment-links'
	import { toaster } from '../toaster'
	import { HEADING_KEY, type Attachment, type Attachments, type ListItem } from '../lib/workspace/attachments.svelte'
	import AttachmentRow from './AttachmentRow.svelte'
	import type NotesGallery from './NotesGallery.svelte'
	import type NotesTable from './NotesTable.svelte'
	// Gallery and Table load when a folder first shows that way (their own chunks).
	const loadGallery = () => import('./NotesGallery.svelte')
	const loadTable = () => import('./NotesTable.svelte')

	let {
		ws,
		files,
		tags,
		newTip,
		cannew,
		onnew,
		onopen,
		onopennew,
		autoselect = true,
		ondelete,
		onmove,
		onduplicate,
		onrename,
		phone = false,
		onpick,
		list = $bindable(null),
	}: {
		ws: Workspace
		/** The shown folder's attachments, and the open one. */
		files: Attachments
		/** The notes' tags, set from a row's placeholder. */
		tags: NoteTags
		newTip: ShellTip
		/** New Note has somewhere to go (the folder shown, or the default one). */
		cannew: boolean
		onnew: () => void
		/** A row opened (↵ or a click); `fromKeys` from ↵. */
		onopen: (id: string, fromKeys: boolean) => void
		/** Open in New Tab: the row menu, ⌘-click (Ctrl-click), or a middle-click (`background`: the open tab stays). */
		onopennew?: (id: string, background: boolean) => void
		/** With no note open, the list opens its first. */
		autoselect?: boolean
		ondelete: (id: string) => void
		onmove: (id: string, folderId: string) => void
		/** Duplicate: a copy beside it, named as Finder names one ("Name copy"). */
		onduplicate: (id: string) => void
		/** Rename from the list (the menu, or F2): the new title. */
		onrename: (id: string, title: string) => void
		/** A phone (the shell’s stack): the header leads with Back to home. */
		phone?: boolean
		/** A row was picked (a tap, a click, the keys): on a phone that opens its screen. */
		onpick?: (id: string) => void
		list?: ListPane<ListItem> | null
	} = $props()

	const folder = $derived(ws.folders.find((f) => f.id === ws.folder) ?? null)
	const tag = $derived(ws.tags.find((t) => t.id === ws.tag) ?? null)
	// Search this folder's (or tag's) notes by title, tags and text; a match's line stands in for the opening words.
	let searching = $state(false)
	let query = $state('')
	let searchInput = $state<HTMLInputElement | null>(null)
	const found = $derived(query.trim() ? searchNotes(ws.shown(), (id) => ws.linesOf(id), query, Infinity) : null)
	const excerpts = $derived(new Map(found?.map((f) => [f.note.id, f.excerpt])))
	// The open note marks what the list searches for (search-marks), and the rows mark it too.
	$effect(() => {
		listSearch.query = query
		return () => void (listSearch.query = '')
	})
	// Each folder's (and tag's) own sort, set with the views' Sort panel.
	const sorter = new NoteSort()
	$effect.pre(() => sorter.show(ws.special ? ws.special : ws.tag ? `tag:${ws.tag}` : ws.folder))
	$effect(() => {
		void JSON.stringify(sorter.vm.view.sorts)
		sorter.keep()
	})
	// Bookmarks in Manual keep the bookmarks' own order.
	const notes = $derived(found ? found.map((f) => f.note) : ws.special === 'bookmarks' && sorter.manual ? ws.shown() : sorter.sort(ws.shown()))
	// The folder's attachments under its notes, after a heading (searching: those whose name matches).
	const shownFiles = $derived(query.trim() ? files.items.filter((a) => a.name.toLowerCase().includes(query.trim().toLowerCase())) : files.items)
	const items = $derived<ListItem[]>([...notes.map((n) => ({ key: n.id, note: n })), ...(shownFiles.length ? [{ key: HEADING_KEY }, ...shownFiles.map((f) => ({ key: f.id, file: f }))] : [])])
	const selectedKey = $derived(files.open ?? ws.note)
	/** A row picked (a click, the keys): a note or an attachment opens in the active tab (the list's heading is never picked). */
	function select(id: string | null) {
		if (id && files.has(id)) files.pick(id)
		else ws.note = id
		if (id) onpick?.(id)
	}
	async function toggleSearch() {
		searching = !searching
		if (!searching) query = ''
		else {
			await tick()
			searchInput?.focus()
		}
	}
	// A new folder or tag starts unsearched.
	$effect(() => {
		void ws.folder
		void ws.tag
		void ws.special
		searching = false
		query = ''
	})
	/** The header's icon: the tag's, or the folder's (a plain folder when it has none of its own). */
	const SPECIAL = { all: { title: 'All Notes', icon: 'lucide:files' }, bookmarks: { title: 'Bookmarks', icon: 'lucide:bookmark' } } as const
	const special = $derived(ws.special ? SPECIAL[ws.special] : null)
	const headIcon = $derived<IconValue | null>(special ? { type: 'icon', name: special.icon } : tag ? icons.tag(tag.id) : folder ? folderIcon(ws, folder) : null)
	const headTitle = $derived(special ? special.title : tag ? tag.label : (folder?.name ?? 'Notes'))
	/** Where the list's search and sort say they look. */
	const look = $derived(listLook.current)
	/** A phone's row: two lines (the title, then the date and the opening words), whatever View Options says of a wider list's cards. */
	const phoneRow = $derived(rowHeightOf({ ...look, preview: 0, wrapTitles: false, dateAbove: false }))
	/** The date a phone's row shows is the one the list is sorted by: Created, else Modified. */
	const byCreated = $derived(sorter.vm.view.sorts[0]?.field === 'created')
	const scope = $derived(special ? special.title : tag ? `notes tagged ${tag.label}` : (folder?.name ?? 'notes'))
	function setHeadIcon(icon: IconValue | null) {
		if (tag) icons.setTag(tag.id, icon)
		else if (folder) icons.setFolder(folder.id, icon)
	}
	const locked = $derived(!!folder && !ws.roots.find((r) => r.id === folder.root)?.fs)
	let menuFor = $state<unknown>()
	const target = $derived(ws.notes.find((n) => n.id === menuFor))
	const targetFile = $derived(typeof menuFor === 'string' && files.has(menuFor) ? files.get(menuFor) : null)
	/** Copy Link: pasted into a note, the attachment shows there too. */
	async function copyLink(a: Attachment) {
		try {
			await copyAttachmentLink(a)
			toaster.success('Link copied')
		} catch (e) {
			toaster.error(`Couldn’t copy the link: ${(e as Error).message}`)
		}
	}
	/** The attachment asked about before it's deleted. */
	let deleting = $state<Attachment | null>(null)
	let deleteError = $state<string | null>(null)
	async function deleteFile() {
		const a = deleting
		if (!a) return
		try {
			await files.remove(a.id)
			deleting = null
		} catch (e) {
			deleteError = (e as Error).message
		}
	}
	/** Folders a note can move to: the others in its own opened folder (moving between roots isn't supported). */
	const movesFor = (n: Note) => ws.folders.filter((f) => f.root === n.root && f.id !== n.folder)
	const placeOf = (id: string) => ws.pathTo(id).map((f) => f.name).join(' › ')

	function dragStart(e: DragEvent, n: Note): void {
		// A touch drags with a long press (touchPress), not the browser's drag and drop.
		if (pressType === 'touch') {
			e.preventDefault()
			return
		}
		if (!e.dataTransfer) return
		e.dataTransfer.setData(NOTE_DRAG, n.id)
		e.dataTransfer.setData('text/plain', n.title)
		e.dataTransfer.effectAllowed = 'move'
		dragging = n.id
	}

	// ---- Dragging a note up or down the list (or among the gallery's cards) puts it in place (not while searching).
	let dragging = $state<string | null>(null)
	let line: DropLine | null = null
	/** Where the dragged note would land: before this note, or at the end (null). */
	let landing: { before: string | null } | null = null
	const rowsShown = (box: HTMLElement) => [...box.querySelectorAll<HTMLElement>('[data-note-id]')]
	/** Where note `id`, held at (x, y) over the list, would land: sets `landing` and shows the line. False where it can't land. */
	function landAt(box: HTMLElement, x: number, y: number, id: string): boolean {
		if (look.layout === 'table' || found) return false
		// In the gallery, the views' grid drop: the card it goes before (by x and y), and a line between cards.
		if (look.layout === 'gallery') {
			const spot = dropSpot(box, x, y, 'grid', [id])
			if (!spot) return false
			landing = { before: spot.before }
			line ??= dropLine(box, box)
			line.show(spot.line)
			return true
		}
		const rows = rowsShown(box).filter((r) => r.dataset.noteId !== id)
		if (!rows.length) return false
		const at = rows.findIndex((r) => {
			const b = r.getBoundingClientRect()
			return y < b.top + b.height / 2
		})
		const last = at === -1
		const row = rows[last ? rows.length - 1 : at]
		const b = row.getBoundingClientRect()
		// Past the last row shown: after it (the end, unless more rows are scrolled out of view below).
		const after = last ? notes[notes.findIndex((n) => n.id === row.dataset.noteId) + 1]?.id : undefined
		landing = { before: last ? (after && after !== id ? after : null) : row.dataset.noteId! }
		line ??= dropLine(box, box)
		line.show({ x: b.left, y: (last ? b.bottom : b.top) - 1, w: b.width, h: 2 })
		return true
	}
	function overList(e: DragEvent) {
		if (!dragging || !e.dataTransfer?.types.includes(NOTE_DRAG)) return
		if (!landAt(e.currentTarget as HTMLElement, e.clientX, e.clientY, dragging)) return
		e.preventDefault()
		e.dataTransfer.dropEffect = 'move'
	}
	function leaveList(e: DragEvent) {
		const box = e.currentTarget as HTMLElement
		if (e.relatedTarget instanceof Node && box.contains(e.relatedTarget)) return
		line?.remove()
		line = null
		landing = null
	}
	function dropOnList(e: DragEvent) {
		const id = dragging
		// In the gallery, where it's let go (a drop can come before the last dragover's spot caught up).
		if (look.layout === 'gallery' && id && !found) {
			const spot = dropSpot(e.currentTarget as HTMLElement, e.clientX, e.clientY, 'grid', [id])
			if (spot && landing) landing = { before: spot.before }
		}
		const to = landing
		endDrag()
		if (!id || !to) return
		e.preventDefault()
		land(id, to)
	}
	/** Puts note `id` where it landed in the list. */
	function land(id: string, to: { before: string | null }) {
		const ids = notes.map((n) => n.id).filter((x) => x !== id)
		const at = to.before ? ids.indexOf(to.before) : ids.length
		ids.splice(at < 0 ? ids.length : at, 0, id)
		// A sorted list asks first: a drag puts its notes in your own order, which ends the sort.
		if (sorter.manual) place(ids)
		else unsort = { ids, by: sorter.vm.view.sorts.map((r) => sorter.vm.field(r.field)?.name ?? r.field) }
	}
	/** A drop on a sorted list, waiting on "Remove Sort?": the order it would make, and what it's sorted by. */
	let unsort = $state<{ ids: string[]; by: string[] } | null>(null)
	function place(ids: string[]) {
		sorter.place(ids)
		if (ws.special === 'bookmarks') bookmarks.order(ids)
	}
	function endDrag() {
		dragging = null
		landing = null
		line?.remove()
		line = null
	}

	// ---- On a touch screen: hold a note still a moment, then move it (the kit's `dragFrom` with
	// `hold`). Held and let go, it's the note's menu (a long press); moved, the menu goes and the note
	// drags: up and down the list to put it in place, or onto a folder in the sidebar to move it there.
	// A swipe still scrolls. The mouse keeps the browser's drag and drop above.
	let pressType = ''
	let menuOpen = $state(false)
	function scrollerOf(el: HTMLElement): HTMLElement | null {
		for (let p = el.parentElement; p; p = p.parentElement) if (/auto|scroll/.test(getComputedStyle(p).overflowY)) return p
		return null
	}
	/** The sidebar row under a held note that can take it: a folder of its own opened folder, or Bookmarks. */
	function folderAt(over: Element | null, id: string): HTMLElement | null {
		const row = over?.closest<HTMLElement>('[data-tree-node]')
		const node = row?.dataset.treeNode
		if (!row || !node) return null
		if (node === 'special:bookmarks') return row
		const n = ws.notes.find((x) => x.id === id)
		return n && movesFor(n).some((f) => f.id === node) ? row : null
	}
	function touchPress(e: PointerEvent) {
		if (e.pointerType !== 'touch' || e.button !== 0) return
		const t = e.target as Element
		if (t.closest('button, input, .parasol-list-row-action')) return
		const el = t.closest<HTMLElement>('[data-note-id]')
		const id = el?.dataset.noteId
		const box = e.currentTarget as HTMLElement
		if (!el || !id) return
		let ghost: Ghost | null = null
		let folder: HTMLElement | null = null
		const mark = (f: HTMLElement | null) => {
			if (folder === f) return
			folder?.removeAttribute('data-drop-inside')
			folder = f
			folder?.setAttribute('data-drop-inside', '')
		}
		const unland = () => {
			landing = null
			line?.hide()
		}
		dragFrom(e, {
			// The long press opened the note's menu (its ContextMenu.Trigger); moving on closes it.
			hold: () => () => (menuOpen = false),
			scroller: scrollerOf(el),
			start: () => {
				dragging = id
				ghost = liftGhost([el], e, { strip: ['data-note-id'] })
				el.classList.add(LIFTED)
			},
			move: (ev) => {
				ghost?.move(ev)
				const over = document.elementFromPoint(ev.clientX, ev.clientY)
				if (over && box.contains(over)) {
					mark(null)
					if (!landAt(box, ev.clientX, ev.clientY, id)) unland()
					return
				}
				unland()
				mark(folderAt(over, id))
			},
			end: (dragged, _ev, cancelled) => {
				const to = landing
				const into = folder?.dataset.treeNode
				mark(null)
				el.classList.remove(LIFTED)
				endDrag()
				const moves = dragged && !cancelled && (!!into || !!to)
				ghost?.drop(moves && !into ? () => box.querySelector<HTMLElement>(`[data-note-id="${CSS.escape(id)}"]`) : 'start')
				if (!moves) return
				if (into === 'special:bookmarks') {
					if (!bookmarks.has(id)) bookmarks.toggle(id)
				} else if (into) onmove(id, into)
				else if (to) land(id, to)
			},
		})
	}
	// A row's Tags placeholder opens the views' chip picker under it.
	let tagsFor = $state<string | null>(null)
	let tagsAt = $state<HTMLElement | null>(null)
	function pickTags(e: MouseEvent, id: string) {
		e.stopPropagation()
		const b = e.currentTarget as HTMLElement
		tagsAt = b.parentElement ?? b
		tagsFor = id
	}
	function closeTags() {
		tagsFor = null
		list?.focus()
	}

	// A row's ⋯ (on hover, as a folder's): opens the same menu as a right-click, under the ⋯.
	let pressedAction: HTMLElement | null = null
	let menuAt = $state<ContextMenuOpen | null>(null)
	const rowActions = ({ note: n, file: f }: ListItem): RowAction[] => {
		const id = n?.id ?? f?.id
		return id ? [{ id: 'menu', label: n ? 'Note menu' : 'Attachment menu', icon: 'lucide:ellipsis', run: () => pressedAction && (menuAt = { at: pressedAction, value: id, opener: pressedAction }) }] : []
	}

	// Gallery and Table (View Options' Layout): the app focuses `list`, and the search field's keys go to it.
	let other = $state<NotesGallery | NotesTable | null>(null)
	$effect(() => {
		if (look.layout !== 'list' && other) list = other as unknown as ListPane<ListItem>
	})

	let entering = false
	let lastDelete = -Infinity
	function enterKey(e: KeyboardEvent) {
		if (e.key !== 'Enter') return
		entering = true
		setTimeout(() => (entering = false))
	}
	/** ⌘-click (Ctrl-click) on a row: Open in New Tab, before the list picks the row. A middle-click opens it behind. */
	const rowOf = (e: MouseEvent) => {
		const t = e.target as Element
		if (t.closest('.parasol-list-row-action')) return null
		const row = t.closest<HTMLElement>('[data-note-id], [data-file-id]')
		return row?.dataset.noteId ?? row?.dataset.fileId ?? null
	}
	function newTabClick(e: MouseEvent) {
		if (!onopennew || !(e.metaKey || e.ctrlKey) || e.button !== 0) return
		const id = rowOf(e)
		if (!id) return
		e.preventDefault()
		e.stopPropagation()
		onopennew(id, false)
	}
	function middleClick(e: MouseEvent) {
		if (!onopennew || e.button !== 1) return
		const id = rowOf(e)
		if (!id) return
		e.preventDefault()
		onopennew(id, true)
	}
	const writable = (id: string) => !!ws.rootOf(id)?.fs
	/** The note whose title is being typed in its row (Rename, F2). */
	let renaming = $state<string | null>(null)
	async function renamed(id: string, text: string | null) {
		renaming = null
		const t = text?.trim()
		if (t && t !== ws.notes.find((n) => n.id === id)?.title) onrename(id, t)
		await tick()
		document.querySelector<HTMLElement>(`[data-note-id="${CSS.escape(id)}"]`)?.closest<HTMLElement>('[tabindex]')?.focus()
	}
	function keys(e: KeyboardEvent) {
		if ((e.target as HTMLElement).closest('input, textarea, [contenteditable="true"]') || e.metaKey || e.ctrlKey || e.altKey) return
		if (e.key === 'F2' && ws.note && writable(ws.note)) {
			e.preventDefault()
			renaming = ws.note
			return
		}
		if ((e.key === 'Backspace' || e.key === 'Delete') && ws.note) {
			e.preventDefault()
			// One note per press: a held key, or a press just after one (the next note is picked by
			// then), trashes nothing more.
			if (e.repeat || performance.now() - lastDelete < 600) return
			lastDelete = performance.now()
			ondelete(ws.note)
		}
	}
</script>

{#snippet noNotes()}
	{#if locked}
		<EmptyState icon="lucide:lock" title="Waiting for access" description="Click the folder in the sidebar to let Parasol Writer edit it." />
	{:else}
		{#if query.trim()}<EmptyState icon="lucide:search" title="No matches" description="No note here has “{query.trim()}” in it." />{:else}<EmptyState icon="lucide:file-text" title={ws.special === 'bookmarks' ? 'No bookmarks' : 'No notes'} description={ws.special === 'bookmarks' ? 'Bookmark a note from its bar, or drag one here.' : tag ? undefined : 'Make one with New Note.'} />{/if}
	{/if}
{/snippet}

{#snippet tools(icons: boolean)}
	<!-- With sorts, the count and the primary color, as a database's Sort button (no sorts is Manual). -->
	<PanelButton icon="lucide:arrow-down-up" label="Sort" count={sorter.vm.view.sorts.length} countText={(n) => (n === 1 ? '1 sort' : `${n} sorts`)} labels={icons ? 'hide' : 'show'} align={phone ? 'end' : 'start'} class="w-80" data-testid="sort-notes">
		<SortPanel vm={sorter.vm} />
	</PanelButton>
	<PanelButton icon="lucide:sliders-horizontal" label="View Options" labels={icons ? 'hide' : 'show'} align={phone ? 'end' : 'start'} class="w-72" data-testid="view-options">
		<ViewOptions />
	</PanelButton>
{/snippet}
{#snippet search()}
	<Button variant="ghost" size="icon-sm" aria-label="Search Notes" aria-pressed={searching} onclick={toggleSearch} data-testid="search-notes" {@attach shellTooltip({ text: special ? `Search ${special.title}` : tag ? 'Search this tag’s notes' : 'Search this folder' })}>
		<ParasolIcon name="lucide:search" class="size-4" />
	</Button>
{/snippet}

<section class="pw-notes flex h-full min-h-0 min-w-0 flex-1 flex-col" data-layout={look.layout} data-phone={phone || undefined} aria-label="Notes">
	<ListHeader title={headTitle} count={special || tag || folder ? String(notes.length + shownFiles.length) : undefined} sidebarToggle={phone}>
		{#snippet leading()}
			{#if headIcon && special}
				<span class="pw-header-icon" style={tileStyle(headIcon)}><span class="pw-header-fixed"><ParasolIcon name={special.icon} class="size-4" /></span></span>
			{:else if headIcon}
				<span class="pw-header-icon" style={tileStyle(headIcon)}>
					<EditableIcon value={headIcon} label={tag ? 'Tag icon' : 'Folder icon'} tip="Change Icon" backgrounds onchange={setHeadIcon} data-testid="header-icon" />
				</span>
			{/if}
		{/snippet}
		{#snippet actions()}
			<!-- A phone: the list's tools are in its header, as icons, so the notes start a row higher. -->
			{#if phone}{@render tools(true)}{@render search()}{/if}
			<Button size="icon-sm" aria-label="New Note" disabled={!cannew} onclick={onnew} data-testid="new-note" {@attach shellTooltip(newTip)}>
				<ParasolIcon name="lucide:plus" class="size-4" />
			</Button>
		{/snippet}
	</ListHeader>
	{#if !phone}
	<!-- The list's tools on a line of their own under its name, so a long folder name still shows. -->
	<ListToolbar label="Notes tools">
		{#snippet children(step)}{@render tools(step >= 2)}{/snippet}
		{#snippet end()}{@render search()}{/snippet}
	</ListToolbar>
	{/if}
	{#if searching}
		<ListSearch bind:value={query} bind:input={searchInput} list={(look.layout === 'list' ? list : other) ?? undefined} listId="pw-notes" activeIndex={items.findIndex((i) => i.key === selectedKey)} label="Search notes" placeholder={`Search ${scope}`} shortcut={null} />
	{/if}
	<ContextMenu.Root bind:value={menuFor} bind:open={menuOpen}>
		<!-- svelte-ignore a11y_no_static_element_interactions -->
		<div class="flex min-h-0 flex-1 flex-col" {@attach holdsTouch} {@attach markRows(() => query)} onpointerdown={touchPress} ondragover={overList} ondragleave={leaveList} ondrop={dropOnList} onkeydowncapture={enterKey} onkeydown={keys} onclickcapture={newTabClick} onauxclick={middleClick} onmousedown={(e) => e.button === 1 && rowOf(e) && e.preventDefault()} onpointerdowncapture={(e) => ((pressType = e.pointerType), (pressedAction = (e.target as Element).closest<HTMLElement>('.parasol-list-row-action')))}>
			{#if look.layout === 'gallery'}
				{#await loadGallery() then { default: NotesGallery }}<NotesGallery bind:this={other} {notes} {files} {shownFiles} {tags} look={look.gallery} selected={selectedKey} {excerpts} {placeOf} showPlace={!!(tag || special)} autoselect={autoselect && selectedKey === null} loading={!ws.ready} onselect={select} onopen={(id) => onopen(id, entering)} onmenu={(at) => (menuAt = at)} ondragstart={dragStart} ondragend={endDrag} empty={noNotes} />{/await}
			{:else if look.layout === 'table'}
				{#await loadTable() then { default: NotesTable }}<NotesTable bind:this={other} {notes} {shownFiles} {tags} {sorter} look={look.table} selected={selectedKey} {placeOf} showPlace={!!(tag || special)} autoselect={autoselect && selectedKey === null} loading={!ws.ready} onselect={select} onopen={(id) => onopen(id, entering)} onmenu={(at) => (menuAt = at)} ondragstart={dragStart} ondragend={endDrag} empty={noNotes} />{/await}
			{:else}
			<!-- It opens the first note only when none is open: another folder leaves the open note open. -->
			<ListPane bind:this={list} {items} key={(i) => i.key} listId="pw-notes" {query} bind:selected={() => selectedKey, select} label="Notes" heading={(i) => (i.key === HEADING_KEY ? 'Attachments' : null)} headingHeight="calc(var(--parasol-space-5) + var(--parasol-leading-caption) + var(--parasol-space-2))" rowHeight={phone ? phoneRow : rowHeightOf(look, !!query.trim())} actions={rowActions} loading={!ws.ready} autoSelect={autoselect && selectedKey === null} onopen={(i) => (i.note ? onopen(i.note.id, entering) : i.file && onpick?.(i.file.id))}>
				{#snippet row(item)}
					{#if item.file}
						{@const f = item.file}
						<ContextMenu.Trigger value={f.id}>
							{#snippet child({ props })}
								<div {...props} class="flex h-full w-full min-w-0 flex-1"><AttachmentRow {files} file={f} {look} /></div>
							{/snippet}
						</ContextMenu.Trigger>
					{:else if item.note}
					{@const n = item.note}
					<ContextMenu.Trigger value={n.id}>
						{#snippet child({ props })}
							{@const excerpt = excerpts.get(n.id)}
							{@const hasTags = !tag && !special && n.tags.length > 0}
							{@const sub = tag || special || hasTags || showsEmpty(look)}
							{#snippet tagsLine()}
								<span class="pw-tags">
									{#if tag || special}
										<span class="pw-place">{placeOf(n.folder)}</span>
									{:else if hasTags}
										<CellValue field={tags.field} value={tags.of(n.id)} />
									{:else}
										<!-- Out of the tab order, as a list row's values are: the row is one stop (Note Info sets tags from the keys). -->
										<Button variant="ghost" size="xs" class="pw-tags-placeholder" tabindex={-1} aria-label="Set Tags" onclick={(e: MouseEvent) => pickTags(e, n.id)} data-testid="tags-placeholder">
											<ParasolIcon name={fieldIcon(tags.field)} class="size-3.5 shrink-0" />Tags
										</Button>
									{/if}
								</span>
							{/snippet}
							{#if renaming === n.id}
								<div class="flex h-full w-full min-w-0 flex-1 items-center px-2">
									<InlineEdit editing value={n.title} label="Note title" placeholder="Untitled" fieldClass="m-0 h-8 w-full px-2 py-0" oncommit={(text) => renamed(n.id, text)} oncancel={() => renamed(n.id, null)} data-testid="note-rename" />
								</div>
							{:else}
							<div {...props} class="pw-note-row flex h-full w-full min-w-0 flex-1" draggable="true" ondragstart={(e) => dragStart(e, n)} ondragend={endDrag} data-note-id={n.id} data-testid="note">
								{#if phone}
								<!-- A phone: the title, then one line: the date the list is sorted by and the note's opening words (searching, where it matched). -->
								{@const at = byCreated ? n.created : n.modified}
								{@const words = excerpt ?? n.snippet}
								<ListRow title={n.title || 'Untitled'}>
									{#snippet sub()}<span class="pw-phone-line" data-testid="note-line">{#if at}<span class="pw-phone-date">{shortDate(at)}</span>{/if}{#if at && words}{' '}{/if}{words}</span>{/snippet}
								</ListRow>
								{:else}
								<!-- A card (View Options): the date, the title (up to two lines), then the note's opening words in the room its tags leave. -->
								<ListRow title={n.title || 'Untitled'} meta={n.modified ? shortDate(n.modified) : ''} metaAbove={look.dateAbove} titleLines={look.wrapTitles ? 2 : 1} preview={look.preview || excerpt ? (excerpt ?? n.snippet) : undefined} lines={look.preview ? cardLines(look) : undefined} sub={sub ? tagsLine : undefined}>
								</ListRow>
								{/if}
							</div>
							{/if}
						{/snippet}
					</ContextMenu.Trigger>
					{/if}
				{/snippet}
				{#snippet empty()}{@render noNotes()}{/snippet}
			</ListPane>
			{/if}
		</div>
		<ContextMenu.Open at={menuAt} />
		<ContextMenu.Content class="min-w-48" data-testid="note-menu">
			{#if target}
				{@const moves = movesFor(target)}
				{#if onopennew}
					<DropdownMenu.Item onSelect={() => onopennew(target.id, false)} data-testid="note-menu-new-tab"><ParasolIcon name="lucide:app-window" />Open in New Tab</DropdownMenu.Item>
					<DropdownMenu.Separator />
				{/if}
				<DropdownMenu.Item onSelect={() => bookmarks.toggle(target.id)} data-testid="note-menu-bookmark"><ParasolIcon name={bookmarks.has(target.id) ? 'lucide:bookmark-minus' : 'lucide:bookmark'} />{bookmarks.has(target.id) ? 'Remove Bookmark' : 'Bookmark'}</DropdownMenu.Item>
				<DropdownMenu.Item disabled={!writable(target.id)} onSelect={() => (renaming = target.id)} data-testid="note-menu-rename"><ParasolIcon name="lucide:pencil" />Rename<DropdownMenu.Shortcut keys="F2" /></DropdownMenu.Item>
				<DropdownMenu.Item disabled={!writable(target.id)} onSelect={() => onduplicate(target.id)} data-testid="note-menu-duplicate"><ParasolIcon name="lucide:copy" />Duplicate</DropdownMenu.Item>
				<DropdownMenu.Separator />
				<DropdownMenu.Sub>
					<DropdownMenu.SubTrigger disabled={!moves.length}><ParasolIcon name="lucide:folder-input" />Move to</DropdownMenu.SubTrigger>
					<DropdownMenu.SubContent class="min-w-48">
						{#each moves as f (f.id)}
							<DropdownMenu.Item onSelect={() => onmove(target.id, f.id)}><ParasolIcon name="lucide:folder" /><DropdownMenu.ItemText text={placeOf(f.id)} /></DropdownMenu.Item>
						{/each}
					</DropdownMenu.SubContent>
				</DropdownMenu.Sub>
				<DropdownMenu.Separator />
				<DropdownMenu.Item onSelect={() => ondelete(target.id)} data-testid="note-menu-delete"><ParasolIcon name="lucide:trash-2" />Move to Trash</DropdownMenu.Item>
			{:else if targetFile}
				{@const f = targetFile}
				{#if onopennew}
					<DropdownMenu.Item onSelect={() => onopennew(f.id, false)} data-testid="file-menu-new-tab"><ParasolIcon name="lucide:app-window" />Open in New Tab</DropdownMenu.Item>
				{/if}
				<DropdownMenu.Item onSelect={() => void copyLink(f)} data-testid="file-menu-copy-link"><ParasolIcon name="lucide:link" />Copy Link</DropdownMenu.Item>
				<DropdownMenu.Item onSelect={() => void files.download(f.id)} data-testid="file-menu-download"><ParasolIcon name="lucide:download" />Download</DropdownMenu.Item>
				<DropdownMenu.Separator />
				<DropdownMenu.Item variant="destructive" onSelect={() => ((deleteError = null), (deleting = f))} data-testid="file-menu-delete"><ParasolIcon name="lucide:trash-2" />Delete…</DropdownMenu.Item>
			{/if}
		</ContextMenu.Content>
	</ContextMenu.Root>
	<Dialog.Root bind:open={() => !!deleting, (v) => !v && (deleting = null)}>
		<Dialog.Content placement="card" variant="confirm" showCloseButton={false} growCard={false} data-testid="file-delete-confirm">
			<Dialog.Title>Delete “{deleting?.name}”?</Dialog.Title>
			<Dialog.Description>{deleteError ?? 'It’s deleted from its folder on this device. This can’t be undone.'}</Dialog.Description>
			<Dialog.Footer>
				<Button variant="outline" onclick={() => (deleting = null)}>Cancel</Button>
				<Dialog.Action destructive onclick={() => void deleteFile()} data-testid="file-delete-go">Delete</Dialog.Action>
			</Dialog.Footer>
		</Dialog.Content>
	</Dialog.Root>
	<Popover.Root bind:open={() => !!tagsFor, (v) => !v && (tagsFor = null)}>
		<Popover.Content customAnchor={tagsAt} side="bottom" align="start" class="w-64 p-0" aria-label="Tags" data-testid="tags-picker">
			{#if tagsFor}
				{@const id = tagsFor}
				<TagPicker
					options={tags.field.options ?? []}
					value={tags.of(id)}
					multiple
					label="Tags options"
					autofocus
					onchange={(ids) => tags.set(id, ids)}
					oncreate={(name) => tags.add(id, name)}
					onclose={(why) => why !== 'blur' && closeTags()}
				/>
			{/if}
		</Popover.Content>
	</Popover.Root>
</section>

<Dialog.Root bind:open={() => !!unsort, (v) => !v && (unsort = null)}>
	<Dialog.Content placement="card" variant="confirm" showCloseButton={false} growCard={false} data-testid="unsort-confirm">
		<Dialog.Title>Remove the sort?</Dialog.Title>
		<Dialog.Description>
			“{headTitle}” is sorted by {unsort?.by.join(', then ')}. To put the note where you dropped it, its notes go in your own order instead (Manual).
		</Dialog.Description>
		<Dialog.Footer>
			<Button variant="outline" onclick={() => (unsort = null)}>Cancel</Button>
			<Dialog.Action
				onclick={() => {
					const ids = unsort?.ids
					unsort = null
					if (ids) place(ids)
				}}
				data-testid="unsort-confirm-go">Remove Sort</Dialog.Action
			>
		</Dialog.Footer>
	</Dialog.Content>
</Dialog.Root>

<style>
	/* The typed words in the rows while searching: the editor's find highlight (search-marks). */
	:global(::highlight(pw-search)) {
		background-color: color-mix(in oklab, var(--parasol-hue-yellow) 30%, transparent);
	}
	/* The list sits closer to the pane's sides than the kit's default inset: the rule under the
	   header (and the side pane's under its tabs) marks the top, so the sides need less room to set
	   the rows off, and the header's start comes nearer the gap above it. */
	.pw-notes {
		--parasol-list-edge: var(--parasol-space-2);
		/* The header's and the toolbar's end lines up with the rows' (ListPane's own end edge, which
		   leaves the scroll bar room), so New Note's box ends where the rows and cards do. */
		--parasol-list-edge-end: max(var(--parasol-list-edge), calc(var(--parasol-scrollbar-gutter) + 0.25rem));
	}
	/* The gallery's and the table's own side padding. */
	.pw-notes:is([data-layout='gallery'], [data-layout='table']) {
		--parasol-list-edge-end: var(--parasol-space-3);
	}
	/* A row's ⋯: over its time at the top right, while the pointer is on the row or its menu is open. */
	.pw-notes :global(.parasol-list-row) {
		position: relative;
	}
	.pw-notes :global(.parasol-list-row-actions) {
		position: absolute;
		top: var(--parasol-space-2);
		inset-inline-end: var(--parasol-space-2);
		margin: 0;
		opacity: 0;
	}
	/* In its place, the time steps aside. */
	.pw-notes :global(.parasol-list-row:is(:hover, :focus-within, :has([data-state='open'])) .parasol-list-row-actions) {
		opacity: 1;
	}
	.pw-notes :global(.parasol-list-row:is(:hover, :focus-within, :has([data-state='open'])) .parasol-list-item-meta:not([data-above])) {
		visibility: hidden;
	}
	/* A row reads top down, as a card does. */
	.pw-note-row {
		align-items: flex-start;
		padding-block-start: var(--parasol-space-2);
	}
	/* A phone's second line: one line, cut with an ellipsis; the date reads a little stronger than the words after it. */
	.pw-phone-line {
		display: block;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		color: var(--subtle-foreground);
	}
	.pw-phone-date {
		color: var(--muted-foreground);
	}
	.pw-place {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		font-size: var(--parasol-type-caption);
	}
	.pw-tags {
		display: flex;
		align-items: center;
		min-width: 0;
		height: var(--parasol-control-h-xs);
		overflow: hidden;
	}
	.pw-place {
		color: var(--muted-foreground);
	}
	/* An empty Tags: the views' faint placeholder (an empty property in a list row), a click on which sets it. */
	.pw-tags :global(.pw-tags-placeholder) {
		gap: var(--parasol-space-1);
		height: auto;
		min-height: 0;
		padding-block: 0;
		padding-inline: var(--parasol-space-1);
		margin-inline-start: calc(-1 * var(--parasol-space-1));
		border-radius: var(--parasol-radius-4);
		font-size: var(--parasol-type-caption);
		font-weight: inherit;
		color: var(--muted-foreground);
		opacity: 0.6;
		cursor: pointer;
		transition:
			opacity var(--parasol-duration-fast),
			background-color var(--parasol-duration-fast);
	}
	.pw-tags :global(.pw-tags-placeholder:hover),
	.pw-tags :global(.pw-tags-placeholder:focus-visible) {
		opacity: 1;
		color: var(--foreground);
		background: var(--accent);
	}
	/* workaround: the kit has no icon tile outside the palette, so this draws one on its icon's classes. */
	/* The header's icon at its full 1rem on a tile of its color's tint, 0.25rem round it (the palette
	   tile's size and corner). */
	.pw-header-icon {
		display: flex;
		flex: none;
		align-items: center;
		padding-inline: var(--parasol-space-1);
	}
	.pw-header-fixed {
		display: flex;
		border-radius: var(--parasol-radius-2);
		background: var(--pw-tile);
		box-shadow: 0 0 0 var(--parasol-space-1) var(--pw-tile);
		color: var(--pw-tile-ink);
	}
	.pw-header-icon :global(.parasol-icon-value[data-icon-type='emoji']) {
		border-radius: var(--parasol-radius-2);
		background: var(--pw-tile, transparent);
		box-shadow: 0 0 0 var(--parasol-space-1) var(--pw-tile, transparent);
	}
	.pw-header-icon :global(.parasol-icon-value[data-icon-type='icon']) {
		border-radius: var(--parasol-radius-2);
		background: var(--pw-tile);
		box-shadow: 0 0 0 var(--parasol-space-1) var(--pw-tile);
		color: var(--pw-tile-ink);
	}
	/* workaround: EditableIcon can't be given its shape, so its fill hides under the tile: pointed at
	   or focused, the tile itself deepens. */
	.pw-header-icon :global(.parasol-editable-icon:is(:hover, :focus-visible, [aria-expanded='true']) .parasol-icon-value[data-icon-type='icon']) {
		--pw-tile-hover: color-mix(in oklch, var(--pw-tile), var(--pw-tile-ink) 18%);
		background: var(--pw-tile-hover);
		box-shadow: 0 0 0 var(--parasol-space-1) var(--pw-tile-hover);
	}
</style>
